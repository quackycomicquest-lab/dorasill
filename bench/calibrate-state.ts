/**
 * 自分の手の状態ごとに「他家の和了で局が終わる確率」「自分の打牌が当たる確率」「他家の立直が出る確率」を実測し、
 * calibration.json の byState に書き込む（評価エンジン v0.9.0）
 *
 *   npx tsx bench/calibrate-state.ts run <半荘数> <seed開始> <出力.json>   … 並列に何本か動かす
 *   npx tsx bench/calibrate-state.ts merge <出力.json...>                 … 合算して calibration.json に書く
 *
 * それまでは、ノーテンの局面にも「全ての局面の平均」を使っていた。平均には、自分が聴牌・立直していて他家が和了りにくい局面も
 * 入っている（聴牌の側だけ実測の倍率で下げていた）ので、ノーテンの局面で他家の和了を少なく、流局を多く見ていた。
 *
 * 他家の和了は「他家が山から1枚ツモるごと」に数える（シミュレーションの1手＝山1枚と同じ数え方。鳴いて切った打牌は数えない）。
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { createAiBot } from '../src/engine/ai/player'
import { makeProfile } from '../src/engine/ai/profile'
import { SELF_STATES, WALL_BAND, type SelfState } from '../src/engine/calibration/calibration'
import { MahjongGame } from '../src/engine/game/game'
import type { Seat } from '../src/engine/game/types'
import { getPlayerView } from '../src/engine/game/view'
import { createRng } from '../src/engine/game/wall'
import { calculateShanten } from '../src/engine/rules/shanten'
import { countsOfTiles, type PhysicalTile } from '../src/engine/rules/tile'

const BANDS = 14 // 山の残り÷5
/**
 * 脅威の分け方：0 立直者なし、1 立直者なし・2副露以上がいる、2 立直1人、3 立直2人以上。
 * 数えるときの 0 は「2副露以上もいない」。書き込むときの 0 は、この先だれかが2副露になる分も入るよう 0 と 1 を合わせる
 */
const THREATS = 4
const PROFILES = [makeProfile('speed', 3), makeProfile('defense', 3), makeProfile('value', 3), makeProfile('speed', 2)]

interface Cell {
  n: number
  hits: number
  loss: number
}
type Table = Record<SelfState, Cell[][]>
interface Raw {
  games: number
  /** 他家のツモ1回ごと（n）に、他家の和了で局が終わった回数（hits） */
  end: Table
  /** 自分の打牌1回ごと（n）に、放銃した回数（hits）と失点の合計 */
  deal: Table
  /** 他家のツモ1回ごと（n）に、その他家が立直した回数（hits） */
  appear: Table
}
const table = (): Table =>
  Object.fromEntries(
    SELF_STATES.map((s) => [s, Array.from({ length: THREATS }, () => Array.from({ length: BANDS }, () => ({ n: 0, hits: 0, loss: 0 })))]),
  ) as Table
const empty = (): Raw => ({ games: 0, end: table(), deal: table(), appear: table() })
const band = (wall: number) => Math.min(BANDS - 1, Math.floor(wall / WALL_BAND))

function stateOf(hand: PhysicalTile[], melds: { type: string }[], riichi: boolean): SelfState {
  if (riichi) return 'riichi'
  const sh = calculateShanten(countsOfTiles(hand), melds.length).shanten
  if (sh <= 0) return melds.some((m) => m.type !== 'ankan') ? 'open' : 'dama'
  return sh === 1 ? 'one' : 'far'
}

function run(games: number, seedStart: number, out: string): void {
  const raw = empty()
  const t0 = performance.now()
  for (let g = 0; g < games; g++) {
    const seed = seedStart + g
    const rand = createRng(seed * 977)
    const bots = [0, 1, 2, 3].map((s) => createAiBot(PROFILES[(s + seed) % 4], rand))
    const game = new MahjongGame({ seed })
    raw.games++
    let states: (SelfState | null)[] = [null, null, null, null]
    let discards: { id: number; cell: Cell }[] = []
    const threatOf = (p: Seat): number => {
      const others = game.round.players.filter((_, s) => s !== p)
      const ri = others.filter((o) => o.riichi).length
      if (ri > 0) return ri === 1 ? 2 : 3
      return others.some((o) => o.melds.filter((m) => m.type !== 'ankan').length >= 2) ? 1 : 0
    }
    const cellOf = (p: Seat, kind: 'end' | 'appear' = 'end'): Cell => {
      const pl = game.round.players[p]
      const s = (states[p] ??= stateOf(pl.hand, pl.melds, !!pl.riichi))
      return raw[kind][s][threatOf(p)][band(game.round.wall.length)]
    }
    while (game.phase.type !== 'gameEnd') {
      if (game.phase.type === 'roundEnd') {
        const res = game.phase.result
        if (res.type === 'agari') {
          const involved = new Set(res.wins.flatMap((w) => (w.from === null ? [w.seat] : [w.seat, w.from])))
          const tsumo = res.wins[0].from === null
          for (let p = 0 as Seat; p < 4; p = (p + 1) as Seat) {
            if (involved.has(p)) continue
            const c = cellOf(p)
            c.hits++
            c.loss += Math.max(0, -res.deltas[p])
            if (tsumo) c.n++ // 和了ったツモも「他家のツモ1回」
          }
          for (const w of res.wins) {
            if (w.from === null) continue
            const d = discards.find((x) => x.id === w.winTile.id)
            if (d) {
              d.cell.hits++
              d.cell.loss += w.value.payment.main + w.value.payment.mainBonus
            }
          }
        }
        states = [null, null, null, null]
        discards = []
        game.apply({ type: 'nextRound' })
        continue
      }
      const seat = game.pendingSeats()[0] as Seat
      const view = getPlayerView(game, seat)
      const action = bots[seat](view)
      if (action.type === 'discard') {
        if (view.drawn) {
          for (let p = 0 as Seat; p < 4; p = (p + 1) as Seat) {
            if (p === seat) continue
            cellOf(p).n++
            const a = cellOf(p, 'appear')
            a.n++
            if (action.riichi) a.hits++
          }
        }
        const me = view.players[seat]
        const s = stateOf(view.hand.filter((t) => t.id !== action.tileId), me.melds, me.riichi || !!action.riichi)
        const cell = raw.deal[s][threatOf(seat)][band(game.round.wall.length)]
        cell.n++
        discards.push({ id: action.tileId, cell })
      }
      if (action.type !== 'pass') states[seat] = null
      game.apply(action)
    }
  }
  mkdirSync(dirname(out), { recursive: true })
  writeFileSync(out, JSON.stringify(raw))
  console.log(`${games}半荘（${((performance.now() - t0) / 1000).toFixed(0)}秒）→ ${out}`)
}

function merge(files: string[]): void {
  const sum = empty()
  for (const f of files) {
    const d = JSON.parse(readFileSync(f, 'utf8')) as Raw
    sum.games += d.games
    for (const k of ['end', 'deal', 'appear'] as const)
      for (const s of SELF_STATES)
        d[k][s].forEach((row, t) =>
          row.forEach((c, b) => {
            const x = sum[k][s][t][b]
            x.n += c.n
            x.hits += c.hits
            x.loss += c.loss
          }),
        )
  }
  for (const tb of [sum.end, sum.deal, sum.appear])
    for (const s of SELF_STATES)
      tb[s][0].forEach((c, b) => {
        c.n += tb[s][1][b].n
        c.hits += tb[s][1][b].hits
        c.loss += tb[s][1][b].loss
      })
  /**
   * 放銃は、聴牌していない2つの状態（far・one）を1つにまとめる。far の放銃が少ないのは、遠い手の AI が自分から降りているためで、
   * 手を進めたから危なくなるのではない。分けたままだと「手を進めるほど損」と読んでしまう（同じ局面から2通りに打たせた loss-check では、
   * 向聴を保つ打牌と戻す打牌の放銃の差はほとんどなかった）
   */
  sum.deal.far.forEach((row, t) =>
    row.forEach((c, b) => {
      const o = sum.deal.one[t][b]
      c.n = o.n = c.n + o.n
      c.hits = o.hits = c.hits + o.hits
      c.loss = o.loss = c.loss + o.loss
    }),
  )
  /**
   * 1マスの標本が少ないところは、同じ脅威・同じ山の残りの「全ての状態」の平均に寄せる
   * （全体の平均を、標本 300 回分の重みで足す）
   */
  const PRIOR = 300
  const rates = (tb: Table) =>
    Object.fromEntries(
      SELF_STATES.map((s) => [
        s,
        tb[s].map((row, t) =>
          row.map((c, b) => {
            const all = SELF_STATES.reduce((a, q) => ({ n: a.n + tb[q][t][b].n, h: a.h + tb[q][t][b].hits }), { n: 0, h: 0 })
            const prior = all.n > 0 ? all.h / all.n : 0
            return c.n + all.n === 0 ? 0 : Math.round(((c.hits + PRIOR * prior) / (c.n + PRIOR)) * 1e5) / 1e5
          }),
        ),
      ]),
    ) as Record<SelfState, number[][]>
  const file = new URL('../src/engine/calibration/calibration.json', import.meta.url)
  const json = JSON.parse(readFileSync(file, 'utf8'))
  json.byState = { ...json.byState, otherEnd: rates(sum.end), dealIn: rates(sum.deal), riichiAppear: rates(sum.appear), games: sum.games, generatedAt: new Date().toISOString() }
  writeFileSync(file, JSON.stringify(json, null, 2) + '\n')
  console.log(`${sum.games}半荘を合算して byState を書きました`)
  for (const [k, tb] of [['他家の和了（他家のツモ1回あたり %）', sum.end], ['放銃（自分の打牌1回あたり %）', sum.deal], ['他家の立直が出る（他家のツモ1回あたり %）', sum.appear]] as const) {
    console.log(k)
    for (const s of SELF_STATES)
      tb[s].forEach((row, t) => console.log(`  ${s.padEnd(7)} 脅威${t} ${row.map((c) => (c.n ? ((c.hits / c.n) * 100).toFixed(1) : '-').padStart(5)).join('')}   n=${row.reduce((a, c) => a + c.n, 0)}`))
  }
}

const [mode, ...args] = process.argv.slice(2)
if (mode === 'run') run(Number(args[0] ?? 500), Number(args[1] ?? 8_000_000), args[2] ?? 'state-raw.json')
else if (mode === 'merge') merge(args)
else console.log('使い方: calibrate-state.ts run <半荘数> <seed開始> <出力.json> ／ calibrate-state.ts merge <出力.json...>')
