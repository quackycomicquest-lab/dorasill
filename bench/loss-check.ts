/**
 * 「打牌の損」の予測が、実際の損と合っているかを測る
 *
 *   npx tsx bench/loss-check.ts run <局面数> <seed開始> <出力.json>
 *   npx tsx bench/loss-check.ts report <出力.json...>
 *
 * 評価点は候補どうしの期待値の差で決まるので、期待値そのもの（theory-check）とは別に、差が合っているかを確かめる。
 * 同じ局面・同じ山から、受け入れが最も多い打牌 A と、別の打牌 B をそれぞれ切り、続きを対局 AI に最後まで打たせて収支の差を比べる。
 * A と B は評価エンジンを使わずに選ぶので、どの版でも同じ局面・同じ組になる。
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { findThreats } from '../src/engine/ai/danger'
import { createAiBot } from '../src/engine/ai/player'
import { makeProfile } from '../src/engine/ai/profile'
import { buildSetup } from '../src/engine/evaluator/evaluate'
import { simulateCandidate } from '../src/engine/evaluator/simulate'
import { MahjongGame } from '../src/engine/game/game'
import type { Action, Seat } from '../src/engine/game/types'
import { autoDiscardAction, getPlayerView, type PlayerView } from '../src/engine/game/view'
import { createRng } from '../src/engine/game/wall'
import { discardOptions } from '../src/engine/rules/efficiency'
import { countsOfTiles } from '../src/engine/rules/tile'

const SIMS = Number(process.env.SIMS ?? 300)
const PROFILES = [makeProfile('value', 3), makeProfile('speed', 3), makeProfile('defense', 3), makeProfile('speed', 2)]
/** 1局から取る局面の数 */
const PER_ROUND = 4

interface Row {
  seed: number
  wall: number
  threat: number
  /** 向聴数：A、B */
  sa: number
  sb: number
  /** 予測した収支の差と、実際の差（A − B） */
  pred: number
  act: number
  /** 和了・放銃の割合の差と、和了点（A、B） */
  pWin: number
  aWin: number
  pDeal: number
  aDeal: number
  pVal: [number, number]
  aVal: [number, number]
}

type Discard = Extract<Action, { type: 'discard' }>

function predict(view: PlayerView, action: Discard, seed: number) {
  const tile = view.hand.find((h) => h.id === action.tileId)!
  const counts = countsOfTiles(view.hand)
  counts[tile.kind]--
  const redKinds = view.hand.filter((h) => h.red && h.id !== tile.id).map((h) => h.kind)
  return simulateCandidate(buildSetup(view), { kind: tile.kind, riichi: false, counts, redKinds }, SIMS, seed)
}

/** 局の終わりまで対局 AI に打たせる */
function playOut(game: MahjongGame, seed: number): void {
  const rand = createRng(seed)
  const bots = [0, 1, 2, 3].map((s) => createAiBot(PROFILES[(s + seed) % 4], rand))
  while (game.phase.type !== 'roundEnd' && game.phase.type !== 'gameEnd') {
    const seat = game.pendingSeats()[0] as Seat
    game.apply(bots[seat](getPlayerView(game, seat)))
  }
}

function run(count: number, seedStart: number, out: string): void {
  const rows: Row[] = []
  const t0 = performance.now()
  for (let seed = seedStart; rows.length < count; seed++) {
    const rand = createRng(seed * 977)
    const pick = createRng(seed * 31 + 7)
    const bots = [0, 1, 2, 3].map((s) => createAiBot(PROFILES[(s + seed) % 4], rand))
    const game = new MahjongGame({ seed })
    const log: Action[] = []
    let taken = 0
    while (game.phase.type !== 'roundEnd' && taken < PER_ROUND) {
      const seat = game.pendingSeats()[0] as Seat
      const view = getPlayerView(game, seat)
      const discards = view.legalActions.filter((a): a is Discard => a.type === 'discard' && !a.riichi)
      if (discards.length > 3 && !view.players[seat].riichi && !autoDiscardAction(view) && pick() < 0.12) {
        const options = discardOptions(countsOfTiles(view.hand), view.players[seat].melds.length)
        const sorted = [...options].sort((x, y) => x.shanten - y.shanten || y.total - x.total)
        const a = sorted[0]
        const b = sorted[1 + Math.floor(pick() * (sorted.length - 1))]
        const actionOf = (kind: number) => discards.find((d) => view.hand.find((h) => h.id === d.tileId)?.kind === kind)
        const actA = actionOf(a.discard)
        const actB = b && actionOf(b.discard)
        if (actA && actB && a.shanten >= 0) {
          taken++
          const points = view.players[seat].points
          const [ea, eb] = [actA, actB].map((act) => {
            const g = new MahjongGame({ seed })
            for (const l of log) g.apply(l)
            g.apply(act)
            playOut(g, seed * 7 + log.length)
            const res = g.phase.type === 'roundEnd' ? g.phase.result : null
            const wins = res?.type === 'agari' ? res.wins : []
            return {
              ev: g.round.players[seat].points - points,
              win: wins.some((w) => w.seat === seat) ? 1 : 0,
              deal: wins.some((w) => w.from === seat) ? 1 : 0,
              val: wins.some((w) => w.seat === seat) ? res!.deltas[seat] - (g.round.players[seat].riichi ? 1000 : 0) : 0,
            }
          })
          const simSeed = seed * 1009 + log.length
          const [pa, pb] = [actA, actB].map((act) => predict(view, act, simSeed))
          rows.push({
            seed,
            wall: view.wallRemaining,
            threat: findThreats(view).length,
            sa: a.shanten,
            sb: b.shanten,
            pred: pa.mean - pb.mean,
            act: ea.ev - eb.ev,
            pWin: pa.winRate - pb.winRate,
            aWin: ea.win - eb.win,
            pDeal: pa.dealInRate - pb.dealInRate,
            aDeal: ea.deal - eb.deal,
            pVal: [pa.winRate * pa.winValue, pb.winRate * pb.winValue],
            aVal: [ea.val, eb.val],
          })
        }
      }
      const action = bots[seat](view)
      game.apply(action)
      log.push(action)
    }
  }
  mkdirSync(dirname(out), { recursive: true })
  writeFileSync(out, JSON.stringify(rows))
  console.log(`${rows.length}局面（${((performance.now() - t0) / 1000).toFixed(0)}秒）→ ${out}`)
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length

function line(name: string, rows: Row[]): string {
  if (rows.length < 50) return `${name.padEnd(26)}${String(rows.length).padStart(7)}`
  const p = mean(rows.map((r) => r.pred))
  const a = mean(rows.map((r) => r.act))
  const se = Math.sqrt(mean(rows.map((r) => (r.act - a) ** 2)) / rows.length)
  // 実際の差 = 傾き × 予測の差。1 より小さければ予測が損を大げさに見ている
  const sxx = rows.reduce((n, r) => n + r.pred ** 2, 0)
  const slope = rows.reduce((n, r) => n + r.pred * r.act, 0) / sxx
  const slopeSe = Math.sqrt(rows.reduce((n, r) => n + (r.pred * (r.act - slope * r.pred)) ** 2, 0)) / sxx
  return `${name.padEnd(26)}${String(rows.length).padStart(7)}  予測 ${p.toFixed(0).padStart(5)}  実際 ${a.toFixed(0).padStart(5)} ±${se.toFixed(0).padEnd(4)} 傾き ${slope.toFixed(2)} ±${slopeSe.toFixed(2)}${parts(rows)}`
}

/** 差の内訳：和了率・放銃率（ポイント）と、和了の収入（和了率×和了点）の差 */
function parts(rows: Row[]): string {
  const f = (p: (r: Row) => number, a: (r: Row) => number, k: number) => {
    const m = mean(rows.map(a))
    const se = Math.sqrt(mean(rows.map((r) => (a(r) - m) ** 2)) / rows.length)
    return `${(mean(rows.map(p)) * k).toFixed(1)}/${(m * k).toFixed(1)}±${(se * k).toFixed(1)}`
  }
  return `  和了 ${f((r) => r.pWin, (r) => r.aWin, 100)}  放銃 ${f((r) => r.pDeal, (r) => r.aDeal, 100)}  和了の収入 ${f((r) => r.pVal[0] - r.pVal[1], (r) => r.aVal[0] - r.aVal[1], 1)}`
}

function report(files: string[]): void {
  const rows = files.flatMap((f) => JSON.parse(readFileSync(f, 'utf8')) as Row[])
  const mse = mean(rows.map((r) => (r.pred - r.act) ** 2))
  const base = mean(rows.map((r) => r.act ** 2))
  console.log(`打牌 A（受け入れ最多）と B の収支の差：${rows.length}局面　説明できた割合 ${((1 - mse / base) * 100).toFixed(2)}%`)
  const groups: [string, (r: Row) => boolean][] = [
    ['全体', () => true],
    ['脅威なし', (r) => r.threat === 0],
    ['脅威なし・向聴を保つ', (r) => r.threat === 0 && r.sa === r.sb],
    ['脅威なし・向聴を戻す', (r) => r.threat === 0 && r.sa < r.sb],
    ['　聴牌・一向聴から戻す', (r) => r.threat === 0 && r.sa < r.sb && r.sa <= 1],
    ['　二向聴から戻す', (r) => r.threat === 0 && r.sa < r.sb && r.sa === 2],
    ['　三向聴以上から戻す', (r) => r.threat === 0 && r.sa < r.sb && r.sa >= 3],
    ['脅威あり', (r) => r.threat > 0],
    ['予測の差 0〜100', (r) => Math.abs(r.pred) < 100],
    ['予測の差 100〜300', (r) => r.pred >= 100 && r.pred < 300],
    ['予測の差 300〜800', (r) => r.pred >= 300 && r.pred < 800],
    ['予測の差 800〜', (r) => r.pred >= 800],
    ['予測の差 −100 以下', (r) => r.pred <= -100],
  ]
  for (const [name, f] of groups) console.log(line(name, rows.filter(f)))
}

const [mode, ...rest] = process.argv.slice(2)
if (mode === 'run') run(Number(rest[0]), Number(rest[1]), rest[2])
else if (mode === 'report') report(rest)
else console.error('run か report を指定してください')
