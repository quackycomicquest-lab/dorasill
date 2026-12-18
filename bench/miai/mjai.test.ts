import { describe, expect, it } from 'vitest'
import { createAiBot } from '../../src/engine/ai/player'
import { makeProfile } from '../../src/engine/ai/profile'
import { MahjongGame } from '../../src/engine/game/game'
import type { Seat } from '../../src/engine/game/types'
import { getPlayerView } from '../../src/engine/game/view'
import { createRng } from '../../src/engine/game/wall'
import { mjaiTile, MjaiStream, parseMjaiTile, type MjaiEvent } from './mjai'

describe('MJAI の牌の表記', () => {
  it('34種と赤5を表記にして、元に戻せる', () => {
    for (let k = 0; k < 34; k++) expect(parseMjaiTile(mjaiTile(k))).toEqual({ kind: k, red: false })
    for (const k of [4, 13, 22]) expect(parseMjaiTile(mjaiTile(k, true))).toEqual({ kind: k, red: true })
    expect([mjaiTile(0), mjaiTile(13, true), mjaiTile(26), mjaiTile(27), mjaiTile(31), mjaiTile(33)]).toEqual([
      '1m',
      '5pr',
      '9s',
      'E',
      'P',
      'C',
    ])
  })
})

/** MJAI のイベントだけから、viewer の手牌を組み立て直す（Miai が見ている手牌） */
function replayHand(events: MjaiEvent[], viewer: Seat, hand: string[]): string[] {
  const remove = (t: string) => {
    const i = hand.indexOf(t)
    if (i < 0) throw new Error(`手牌に ${t} がありません`)
    hand.splice(i, 1)
  }
  for (const e of events) {
    if (e.type === 'start_kyoku') hand = [...(e.tehais as string[][])[viewer]]
    if (e.actor !== viewer) continue
    if (e.type === 'tsumo') hand.push(String(e.pai))
    if (e.type === 'dahai' || e.type === 'kakan') remove(String(e.pai))
    if (['chi', 'pon', 'daiminkan', 'ankan'].includes(e.type)) for (const t of e.consumed as string[]) remove(t)
  }
  return hand
}

describe('対局の記録を MJAI に直す', () => {
  it('どの時点でも、MJAI から組み立てた手牌が実際の手牌と一致し、他家のツモは見えない', () => {
    const viewer: Seat = 2
    const rand = createRng(42)
    // 鳴き・立直を含むように、鳴きやすい AI どうしで打つ
    const bots = [0, 1, 2, 3].map(() => createAiBot(makeProfile('speed', 3), rand))
    const game = new MahjongGame({ seed: 4242 })
    const stream = new MjaiStream(game, viewer)
    const all: MjaiEvent[] = []
    let hand: string[] = []
    const check = () => {
      const events = stream.drain()
      all.push(...events)
      hand = replayHand(events, viewer, hand)
      const actual = game.round.players[viewer].hand.map((t) => mjaiTile(t.kind, t.red))
      expect([...hand].sort()).toEqual([...actual].sort())
    }
    check()
    for (let step = 0; step < 20000 && game.phase.type !== 'gameEnd'; step++) {
      if (game.phase.type === 'roundEnd') game.apply({ type: 'nextRound' })
      else {
        const seat = game.pendingSeats()[0]
        game.apply(bots[seat](getPlayerView(game, seat)))
      }
      check()
    }
    expect(game.phase.type).toBe('gameEnd')
    const types = new Set(all.map((e) => e.type))
    for (const t of ['start_kyoku', 'tsumo', 'dahai', 'pon', 'chi', 'reach', 'reach_accepted', 'hora', 'end_kyoku', 'end_game'])
      expect(types, t).toContain(t)
    expect(all.filter((e) => e.type === 'tsumo' && e.actor !== viewer).every((e) => e.pai === '?')).toBe(true)
    // 立直は宣言（reach）→ 宣言牌（dahai）の順
    all.forEach((e, i) => e.type === 'reach' && expect(all[i + 1]).toMatchObject({ type: 'dahai', actor: e.actor }))
  })
})
