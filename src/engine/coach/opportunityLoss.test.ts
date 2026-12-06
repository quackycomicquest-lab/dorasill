import { describe, expect, it } from 'vitest'
import { opportunityLoss } from './opportunityLoss'

describe('機会損失の累計', () => {
  it('最善との差だけを、この局と対局全体で足す', () => {
    expect(
      opportunityLoss([
        { roundIndex: 0, loss: 120 },
        { roundIndex: 0, loss: 0 },
        { roundIndex: 1, loss: 300 },
        { roundIndex: 1, loss: 45 },
      ]),
    ).toEqual({ round: 345, game: 465 })
  })

  it('評価できなかった判断は 0 として数える', () => {
    expect(
      opportunityLoss([
        { roundIndex: 2, loss: null },
        { roundIndex: 2, loss: 80 },
      ]),
    ).toEqual({ round: 80, game: 80 })
  })

  it('判断がなければ 0', () => {
    expect(opportunityLoss([])).toEqual({ round: 0, game: 0 })
  })
})
