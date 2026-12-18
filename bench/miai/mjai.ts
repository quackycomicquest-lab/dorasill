/**
 * DORASILL の対局記録（GameEvent）を MJAI 形式のイベントに直す（bench/miai-compare.ts 用）
 *
 * 1人の席（viewer）から見た形にする。他家の配牌とツモ牌は "?"（見えない牌）。
 * MJAI は麻雀AIどうしをつなぐ共通の形式で、Miai（Mikiri）はこれを読んで判断する。
 */

import type { MahjongGame } from '../../src/engine/game/game'
import type { CalledMeld, DrawReason, GameEvent, Seat } from '../../src/engine/game/types'
import type { PhysicalTile, TileKind } from '../../src/engine/rules/tile'

export interface MjaiEvent {
  type: string
  [key: string]: unknown
}

const HONORS = ['E', 'S', 'W', 'N', 'P', 'F', 'C'] as const
const SUITS = ['m', 'p', 's'] as const

/** 牌の種類（0〜33）と赤を MJAI の表記にする（1m〜9s、E S W N、白 P・發 F・中 C、赤5 は 5mr など） */
export function mjaiTile(kind: TileKind, red = false): string {
  if (kind >= 27) return HONORS[kind - 27]
  return `${(kind % 9) + 1}${SUITS[Math.floor(kind / 9)]}${red ? 'r' : ''}`
}

/** MJAI の表記を牌の種類と赤に戻す（"?" は null） */
export function parseMjaiTile(s: string): { kind: TileKind; red: boolean } | null {
  if (s === '?') return null
  const h = HONORS.indexOf(s as (typeof HONORS)[number])
  if (h >= 0) return { kind: 27 + h, red: false }
  const suit = SUITS.indexOf(s[1] as (typeof SUITS)[number])
  const rank = Number(s[0])
  if (suit < 0 || !(rank >= 1 && rank <= 9)) throw new Error(`MJAI の牌の表記が読めません: ${s}`)
  return { kind: suit * 9 + rank - 1, red: s.endsWith('r') }
}

const tileOf = (t: PhysicalTile) => mjaiTile(t.kind, t.red)
const windOf = (w: TileKind) => HONORS[w - 27]

/** 途中流局の理由（荒牌流局は理由なし） */
const DRAW_REASON: Record<DrawReason, string | null> = {
  exhaustive: null,
  kyuushu: 'kyuushu_kyuuhai',
  suufon: 'suufon_renda',
  suucha: 'suucha_riichi',
  suukan: 'suukaikan',
  sanchahou: 'sanchahou',
}

/** 鳴き・カンの面子から、鳴いた牌を除いた「手から出した牌」 */
const consumedOf = (m: CalledMeld) => m.tiles.filter((t) => t.id !== m.calledTile?.id).map(tileOf)

/**
 * GameEvent 1つを MJAI のイベント（0個以上）に直す。
 * @param startHand roundStart のときだけ使う：viewer の配牌13枚
 */
export function toMjai(ev: GameEvent, viewer: Seat, startHand: PhysicalTile[] | null): MjaiEvent[] {
  switch (ev.type) {
    case 'roundStart': {
      if (!startHand || startHand.length !== 13) throw new Error('配牌（13枚）が要ります')
      const hidden = Array<string>(13).fill('?')
      return [
        {
          type: 'start_kyoku',
          bakaze: windOf(ev.info.wind),
          // 起家は席0（src/engine/game/game.ts の new MahjongGame）なので、親の席＋1 が局の番号
          kyoku: ev.info.dealer + 1,
          honba: ev.info.honba,
          kyotaku: ev.info.kyoutaku,
          oya: ev.info.dealer,
          dora_marker: mjaiTile(ev.doraIndicator),
          scores: [...ev.points],
          tehais: [0, 1, 2, 3].map((s) => (s === viewer ? startHand.map(tileOf) : hidden)),
        },
      ]
    }
    case 'draw':
      return [{ type: 'tsumo', actor: ev.seat, pai: ev.seat === viewer ? tileOf(ev.tile) : '?' }]
    case 'discard': {
      const dahai = { type: 'dahai', actor: ev.seat, pai: tileOf(ev.tile), tsumogiri: ev.tsumogiri }
      return ev.riichi ? [{ type: 'reach', actor: ev.seat }, dahai] : [dahai]
    }
    case 'riichiAccepted':
      return [{ type: 'reach_accepted', actor: ev.seat }]
    case 'call': {
      const m = ev.meld
      return [{ type: m.type, actor: ev.seat, target: m.from, pai: tileOf(m.calledTile!), consumed: consumedOf(m) }]
    }
    case 'kan': {
      const m = ev.meld
      if (m.type === 'ankan') return [{ type: 'ankan', actor: ev.seat, consumed: m.tiles.map(tileOf) }]
      // 加槓は、ポンの3枚の後ろに足した牌が付く（src/engine/game/game.ts の completeKakan）
      if (m.type === 'kakan')
        return [{ type: 'kakan', actor: ev.seat, pai: tileOf(m.tiles[3]), consumed: m.tiles.slice(0, 3).map(tileOf) }]
      return [{ type: 'daiminkan', actor: ev.seat, target: m.from, pai: tileOf(m.calledTile!), consumed: consumedOf(m) }]
    }
    case 'doraReveal':
      return [{ type: 'dora', dora_marker: mjaiTile(ev.indicator) }]
    case 'roundEnd': {
      const r = ev.result
      const end: MjaiEvent = { type: 'end_kyoku' }
      if (r.type === 'agari')
        return [
          ...r.wins.map((w) => ({ type: 'hora', actor: w.seat, target: w.from ?? w.seat, pai: tileOf(w.winTile) })),
          end,
        ]
      const reason = DRAW_REASON[r.reason]
      return [reason ? { type: 'ryukyoku', reason } : { type: 'ryukyoku' }, end]
    }
    case 'gameEnd':
      return [{ type: 'end_game' }]
  }
}

/**
 * 対局の記録を少しずつ MJAI に直す。行動を1つ適用するたびに drain() を呼ぶ
 * （配牌は記録に残らないので、局の始めに手牌から取り出す。その直後に呼ぶことが前提）。
 */
export class MjaiStream {
  private next = 0
  private readonly game: MahjongGame
  private readonly viewer: Seat
  constructor(game: MahjongGame, viewer: Seat) {
    this.game = game
    this.viewer = viewer
  }

  /** まだ直していない記録を MJAI に直して返す */
  drain(): MjaiEvent[] {
    const log = this.game.state.log
    const out: MjaiEvent[] = []
    for (; this.next < log.length; this.next++) {
      const ev = log[this.next]
      out.push(...toMjai(ev, this.viewer, ev.type === 'roundStart' ? this.startHand(this.next) : null))
    }
    return out
  }

  /** 局の始めの配牌。roundStart の直後に親の最初のツモが記録されるので、viewer が親ならその1枚を除く */
  private startHand(i: number): PhysicalTile[] {
    if (i !== this.game.state.log.length - 2 && i !== this.game.state.log.length - 1)
      throw new Error('drain() は行動を1つ適用するたびに呼んでください（配牌が取り出せません）')
    const next = this.game.state.log[i + 1]
    const drawn = next?.type === 'draw' && next.seat === this.viewer ? next.tile.id : -1
    return this.game.round.players[this.viewer].hand.filter((t) => t.id !== drawn)
  }
}
