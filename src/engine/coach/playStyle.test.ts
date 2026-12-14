import { describe, expect, it } from 'vitest'
import { MahjongGame } from '../game/game'
import { efficiencyBot } from '../game/simpleBots'
import { getPlayerView } from '../game/view'
import { countPlayStyle, nearestType, playStyle, type PlayStyleCounts } from './playStyle'

describe('気風', () => {
  it('局ごとの和了・放銃・鳴き・立直を数える', () => {
    const game = new MahjongGame({ seed: 11, config: { length: 'tonpuu' } })
    while (game.phase.type !== 'gameEnd') {
      if (game.phase.type === 'roundEnd') {
        game.apply({ type: 'nextRound' })
        continue
      }
      const seat = game.pendingSeats()[0]
      game.apply(efficiencyBot(getPlayerView(game, seat)))
    }
    const ends = game.state.log.filter((e) => e.type === 'roundEnd').length
    const all = [0, 1, 2, 3].map((s) => countPlayStyle(game.state.log, s as 0 | 1 | 2 | 3))
    // 全員の局数は同じ。和了の合計は、和了で終わった局の和了者の数と一致する
    for (const c of all) expect(c.rounds).toBe(ends)
    const winners = game.state.log.reduce((n, e) => n + (e.type === 'roundEnd' && e.result.type === 'agari' ? e.result.wins.length : 0), 0)
    expect(all.reduce((n, c) => n + c.wins, 0)).toBe(winners)
  })

  it('率を 0〜100 に伸ばす（放銃は少ないほど高い）', () => {
    const c: PlayStyleCounts = { rounds: 100, wins: 30, winPoints: 30 * 7500, dealIns: 5, called: 10, riichi: 20 }
    const by = Object.fromEntries(playStyle(c).axes.map((a) => [a.id, a.value]))
    expect(by).toEqual({ speed: 100, value: 100, call: 0, riichi: 50, defense: 100 })
  })

  it('局がなければ値は出さない', () => {
    const s = playStyle({ rounds: 0, wins: 0, winPoints: 0, dealIns: 0, called: 0, riichi: 0 })
    expect(s.axes.every((a) => a.value === null)).toBe(true)
    expect(s.nearest).toBeNull()
  })

  it('一番近い AI のタイプを選ぶ', () => {
    expect(nearestType({ callRate: 0.42, riichiRate: 0.21, winRate: 0.22, dealInRate: 0.15 })).toBe('speed')
    expect(nearestType({ callRate: 0.25, riichiRate: 0.25, winRate: 0.23, dealInRate: 0.15 })).toBe('defenseValue')
  })
})
