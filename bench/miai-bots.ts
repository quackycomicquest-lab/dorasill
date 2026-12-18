/**
 * 順位ボーナスの影響を測る（npx tsx bench/miai-bots.ts [保存した突き合わせ結果.json] [bot...]）
 *
 * bench/miai-compare.ts と同じ半荘を打ち直し、同じ局面を順位ボーナスの違う Miai（bot）に見せる。
 * DORASILL の最善手は、保存した突き合わせ結果（local-data/miai/compare/*.json）から読む（評価し直さない）。
 * - bot ごとの、DORASILL の最善手との一致率（区分別・席0の順位別）
 * - bot ごとの、DORASILL の最善手の損失（その bot の価値で、点に直したもの）
 * 順位ボーナスが食い違いの原因なら、ボーナスの小さい bot ほど DORASILL と一致するはず。
 * 公式にない bot（S・M など）は local-data/miai/build/mikiri.json に足して使う（docs/miai-compare.md）。
 */
import { readFileSync } from 'node:fs'
import { createAiBot } from '../src/engine/ai/player'
import { makeProfile } from '../src/engine/ai/profile'
import { MahjongGame } from '../src/engine/game/game'
import type { Action, Seat } from '../src/engine/game/types'
import { autoDiscardAction, getPlayerView, type PlayerView } from '../src/engine/game/view'
import { createRng } from '../src/engine/game/wall'
import { MikiriProcess, miaiPaths, rewardScale, type MiaiStep } from './miai/mikiri'
import { mjaiTile, MjaiStream, parseMjaiTile, type MjaiEvent } from './miai/mjai'

const saved = JSON.parse(readFileSync(process.argv[2] ?? 'local-data/miai/compare/evaluator-0.5.1-full-B-8g.json', 'utf8')) as {
  engine: string
  games: number
  rows: { game: number; decisionId: number; dorasillBest: string; threat: boolean; riichiChoice: boolean; shanten: number }[]
}
const bots = process.argv.length > 3 ? process.argv.slice(3) : ['B', 'A', 'C', 'M', 'S']
const paths = miaiPaths()
const scales = Object.fromEntries(bots.map((b) => [b, rewardScale(paths, b)]))
const byDecision = new Map(saved.rows.map((r) => [`${r.game}:${r.decisionId}`, r]))

/** bench/miai-compare.ts と同じ表記（打牌は「立直 5mr」など） */
function labelOfMiai(e: MjaiEvent | null): string | null {
  if (!e) return null
  const t = (s: unknown) => parseMjaiTile(String(s))!
  switch (e.type) {
    case 'dahai':
    case 'reach_dahai': {
      const p = t(e.pai)
      return `${e.type === 'reach_dahai' ? '立直 ' : ''}${mjaiTile(p.kind, p.red)}`
    }
    case 'hora':
      return 'tsumo'
    case 'ankan':
      return `ankan:${t((e.consumed as string[])[0]).kind}`
    case 'kakan':
      return `kakan:${t(e.pai).kind}`
    case 'ryukyoku':
      return 'kyuushu'
    default:
      return null
  }
}

/** 第1候補と、各候補の第1候補との価値の差（点、0以下） */
function miaiChoice(step: MiaiStep, bot: string): { top: string; values: Map<string, number> } | null {
  if (!step.acted || step.temperature === undefined) return null
  const best = new Map<string, number>()
  for (const o of step.top_k) {
    const l = labelOfMiai(o.mjai)
    if (l !== null) best.set(l, Math.max(best.get(l) ?? -Infinity, o.logit))
  }
  if (best.size === 0) return null
  const top = [...best.entries()].reduce((a, b) => (b[1] > a[1] ? b : a))
  const values = new Map([...best].map(([k, l]) => [k, (l - top[1]) * step.temperature! * scales[bot].pointsPerUnit]))
  return { top: top[0], values }
}

interface Sample {
  threat: boolean
  riichiChoice: boolean
  shanten: number
  /** 席0の順位（0 = 1位）と、局面の時点の持ち点 */
  rank: number
  /** 南3局以降（終盤） */
  late: boolean
  dorasillBest: string
  top: Record<string, string>
  lossOfDorasill: Record<string, number>
}

function rankOf(view: PlayerView): number {
  const me = view.players[view.seat].points
  // 同点は起家（席0）に近い方が上なので、席0は同点なら上
  return view.players.filter((p) => p.seat !== view.seat && p.points > me).length
}

const profiles = [makeProfile('value', 3), makeProfile('speed', 3), makeProfile('defense', 3), makeProfile('speed', 2)]
const samples: Sample[] = []

async function playGame(g: number): Promise<void> {
  const seed = 700000 + g
  const rand = createRng(seed)
  const players = profiles.map((p) => createAiBot(p, rand))
  const game = new MahjongGame({ seed })
  const stream = new MjaiStream(game, 0)
  const miai = bots.map((b) => new MikiriProcess(paths, 0, b))
  let last: MiaiStep[] = await Promise.all(miai.map((m) => m.feed({ type: 'start_game' })))
  const sync = async () => {
    for (const ev of stream.drain()) last = await Promise.all(miai.map((m) => m.feed(ev)))
  }
  await sync()
  while (game.phase.type !== 'gameEnd') {
    if (game.phase.type === 'roundEnd') {
      game.apply({ type: 'nextRound' })
      await sync()
      continue
    }
    const seat = game.pendingSeats()[0] as Seat
    const view = getPlayerView(game, seat)
    const action: Action = players[seat](view)
    const row = seat === 0 && !view.responseTo && !autoDiscardAction(view) ? byDecision.get(`${g}:${view.decisionId}`) : undefined
    if (row) {
      const choices = bots.map((b, i) => miaiChoice(last[i], b))
      if (choices.every((c) => c !== null)) {
        samples.push({
          threat: row.threat,
          riichiChoice: row.riichiChoice,
          shanten: row.shanten,
          rank: rankOf(view),
          late: view.round.wind > 27 && view.round.dealer >= 2,
          dorasillBest: row.dorasillBest,
          top: Object.fromEntries(bots.map((b, i) => [b, choices[i]!.top])),
          lossOfDorasill: Object.fromEntries(bots.map((b, i) => [b, -(choices[i]!.values.get(row.dorasillBest) ?? NaN)])),
        })
      }
    }
    game.apply(action)
    await sync()
  }
  for (const m of miai) m.close()
  process.stderr.write(`  半荘${g} 終了\n`)
}

const t0 = performance.now()
await Promise.all(Array.from({ length: saved.games }, (_, g) => playGame(g)))

const pct = (x: number) => `${(x * 100).toFixed(1)}%`.padStart(6)
const median = (xs: number[]) => {
  const s = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b)
  return s.length ? s[Math.floor(s.length / 2)] : NaN
}
const mean = (xs: number[]) => {
  const s = xs.filter((x) => Number.isFinite(x))
  return s.length ? s.reduce((a, b) => a + b, 0) / s.length : NaN
}

console.log(`\n■ 順位ボーナスと DORASILL との一致（${saved.engine}・${saved.games}半荘・${samples.length}局面・${((performance.now() - t0) / 1000).toFixed(0)}秒）`)
for (const b of bots) {
  const s = scales[b]
  console.log(`  bot ${b} [${s.weights.join(', ')}]：順位ボーナス ${s.placeBonus.map((x) => Math.round(x)).join(' / ')}点`)
}
const groups: [string, (s: Sample) => boolean][] = [
  ['全体', () => true],
  ['脅威なし', (s) => !s.threat],
  ['脅威あり（押し引き）', (s) => s.threat],
  ['立直を選べる', (s) => s.riichiChoice],
  ['最善が聴牌', (s) => s.shanten === 0],
  ['席0が1位', (s) => s.rank === 0],
  ['席0が2・3位', (s) => s.rank === 1 || s.rank === 2],
  ['席0が4位', (s) => s.rank === 3],
  ['南3局以降', (s) => s.late],
]
console.log(`\nDORASILL の最善手との一致率\n${'区分'.padEnd(10, '　')}  局面  ${bots.map((b) => `bot ${b}`.padStart(6)).join('  ')}`)
for (const [name, f] of groups) {
  const ss = samples.filter(f)
  if (!ss.length) continue
  console.log(`${name.padEnd(10, '　')} ${String(ss.length).padStart(5)}  ${bots.map((b) => pct(ss.filter((s) => s.top[b] === s.dorasillBest).length / ss.length)).join('  ')}`)
}
console.log(`\nbot S との一致率（順位ボーナスの大小だけで、Miai 自身の手がどれだけ変わるか）\n${'区分'.padEnd(10, '　')}  局面  ${bots.map((b) => `bot ${b}`.padStart(6)).join('  ')}`)
if (bots.includes('S'))
  for (const [name, f] of groups) {
    const ss = samples.filter(f)
    if (!ss.length) continue
    console.log(`${name.padEnd(10, '　')} ${String(ss.length).padStart(5)}  ${bots.map((b) => pct(ss.filter((s) => s.top[b] === s.top.S).length / ss.length)).join('  ')}`)
  }
console.log(`\nその bot から見た、DORASILL の最善手の損失（平均点／中央値）\n${'区分'.padEnd(10, '　')}  局面  ${bots.map((b) => `bot ${b}`.padStart(13)).join('  ')}`)
for (const [name, f] of groups) {
  const ss = samples.filter(f)
  if (!ss.length) continue
  console.log(
    `${name.padEnd(10, '　')} ${String(ss.length).padStart(5)}  ${bots
      .map((b) => `${mean(ss.map((s) => s.lossOfDorasill[b])).toFixed(0)}／${median(ss.map((s) => s.lossOfDorasill[b])).toFixed(0)}`.padStart(13))
      .join('  ')}`,
  )
}
