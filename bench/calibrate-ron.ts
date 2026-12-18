/**
 * 当たり牌が切られる割合（ロン率）を、待ちの牌の分類（聴牌者の河から見たスジ・無スジ・字牌など）ごとに実測し、
 * calibration.json の ronByWait に書き込む（評価エンジン v0.8.0）
 *
 *   npx tsx bench/calibrate-ron.ts run <半荘数> <seed開始> <出力.json>   … 並列に何本か動かす
 *   npx tsx bench/calibrate-ron.ts merge <出力.json...>                 … 合算して calibration.json に書く
 *
 * 今までは待ちの牌によらず「立直 0.45／ダマ 0.67」の1つの値だった。実際は、立直に対して字牌の待ちは一様に並べた場合の
 * 4倍以上切られ、無スジの4〜6は 0.24 倍しか切られない。真ん中の牌の単騎で立直するのを高く見すぎ、
 * 字牌の単騎に待ちを替えるダマの良さを低く見ていた。
 *
 * 分類は「他家から見える情報」だけで決める：スジは聴牌者の河（立直者には立直後に通った牌も含む）、
 * 字牌の見え枚数は河・副露・ドラ表示牌（だれの手牌も含まない）。シミュレーションでも同じ決め方をする。
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { findThreats, ronCategory, seenCounts } from '../src/engine/ai/danger'
import { createAiBot } from '../src/engine/ai/player'
import { makeProfile } from '../src/engine/ai/profile'
import { MahjongGame } from '../src/engine/game/game'
import type { Seat } from '../src/engine/game/types'
import { getPlayerView } from '../src/engine/game/view'
import { createRng } from '../src/engine/game/wall'
import { waitingKinds } from '../src/engine/rules/agari'
import { calculateHandValue } from '../src/engine/rules/score'
import { countsOfTiles, KIND_COUNT, type PhysicalTile, type TileKind } from '../src/engine/rules/tile'
import type { RonState } from '../src/engine/calibration/calibration'

type Cell = { hits: number; baseline: number }
type Raw = Record<RonState, Record<string, Cell>>
const PROFILES = [makeProfile('speed', 3), makeProfile('defense', 3), makeProfile('value', 3), makeProfile('speed', 2)]

/** p がロンできる待ち（役あり・フリテンでない） */
function ronnable(game: MahjongGame, p: Seat): TileKind[] {
  const pl = game.round.players[p]
  if (game.isFuriten(p)) return []
  return waitingKinds(countsOfTiles(pl.hand), pl.melds.length).filter((k) => {
    const winTile: PhysicalTile = { id: 9999, kind: k, red: false }
    return calculateHandValue({
      hand: [...pl.hand, winTile],
      winTile,
      melds: pl.melds,
      isTsumo: false,
      riichi: pl.riichi ? (pl.riichi.double ? 'double' : 'riichi') : 'none',
      isIppatsu: false,
      seatWind: 27 + ((p - game.round.dealer + 4) % 4),
      roundWind: game.round.wind,
      doraIndicators: game.doraIndicators(),
      honba: game.round.honba,
    }).ok
  })
}

function run(games: number, seedStart: number, out: string): void {
  const raw: Raw = { riichi: {}, dama: {}, open: {} }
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
        // だれからも見えている枚数（打つ人の手牌を除く）
        const publicSeen = seenCounts(view)
        for (const t of view.hand) publicSeen[t.kind]--
        const threats = findThreats(view)
        for (let w = 0 as Seat; w < 4; w = (w + 1) as Seat) {
          if (w === seat) continue
          const waits = ronnable(game, w)
          if (waits.length === 0) continue
          const pl = game.round.players[w]
          const state: RonState = pl.riichi ? 'riichi' : pl.melds.some((m) => m.type !== 'ankan') ? 'open' : 'dama'
          const safe = threats.find((t) => t.seat === w)?.safeKinds ?? new Set(view.players[w].river.map((rt) => rt.tile.kind))
          // 一様に並べた場合の期待：聴牌者から見えていない牌のうち、その待ちの牌の割合
          const wSeen = seenCounts(getPlayerView(game, w))
          let unseen = 0
          for (let k = 0; k < KIND_COUNT; k++) unseen += Math.max(0, 4 - wSeen[k])
          if (unseen === 0) continue
          for (const k of waits) {
            const cell = (raw[state][ronCategory(k, safe, publicSeen)] ??= { hits: 0, baseline: 0 })
            cell.baseline += Math.max(0, 4 - wSeen[k]) / unseen
            cell.hits += kind === k ? 1 : 0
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
  const sum: Raw = { riichi: {}, dama: {}, open: {} }
  let games = 0
  const add = (to: Record<string, Cell>, key: string, v: Cell) => {
    const c = (to[key] ??= { hits: 0, baseline: 0 })
    c.hits += v.hits
    c.baseline += v.baseline
  }
  for (const f of files) {
    const d = JSON.parse(readFileSync(f, 'utf8')) as { games: number; raw: Raw }
    games += d.games
    for (const st of Object.keys(sum) as RonState[]) {
      for (const [cat, v] of Object.entries(d.raw[st])) {
        add(sum[st], cat, v)
        // 字牌は見え枚数ごとにはサンプルが少ないので、まとめた値も持つ（足りないときの代わり）
        if (cat.startsWith('honor-')) add(sum[st], 'honor', v)
      }
    }
  }
  const table = (cells: Record<string, Cell>) =>
    Object.fromEntries(
      Object.entries(cells)
        .filter(([, v]) => v.baseline > 0)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => [k, { p: Math.round((v.hits / v.baseline) * 1000) / 1000, n: v.hits }]),
    )
  const ronByWait = {
    riichi: table(sum.riichi),
    dama: table(sum.dama),
    open: table(sum.open),
    games,
    generatedAt: new Date().toISOString(),
  }
  const file = new URL('../src/engine/calibration/calibration.json', import.meta.url)
  const json = JSON.parse(readFileSync(file, 'utf8'))
  json.ronByWait = ronByWait // ほかの項目はそのまま残す
  writeFileSync(file, JSON.stringify(json, null, 2) + '\n')
  console.log(`${games}半荘を合算して ronByWait を書きました`)
  for (const st of ['riichi', 'dama', 'open'] as const) {
    console.log(`\n${st}`)
    for (const [k, v] of Object.entries(ronByWait[st])) console.log(`  ${k.padEnd(12)} ${v.p.toFixed(2)}（当たり ${v.n}）`)
  }
}

const [mode, ...args] = process.argv.slice(2)
if (mode === 'run') run(Number(args[0] ?? 500), Number(args[1] ?? 1_000_000), args[2] ?? 'ron-raw.json')
else if (mode === 'merge') merge(args)
else console.log('使い方: calibrate-ron.ts run <半荘数> <seed開始> <出力.json> ／ calibrate-ron.ts merge <出力.json...>')
