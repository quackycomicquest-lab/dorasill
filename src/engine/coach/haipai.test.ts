import { describe, expect, it } from 'vitest'
import { MahjongGame } from '../game/game'
import { efficiencyBot } from '../game/simpleBots'
import { getPlayerView } from '../game/view'
import { haipaiScore, isFirstOwnTurn, stanceStats, type HaipaiScore } from './haipai'

const table = { full: { fastWinRate: 0.17, highWinValue: 5100 }, light: { fastWinRate: 0.2, highWinValue: 5000 } }

describe('配牌の方針（4分類）', () => {
  it('和了率と打点が区切り以上かで分ける（区切りちょうどは「以上」に入る）', () => {
    expect(haipaiScore(0.25, 8000, 'full', table)?.stance).toBe('push')
    expect(haipaiScore(0.25, 3900, 'full', table)?.stance).toBe('speed')
    expect(haipaiScore(0.1, 8000, 'full', table)?.stance).toBe('build')
    expect(haipaiScore(0.1, 3900, 'full', table)?.stance).toBe('fold')
    expect(haipaiScore(0.17, 5100, 'full', table)?.stance).toBe('push')
  })

  it('評価の精度ごとの区切りを使う', () => {
    expect(haipaiScore(0.18, 5000, 'full', table)?.stance).toBe('speed')
    expect(haipaiScore(0.18, 5000, 'light', table)?.stance).toBe('build')
  })

  it('区切りがなければ null', () => {
    expect(haipaiScore(0.3, 8000, 'full', null)).toBeNull()
  })
})

describe('方針ごとの成績', () => {
  it('局の最初の判断で分かった方針で、その局の判断をまとめる', () => {
    const push = haipaiScore(0.3, 8000, 'full', table) as HaipaiScore
    const fold = haipaiScore(0.1, 3000, 'full', table) as HaipaiScore
    const stats = stanceStats([
      { roundKey: 'g1-0', score: 90, haipai: push },
      { roundKey: 'g1-0', score: 70, haipai: null },
      { roundKey: 'g1-1', score: 40, haipai: fold },
      { roundKey: 'g1-1', score: 60, haipai: null },
      { roundKey: 'g1-2', score: 100, haipai: null }, // 最初の判断が無い局は数えない
    ])
    const by = Object.fromEntries(stats.map((s) => [s.stance, s]))
    expect(by.push).toMatchObject({ rounds: 1, decisions: 2, averageScore: 80 })
    expect(by.fold).toMatchObject({ rounds: 1, decisions: 2, averageScore: 50 })
    expect(by.speed).toMatchObject({ rounds: 0, decisions: 0, averageScore: null })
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
