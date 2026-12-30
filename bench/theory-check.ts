/**
 * 理論（評価エンジンの予測）と、対局シミュレーションの実際の結果のズレを測る
 *
 *   npx tsx bench/theory-check.ts run <局数> <seed開始> <出力.json> [ai|engine]   … 並列に何本か動かす
 *   npx tsx bench/theory-check.ts report <出力.json...>                          … 合算して表にする
 *   npx tsx bench/theory-check.ts compare <前の版のフォルダ> <今の版のフォルダ>    … 同じ局面で2つの版を比べる
 *
 * validate-evaluator.ts との違い：
 * - 全席（4種類の AI）の打牌を、立直・ダマ・仕掛け、向聴数、山の残り、脅威で分けて比べる
 * - 和了率だけでなく、放銃・他家の和了・流局の割合、和了点、収支も比べる
 * - 収支の実際の値は「局の終わりの持ち点 − 判断した時点の持ち点」（deltas だけだと、自分が後から払った立直棒が抜ける）
 * - 1局の中の局面は結果を共有しているので、誤差は局ごとにまとめて計算する（局面の数で割ると小さく出すぎる）
 *
 * ai：4人とも対局 AI。engine：席（seed % 4）だけ、評価エンジンの最善手で打つ（シミュレーションの中の自分に近い打ち手）
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { findThreats } from '../src/engine/ai/danger'
import { createAiBot } from '../src/engine/ai/player'
import { makeProfile } from '../src/engine/ai/profile'
import { buildSetup, evaluateDecision } from '../src/engine/evaluator/evaluate'
import { simulateCandidate, type SimOutcome } from '../src/engine/evaluator/simulate'
import { EVALUATOR_VERSION } from '../src/engine/evaluator/types'
import { MahjongGame } from '../src/engine/game/game'
import type { Action, Seat } from '../src/engine/game/types'
import { autoDiscardAction, getPlayerView, type PlayerView } from '../src/engine/game/view'
import { createRng } from '../src/engine/game/wall'
import { calculateShanten } from '../src/engine/rules/shanten'
import { countsOfTiles } from '../src/engine/rules/tile'

/** 予測1つあたりの試行回数 */
const SIMS = Number(process.env.SIMS ?? 200)
/** 打牌を何回に1回測るか */
const EVERY = Number(process.env.EVERY ?? 2)
/** ONLY=riichi なら、立直者が見えている局面だけを予測する（守りの側だけを直しているときに、短い時間で測る） */
const ONLY = process.env.ONLY
/** engine で打つときの、手を選ぶための試行回数 */
const PLAY_SIMS = 60
const PROFILES = [makeProfile('value', 3), makeProfile('speed', 3), makeProfile('defense', 3), makeProfile('speed', 2)]

export interface Row {
  /** 局（seed と局番号）。同じ局の局面は結果を共有する */
  r: string
  id: number
  seat: number
  /** 打った人の種類（engine は評価エンジン） */
  who: string
  group: 'discard' | 'call' | 'pass'
  sh: number
  wall: number
  /** 見えている立直者・2副露以上の仕掛けの数 */
  ri: number
  op: number
  state: 'riichi' | 'menzen' | 'open'
  melds: number
  dealer: 0 | 1
  /** 予測 */
  win: number
  val: number
  deal: number
  ev: number
  other: number | null
  draw: number | null
  tsumo?: number | null
  /** 実際 */
  aWin: 0 | 1
  aTsumo: 0 | 1
  aVal: number
  aDeal: 0 | 1
  aLoss: number
  aOther: 0 | 1
  aOtherPay: number
  aDraw: 0 | 1
  aTen: 0 | 1
  aEv: number
  /** 局の終わりの副露数と立直 */
  endMelds: number
  endRiichi: 0 | 1
}

type Pending = Omit<Row, 'aWin' | 'aTsumo' | 'aVal' | 'aDeal' | 'aLoss' | 'aOther' | 'aOtherPay' | 'aDraw' | 'aTen' | 'aEv' | 'endMelds' | 'endRiichi'> & {
  points: number
}

const openMelds = (view: PlayerView, seat: number) => view.players[seat].melds.filter((m) => m.type !== 'ankan').length

function predictDiscard(view: PlayerView, action: Extract<Action, { type: 'discard' }>, seed: number): { sim: SimOutcome; sh: number } {
  const tile = view.hand.find((h) => h.id === action.tileId)!
  const counts = countsOfTiles(view.hand)
  counts[tile.kind]--
  const redKinds = view.hand.filter((h) => h.red && h.id !== tile.id).map((h) => h.kind)
  const sim = simulateCandidate(buildSetup(view), { kind: tile.kind, riichi: !!action.riichi, counts, redKinds }, SIMS, seed)
  return { sim, sh: calculateShanten(counts, view.players[view.seat].melds.length).shanten }
}

function run(rounds: number, seedStart: number, out: string, player: 'ai' | 'engine'): void {
  const rows: Row[] = []
  const t0 = performance.now()
  let done = 0
  for (let seed = seedStart; done < rounds; seed++) {
    const rand = createRng(seed * 977)
    const bots = [0, 1, 2, 3].map((s) => createAiBot(PROFILES[(s + seed) % 4], rand))
    const engineSeat = player === 'engine' ? seed % 4 : -1
    const game = new MahjongGame({ seed })
    let pending: Pending[] = []
    while (game.phase.type !== 'gameEnd' && done < rounds) {
      if (game.phase.type === 'roundEnd') {
        const res = game.phase.result
        for (const p of pending) {
          const s = p.seat as Seat
          const pl = game.round.players[s]
          const { points, ...rest } = p
          const wins = res.type === 'agari' ? res.wins : []
          const mine = wins.find((w) => w.seat === s)
          const dealt = wins.filter((w) => w.from === s)
          const loss = dealt.reduce((n, w) => n + w.value.payment.main + w.value.payment.mainBonus, 0)
          const other = wins.length > 0 && !mine && dealt.length === 0
          rows.push({
            ...rest,
            aWin: mine ? 1 : 0,
            aTsumo: mine && mine.from === null ? 1 : 0,
            // 自分の立直棒が戻る分は和了点に入れない（予測の和了点も入れていない）
            aVal: mine ? res.deltas[s] - (pl.riichi ? 1000 : 0) : 0,
            aDeal: dealt.length ? 1 : 0,
            aLoss: loss,
            aOther: other ? 1 : 0,
            aOtherPay: other ? -res.deltas[s] : 0,
            aDraw: res.type === 'draw' ? 1 : 0,
            aTen: res.type === 'draw' && res.tenpai[s] ? 1 : 0,
            aEv: pl.points - points,
            endMelds: pl.melds.filter((m) => m.type !== 'ankan').length,
            endRiichi: pl.riichi ? 1 : 0,
          })
        }
        pending = []
        done++
        game.apply({ type: 'nextRound' })
        continue
      }
      const seat = game.pendingSeats()[0] as Seat
      const view = getPlayerView(game, seat)
      let action = bots[seat](view)
      const mustChoose = view.legalActions.length > 1 && !autoDiscardAction(view)
      if (seat === engineSeat && mustChoose) {
        const e = evaluateDecision(view, action, { mode: 'light', simulations: PLAY_SIMS, seed: view.decisionId })
        if (e.best) action = e.best.action
      }
      const wanted = ONLY !== 'riichi' || view.players.some((p) => p.seat !== seat && p.riichi)
      if (mustChoose && wanted && (player === 'ai' || seat === engineSeat)) {
        const who = seat === engineSeat ? 'engine' : PROFILES[(seat + seed) % 4].id
        const threats = findThreats(view)
        const base = {
          r: `${seed}-${view.roundIndex}`,
          id: view.decisionId,
          seat,
          who,
          wall: view.wallRemaining,
          ri: threats.filter((t) => t.riichi).length,
          op: threats.filter((t) => !t.riichi).length,
          dealer: (view.round.dealer === seat ? 1 : 0) as 0 | 1,
          points: view.players[seat].points,
        }
        // 予測の乱数は、手を選んだときの乱数と別にする（同じだと、たまたま良く出た手を選んだ分だけ予測が高く出る）
        const simSeed = seed * 1009 + view.decisionId * 31
        const isResponse = !!view.responseTo
        if (action.type === 'discard' && !view.players[seat].riichi && (simSeed >>> 0) % EVERY === 0) {
          const { sim, sh } = predictDiscard(view, action, simSeed)
          const melds = openMelds(view, seat)
          pending.push({
            ...base,
            group: 'discard',
            sh,
            state: action.riichi ? 'riichi' : melds ? 'open' : 'menzen',
            melds,
            win: sim.winRate,
            val: sim.winValue,
            deal: sim.dealInRate,
            ev: sim.mean,
            other: (sim as { otherEndRate?: number }).otherEndRate ?? null,
            draw: (sim as { drawRate?: number }).drawRate ?? null,
            tsumo: (sim as { tsumoRate?: number }).tsumoRate ?? null,
          })
        } else if (isResponse && (action.type === 'pon' || action.type === 'chi' || action.type === 'pass') && (simSeed >>> 0) % EVERY === 0) {
          const canWin = view.legalActions.some((a) => a.type === 'ron')
          const e = canWin ? null : evaluateDecision(view, action, { mode: 'light', simulations: Math.round(SIMS / 3), seed: simSeed })
          if (e?.chosen) {
            const melds = openMelds(view, seat) + (action.type === 'pass' ? 0 : 1)
            pending.push({
              ...base,
              group: action.type === 'pass' ? 'pass' : 'call',
              sh: e.chosen.shanten,
              state: melds ? 'open' : 'menzen',
              melds,
              win: e.chosen.winRate,
              val: e.chosen.winValue,
              deal: e.chosen.dealInRate,
              ev: e.chosen.ev,
              other: null,
              draw: null,
            })
          }
        }
      }
      game.apply(action)
    }
  }
  mkdirSync(dirname(out), { recursive: true })
  writeFileSync(out, JSON.stringify({ version: EVALUATOR_VERSION, player, rounds: done, rows }))
  console.log(`${player}：${done}局・${rows.length}局面（${((performance.now() - t0) / 1000).toFixed(0)}秒）→ ${out}`)
}

// ---------------------------------------------------------------------------
// 集計

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN)

/** 差（予測 − 実際）の平均と、局ごとにまとめた標準誤差 */
function gap(rows: Row[], f: (r: Row) => number): { d: number; se: number } {
  const d = mean(rows.map(f))
  const byRound = new Map<string, number>()
  for (const r of rows) byRound.set(r.r, (byRound.get(r.r) ?? 0) + f(r) - d)
  let v = 0
  for (const x of byRound.values()) v += x * x
  return { d, se: Math.sqrt(v) / rows.length }
}

const pc = (x: number) => (Number.isFinite(x) ? (x * 100).toFixed(1) : '-').padStart(5)
const pt = (x: number) => (Number.isFinite(x) ? x.toFixed(0) : '-').padStart(6)

export function summary(name: string, rows: Row[]): string {
  if (rows.length < 30) return ''
  const m = (f: (r: Row) => number) => mean(rows.map(f))
  const w = gap(rows, (r) => r.win - r.aWin)
  const e = gap(rows, (r) => r.ev - r.aEv)
  const pWin = m((r) => r.win)
  const pVal = rows.reduce((n, r) => n + r.win * r.val, 0) / rows.reduce((n, r) => n + r.win, 0)
  const won = rows.filter((r) => r.aWin)
  const other = rows[0].other === null ? NaN : m((r) => r.other!)
  const draw = rows[0].draw === null ? NaN : m((r) => r.draw!)
  const mark = Math.abs(w.d) > 3 * w.se && Math.abs(w.d) >= 0.01 ? '!' : ' '
  return [
    name.padEnd(22, ' '),
    String(rows.length).padStart(6),
    `${pc(pWin)}/${pc(m((r) => r.aWin))} (${(w.d * 100).toFixed(1).padStart(5)}±${(w.se * 100).toFixed(1)})${mark}`,
    `${pt(pVal)}/${pt(mean(won.map((r) => r.aVal)))}`,
    `${pc(rows[0].tsumo == null ? NaN : m((r) => r.tsumo!))}/${pc(m((r) => r.aTsumo))}`,
    `${pc(m((r) => r.deal))}/${pc(m((r) => r.aDeal))}`,
    `${pc(other)}/${pc(m((r) => r.aOther))}`,
    `${pc(draw)}/${pc(m((r) => r.aDraw))}`,
    `${pt(m((r) => r.ev))}/${pt(m((r) => r.aEv))} (${e.d.toFixed(0).padStart(5)}±${e.se.toFixed(0)})`,
  ].join('  ')
}

const HEAD = '区分                      局面  和了率 予測/実際 (差±誤差)       和了点 予/実   うちツモ 予/実  放銃 予/実   他家和了 予/実  流局 予/実   収支 予測/実際 (差±誤差)'
const brier = (rows: Row[]) => mean(rows.map((r) => (r.win - r.aWin) ** 2))
const logLoss = (rows: Row[]) =>
  mean(rows.map((r) => { const p = Math.min(0.995, Math.max(0.005, r.win)); return r.aWin ? -Math.log(p) : -Math.log(1 - p) }))
/** 予測帯ごとの「予測 − 実際」の大きさを局面数で重みづけた平均（較正誤差） */
const ece = (rows: Row[]) => {
  let s = 0
  for (let b = 0; b < 20; b++) {
    const g = rows.filter((r) => Math.min(19, Math.floor(r.win * 20)) === b)
    if (g.length) s += Math.abs(mean(g.map((r) => r.win)) - mean(g.map((r) => r.aWin))) * g.length
  }
  return s / rows.length
}

function load(files: string[]): { version: string; player: string; rounds: number; rows: Row[] } {
  const ds = files.map((f) => JSON.parse(readFileSync(f, 'utf8')) as { version: string; player: string; rounds: number; rows: Row[] })
  return { version: ds[0].version, player: ds[0].player, rounds: ds.reduce((n, d) => n + d.rounds, 0), rows: ds.flatMap((d) => d.rows) }
}
const filesIn = (dir: string) => readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => join(dir, f))

export const GROUPS: [string, (r: Row) => boolean][] = [
  ['ALL discard', () => true],
  ['value-3', (r) => r.who === 'value-3'],
  ['speed-3', (r) => r.who === 'speed-3'],
  ['defense-3', (r) => r.who === 'defense-3'],
  ['speed-2', (r) => r.who === 'speed-2'],
  ['riichi declare', (r) => r.state === 'riichi'],
  ['menzen tenpai(dama)', (r) => r.state === 'menzen' && r.sh === 0],
  ['menzen 1sh', (r) => r.state === 'menzen' && r.sh === 1],
  ['menzen 2sh', (r) => r.state === 'menzen' && r.sh === 2],
  ['menzen 3sh', (r) => r.state === 'menzen' && r.sh === 3],
  ['menzen 4sh+', (r) => r.state === 'menzen' && r.sh >= 4],
  ['open tenpai', (r) => r.state === 'open' && r.sh === 0],
  ['open 1sh', (r) => r.state === 'open' && r.sh === 1],
  ['open 2sh', (r) => r.state === 'open' && r.sh === 2],
  ['open 3sh+', (r) => r.state === 'open' && r.sh >= 3],
  ['no threat', (r) => r.ri + r.op === 0],
  ['open threat only', (r) => r.ri === 0 && r.op > 0],
  ['riichi 1', (r) => r.ri === 1],
  ['riichi 2+', (r) => r.ri >= 2],
  ['riichi1 tenpai', (r) => r.ri === 1 && r.sh === 0],
  ['riichi1 1sh', (r) => r.ri === 1 && r.sh === 1],
  ['riichi1 2sh+', (r) => r.ri === 1 && r.sh >= 2],
  ['wall 60+', (r) => r.wall >= 60],
  ['wall 40-59', (r) => r.wall >= 40 && r.wall < 60],
  ['wall 20-39', (r) => r.wall >= 20 && r.wall < 40],
  ['wall 0-19', (r) => r.wall < 20],
  ['dealer', (r) => r.dealer === 1],
  ['pred 0-5%', (r) => r.win < 0.05],
  ['pred 5-15%', (r) => r.win >= 0.05 && r.win < 0.15],
  ['pred 15-30%', (r) => r.win >= 0.15 && r.win < 0.3],
  ['pred 30-50%', (r) => r.win >= 0.3 && r.win < 0.5],
  ['pred 50%+', (r) => r.win >= 0.5],
]

function report(files: string[]): void {
  const d = load(files)
  const dis = d.rows.filter((r) => r.group === 'discard')
  console.log(`■ 理論と実際のズレ（${d.version}・打ち手 ${d.player}・${d.rounds}局・打牌 ${dis.length}局面）`)
  console.log(`和了率：Brier ${brier(dis).toFixed(4)}・log-loss ${logLoss(dis).toFixed(4)}・較正誤差 ${(ece(dis) * 100).toFixed(2)}ポイント`)
  console.log(HEAD)
  for (const [name, f] of GROUPS) {
    const s = summary(name, dis.filter(f))
    if (s) console.log(s)
  }
  for (const g of ['call', 'pass'] as const) {
    const rs = d.rows.filter((r) => r.group === g)
    for (const [name, f] of [[g, () => true], [`${g} 0sh`, (r: Row) => r.sh === 0], [`${g} 1sh`, (r: Row) => r.sh === 1], [`${g} 2sh`, (r: Row) => r.sh === 2], [`${g} 3sh+`, (r: Row) => r.sh >= 3]] as [string, (r: Row) => boolean][]) {
      const s = summary(name, rs.filter(f))
      if (s) console.log(s)
    }
  }
  const drawn = dis.filter((r) => r.aDraw)
  console.log(`流局時の聴牌 ${pc(mean(drawn.map((r) => r.aTen)))}%・放銃の失点 ${pt(mean(dis.filter((r) => r.aDeal).map((r) => r.aLoss)))}・他家和了の支払い ${pt(mean(dis.filter((r) => r.aOther).map((r) => r.aOtherPay)))}・和了のツモ割合 ${pc(mean(dis.filter((r) => r.aWin).map((r) => r.aTsumo)))}%`)
}

/** 同じ局面で2つの版の当たり具合を比べる（差の誤差も局ごとにまとめる） */
function compare(a: string, b: string): void {
  const A = load(filesIn(a))
  const B = load(filesIn(b))
  const key = (r: Row) => `${r.r}-${r.id}-${r.seat}-${r.group}`
  const mb = new Map(B.rows.map((r) => [key(r), r]))
  const pairs = A.rows.filter((r) => r.group === 'discard' && mb.has(key(r))).map((r) => ({ a: r, b: mb.get(key(r))! }))
  console.log(`■ ${A.version} → ${B.version}（同じ ${pairs.length}局面）`)
  console.log('区分                      局面   和了率の差 前→後    Brier 前→後 (差±誤差, ×10000)      収支の差 前→後   収支の二乗誤差の変化')
  for (const [name, f] of GROUPS) {
    const ps = pairs.filter((p) => f(p.a))
    if (ps.length < 30) continue
    const g = gap(ps.map((p) => ({ ...p.a, win: (p.b.win - p.b.aWin) ** 2 - (p.a.win - p.a.aWin) ** 2 })), (r) => r.win)
    const mse = mean(ps.map((p) => (p.b.ev - p.b.aEv) ** 2 - (p.a.ev - p.a.aEv) ** 2)) / mean(ps.map((p) => (p.a.ev - p.a.aEv) ** 2))
    const dw = (k: 'a' | 'b') => mean(ps.map((p) => p[k].win - p[k].aWin)) * 100
    const de = (k: 'a' | 'b') => mean(ps.map((p) => p[k].ev - p[k].aEv))
    console.log(
      `${name.padEnd(22)}  ${String(ps.length).padStart(6)}   ${dw('a').toFixed(1).padStart(5)} → ${dw('b').toFixed(1).padStart(5)}    ${brier(ps.map((p) => p.a)).toFixed(4)} → ${brier(ps.map((p) => p.b)).toFixed(4)} (${(g.d * 1e4).toFixed(1).padStart(6)}±${(g.se * 1e4).toFixed(1)})   ${de('a').toFixed(0).padStart(5)} → ${de('b').toFixed(0).padStart(5)}   ${(mse * 100).toFixed(2)}%`,
    )
  }
  const pa = pairs.map((p) => p.a)
  const pb = pairs.map((p) => p.b)
  console.log(`log-loss ${logLoss(pa).toFixed(4)} → ${logLoss(pb).toFixed(4)}　較正誤差 ${(ece(pa) * 100).toFixed(2)} → ${(ece(pb) * 100).toFixed(2)}ポイント`)
}

if (process.argv[1]?.endsWith('theory-check.ts')) {
  const [mode, ...args] = process.argv.slice(2)
  if (mode === 'run') run(Number(args[0] ?? 100), Number(args[1] ?? 7_000_000), args[2] ?? 'calibration-raw/theory/raw.json', (args[3] ?? 'ai') as 'ai' | 'engine')
  else if (mode === 'report') report(args.flatMap((a) => (a.endsWith('.json') ? [a] : filesIn(a))))
  else if (mode === 'compare') compare(args[0], args[1])
  else console.log('使い方はファイルの先頭のコメントを見てください')
}
