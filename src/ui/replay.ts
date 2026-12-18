/**
 * 牌譜の再生（対局の振り返り画面）
 *
 * 保存した対局（seed＋全行動）を最初から1手ずつ再現し、見せる場面（コマ）を並べる。
 * コマは「ある行動の直前の盤面」。スキップ（見送り）は盤面が変わらないので、評価した自分の見送り以外は飛ばす。
 * 自分の判断のコマは、その判断の評価（decisionId = 行動の番号）と結び付けて表示する。
 */
import { MahjongGame } from '../engine/game/game'
import type { Action, RoundResult, Seat } from '../engine/game/types'
import { getPlayerView, type PlayerView } from '../engine/game/view'
import type { PhysicalTile } from '../engine/rules/tile'
import type { GameRecord } from '../storage/db'

export interface ReplayFrame {
  /** このコマの直後に行う行動の番号（評価の decisionId と同じ）。最後のコマは行動の数 */
  index: number
  /** このコマの直後に行う行動（最後のコマは null） */
  action: Action | null
  /** 自分（席0）から見た盤面。lastDiscard は「直前の打牌」に置き換えてある */
  view: PlayerView
  /** 4人の手牌（振り返りでは他家の手牌も見せる） */
  hands: PhysicalTile[][]
  /** 手番の席がツモった牌 */
  drawn: { seat: Seat; tileId: number } | null
  activeSeat: Seat | null
  /** 局の何巡目か（一番多く切った人の打牌の数。配牌直後は 0） */
  junme: number
  /** 局の終わりのコマなら、その結果 */
  result: RoundResult | null
  gameEnded: boolean
}

/** 対局を再現して、全部のコマを作る。evaluated は評価のある判断の番号（見送りでもコマにする） */
export function buildReplay(game: Pick<GameRecord, 'seed' | 'settings' | 'actions'>, evaluated: Set<number>): ReplayFrame[] {
  const g = new MahjongGame({ seed: game.seed, config: { length: game.settings.length } })
  const frames: ReplayFrame[] = []
  let lastDiscard: { seat: Seat; tileId: number } | null = null
  let roundIndex = -1
  const push = (index: number, action: Action | null) => {
    if (g.state.roundIndex !== roundIndex) {
      roundIndex = g.state.roundIndex
      lastDiscard = null
    }
    const view = getPlayerView(g, 0)
    const ph = g.phase
    const r = g.round
    const ld = lastDiscard
    const river = ld ? view.players[ld.seat].river : []
    const stillLast = ld !== null && river.length > 0 && river[river.length - 1].tile.id === ld.tileId
    view.lastDiscard = stillLast ? { seat: ld.seat, tile: river[river.length - 1].tile } : null
    frames.push({
      index,
      action,
      view,
      hands: r.players.map((p) => p.hand.map((t) => ({ ...t }))),
      drawn: ph.type === 'turn' && ph.drawn ? { seat: ph.seat, tileId: ph.drawn.id } : null,
      activeSeat: ph.type === 'turn' ? ph.seat : ph.type === 'response' ? ph.actor : null,
      junme: Math.max(...r.players.map((p) => p.discardCount)),
      result: ph.type === 'roundEnd' ? structuredClone(ph.result) : null,
      gameEnded: ph.type === 'gameEnd',
    })
  }
  game.actions.forEach((a, i) => {
    if (a.type !== 'pass' || evaluated.has(i)) push(i, a)
    if (a.type === 'discard') lastDiscard = { seat: a.seat, tileId: a.tileId }
    g.apply(a)
  })
  push(game.actions.length, null)
  return frames
}

/** その局の最初のコマ */
export function roundStart(frames: ReplayFrame[], at: number): number {
  const ri = frames[at].view.roundIndex
  let i = at
  while (i > 0 && frames[i - 1].view.roundIndex === ri) i--
  return i
}

/** 前の局へ（局の途中なら、その局の最初へ） */
export function prevRound(frames: ReplayFrame[], at: number): number {
  const start = roundStart(frames, at)
  return start < at || start === 0 ? start : roundStart(frames, start - 1)
}

/** 次の局の最初へ（最後の局なら最後のコマへ） */
export function nextRound(frames: ReplayFrame[], at: number): number {
  const ri = frames[at].view.roundIndex
  const i = frames.findIndex((f, k) => k > at && f.view.roundIndex !== ri)
  return i === -1 ? frames.length - 1 : i
}

/** 同じ局の中で、1巡前の最初のコマへ */
export function prevJunme(frames: ReplayFrame[], at: number): number {
  const start = roundStart(frames, at)
  const target = Math.max(0, frames[at].junme - 1)
  for (let i = start; i < at; i++) if (frames[i].junme >= target) return i
  return start
}

/** 同じ局の中で、1巡後の最初のコマへ（無ければその局の最後のコマ） */
export function nextJunme(frames: ReplayFrame[], at: number): number {
  const ri = frames[at].view.roundIndex
  const target = frames[at].junme + 1
  let last = at
  for (let i = at + 1; i < frames.length && frames[i].view.roundIndex === ri; i++) {
    if (frames[i].junme >= target) return i
    last = i
  }
  return last
}

/** 条件に合う前（dir = -1）または次（dir = 1）のコマ。無ければ null */
export function findFrame(frames: ReplayFrame[], at: number, dir: 1 | -1, ok: (f: ReplayFrame) => boolean): number | null {
  for (let i = at + dir; i >= 0 && i < frames.length; i += dir) if (ok(frames[i])) return i
  return null
}
