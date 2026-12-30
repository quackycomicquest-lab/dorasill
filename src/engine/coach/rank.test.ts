import { describe, expect, it } from 'vitest'
import { pointsOfGames, promotion, rankOfPoints } from './rank'

describe('段位', () => {
  it('0点は10級、ちょうどの点で上がる', () => {
    expect(rankOfPoints(0).name).toBe('10級')
    expect(rankOfPoints(999)).toMatchObject({ name: '10級', next: { name: '9級', remaining: 1 } })
    expect(rankOfPoints(1000)).toMatchObject({ name: '9級', progress: 0 })
    expect(rankOfPoints(74_999).name).toBe('1級')
    expect(rankOfPoints(75_000).name).toBe('初段')
  })
  it('十段より上はない。点数は増え続ける', () => {
    expect(rankOfPoints(3_000_000)).toMatchObject({ name: '十段', points: 3_000_000, next: null, progress: 1 })
  })
  it('点が増えて段位が下がることはなく、進み具合は0〜1に収まる', () => {
    let last = -1
    for (let p = 0; p <= 1_100_000; p += 250) {
      const r = rankOfPoints(p)
      expect(r.index).toBeGreaterThanOrEqual(last)
      expect(r.progress).toBeGreaterThanOrEqual(0)
      expect(r.progress).toBeLessThanOrEqual(1)
      last = r.index
    }
    expect(last).toBe(19)
  })
  it('対局の集計から評価点の合計を出す（評価のない対局は0点）', () => {
    const g = (evaluated: number, averageScore: number | null) => ({ summary: { evaluated, averageScore } })
    expect(pointsOfGames([g(10, 80), g(0, null), g(3, 100)])).toBeCloseTo(1100)
    expect(pointsOfGames([])).toBe(0)
  })
  it('級の間は昇級、段に入れば昇段、同じなら何もなし', () => {
    const at = rankOfPoints
    expect(promotion(at(0), at(3000))).toBe('昇級')
    expect(promotion(at(60_000), at(80_000))).toBe('昇段')
    expect(promotion(at(1000), at(2000))).toBeNull()
  })
})
