/**
 * 他家が切る牌の種類の偏りを実測し、calibration.json の discardFreq に書き込む（評価エンジン v0.8.0）
 *
 *   npx tsx bench/calibrate-discard.ts run <半荘数> <seed開始> <出力.json>   … 並列に何本か動かす
 *   npx tsx bench/calibrate-discard.ts merge <出力.json...>                 … 合算して calibration.json に書く
 *
 * シミュレーションは他家の打牌を、見えていない牌から一様に引く。鳴きの機会はそれを一律に間引いていたが、
 * 実際は序盤ほど字牌・1・9 がよく切られ、3〜7 はほとんど切られない（序盤の字牌は一様の約3倍、3〜7 は約0.2倍）。
 * 役牌のポンの機会を少なく、真ん中の牌のチーの機会を多く見ていたので、種類と山の残りで分けて測る。
 * 値は「打った人の下家から見て見えていない牌」に対する、その種類の牌が切られた割合の比。
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { seenCounts } from '../src/engine/ai/danger'
import { createAiBot } from '../src/engine/ai/player'
import { makeProfile } from '../src/engine/ai/profile'
import { discardClass, type DiscardClass } from '../src/engine/calibration/calibration'
import { MahjongGame } from '../src/engine/game/game'
import type { Seat } from '../src/engine/game/types'
import { getPlayerView } from '../src/engine/game/view'
import { createRng } from '../src/engine/game/wall'
import { KIND_COUNT } from '../src/engine/rules/tile'

const BUCKETS = 4 // 山の残り÷20（0〜19, 20〜39, 40〜59, 60〜）
const CLASSES: DiscardClass[] = ['19', '28', '37', 'honor']
const PROFILES = [makeProfile('speed', 3), makeProfile('defense', 3), makeProfile('value', 3), makeProfile('speed', 2)]
type Raw = Record<DiscardClass, { hits: number; baseline: number }[]>
const empty = (): Raw =>
  Object.fromEntries(CLASSES.map((c) => [c, Array.from({ length: BUCKETS }, () => ({ hits: 0, baseline: 0 }))])) as Raw

function run(games: number, seedStart: number, out: string): void {
  const raw = empty()
  const t0 = performance.now()
  for (let g = 0; g < games; g++) {
    const seed = seedStart + g
    const rand = createRng(seed * 977)
    const bots = [0, 1, 2, 3].map((s) => createAiBot(PROFILES[(s + seed) % 4], rand))
    const game = new MahjongGame({ seed })
    while (game.phase.type !== 'gameEnd') {
      if (game.phase.type === 'roundEnd') {
        game.apply({ type: 'nextRound' })
        continue
      }
      const seat = game.pendingSeats()[0]
      const view = getPlayerView(game, seat)
      const action = bots[seat](view)
      if (action.type === 'discard') {
        const kind = view.hand.find((t) => t.id === action.tileId)!.kind
        const b = Math.min(BUCKETS - 1, Math.floor(game.round.wall.length / 20))
        const seen = seenCounts(getPlayerView(game, ((seat + 1) % 4) as Seat))
        const unseen: Record<DiscardClass, number> = { '19': 0, '28': 0, '37': 0, honor: 0 }
        let total = 0
        for (let k = 0; k < KIND_COUNT; k++) {
          const u = Math.max(0, 4 - seen[k])
          unseen[discardClass(k)] += u
          total += u
        }
        if (total > 0) {
          for (const c of CLASSES) {
            raw[c][b].baseline += unseen[c] / total
            raw[c][b].hits += discardClass(kind) === c ? 1 : 0
          }
        }
      }
      game.apply(action)
    }
  }
  mkdirSync(dirname(out), { recursive: true })
  writeFileSync(out, JSON.stringify({ games, raw }))
  console.log(`${games}半荘（${((performance.now() - t0) / 1000).toFixed(0)}秒）→ ${out}`)
}

function merge(files: string[]): void {
  const sum = empty()
  let games = 0
  for (const f of files) {
    const d = JSON.parse(readFileSync(f, 'utf8')) as { games: number; raw: Raw }
    games += d.games
    for (const c of CLASSES) {
      d.raw[c].forEach((v, b) => {
        sum[c][b].hits += v.hits
        sum[c][b].baseline += v.baseline
      })
    }
  }
  const byClass = Object.fromEntries(
    CLASSES.map((c) => [c, sum[c].map((v) => (v.baseline > 0 ? Math.round((v.hits / v.baseline) * 1000) / 1000 : 0))]),
  ) as Record<DiscardClass, number[]>
  const n = Object.fromEntries(CLASSES.map((c) => [c, sum[c].map((v) => v.hits)])) as Record<DiscardClass, number[]>
  const file = new URL('../src/engine/calibration/calibration.json', import.meta.url)
  const json = JSON.parse(readFileSync(file, 'utf8'))
  json.discardFreq = { byClass, n, games, generatedAt: new Date().toISOString() } // ほかの項目はそのまま残す
  writeFileSync(file, JSON.stringify(json, null, 2) + '\n')
  console.log(`${games}半荘を合算して discardFreq を書きました（山の残り 0〜19 / 20〜39 / 40〜59 / 60〜）`)
  for (const c of CLASSES) console.log(`  ${c.padEnd(6)} ${byClass[c].map((x) => x.toFixed(2)).join('  ')}`)
}

const [mode, ...args] = process.argv.slice(2)
if (mode === 'run') run(Number(args[0] ?? 500), Number(args[1] ?? 6_000_000), args[2] ?? 'discard-raw.json')
else if (mode === 'merge') merge(args)
else console.log('使い方: calibrate-discard.ts run <半荘数> <seed開始> <出力.json> ／ calibrate-discard.ts merge <出力.json...>')
