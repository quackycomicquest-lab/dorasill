import { describe, expect, it } from 'vitest'
import { MahjongGame } from '../game/game'
import { efficiencyBot } from '../game/simpleBots'
import { getPlayerView } from '../game/view'
import { haipaiScore, isFirstOwnTurn, normalQuantile, rankInTable } from './haipai'

/** 価値 0〜100 が一様に分布している表（価値 x の配牌は下から x%） */
const linear = Array.from({ length: 101 }, (_, i) => i)
const table = { full: { dealer: linear, nonDealer: linear }, light: { dealer: linear, nonDealer: linear } }

describe('正規分布の分位点', () => {
  it('よく知られた値と一致する', () => {
    expect(normalQuantile(0.5)).toBeCloseTo(0, 6)
    expect(normalQuantile(0.8413447)).toBeCloseTo(1, 4)
    expect(normalQuantile(0.0227501)).toBeCloseTo(-2, 4)
    expect(normalQuantile(0.9986501)).toBeCloseTo(3, 3)
  })
})

describe('分位点の表での順位', () => {
  it('表の間は線形に補う。表の外は 0 と 1', () => {
    expect(rankInTable(50, linear)).toBeCloseTo(0.5)
    expect(rankInTable(84.5, linear)).toBeCloseTo(0.845)
    expect(rankInTable(-10, linear)).toBe(0)
    expect(rankInTable(200, linear)).toBe(1)
    expect(rankInTable(15, [0, 10, 10, 10, 20])).toBeGreaterThanOrEqual(0.75)
  })
})

describe('配牌の偏差値', () => {
  it('中央は偏差値50、上位16%は60、上位2%は70', () => {
    expect(haipaiScore(50, false, 'full', table)).toEqual({ deviation: 50, top: 50, dealer: false })
    expect(haipaiScore(84.13, false, 'full', table)?.deviation).toBe(60)
    expect(haipaiScore(84.13, false, 'full', table)?.top).toBe(16)
    expect(haipaiScore(97.72, true, 'light', table)?.deviation).toBe(70)
  })

  it('表の外でも偏差値は 21〜79 に収まり、上位は 1〜99%', () => {
    const hi = haipaiScore(10_000, false, 'full', table)!
    const lo = haipaiScore(-10_000, false, 'full', table)!
    expect(hi.deviation).toBeLessThanOrEqual(79)
    expect(lo.deviation).toBeGreaterThanOrEqual(21)
    expect(hi.top).toBe(1)
    expect(lo.top).toBe(99)
  })

  it('基準の表がなければ null', () => {
    expect(haipaiScore(0, false, 'full', null)).toBeNull()
  })
})

describe('最初の自分の番', () => {
  it('配牌直後の親の番は最初の番、1枚切った後の番は違う', () => {
    const game = new MahjongGame({ seed: 7 })
    const dealer = game.round.dealer
    expect(isFirstOwnTurn(getPlayerView(game, dealer))).toBe(true)
    // 親が切って一周するまで進める（鳴き・和了が起きても、親の2回目の番では最初の番ではない）
    while (game.phase.type !== 'roundEnd') {
      const seat = game.pendingSeats()[0]
      const view = getPlayerView(game, seat)
      if (seat === dealer && view.drawn && view.players[dealer].river.length > 0) {
        expect(isFirstOwnTurn(view)).toBe(false)
        break
      }
      game.apply(efficiencyBot(view))
    }
  })
})
