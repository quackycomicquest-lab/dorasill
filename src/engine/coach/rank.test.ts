import { describe, expect, it } from 'vitest'
import { careerOf, gamePoints, promotion, rankOfPoints } from './rank'

/** 東南戦1回分（約140判断）を、平均 average 点で n 回打ったときの段位 */
const after = (n: number, average: number) => rankOfPoints(n * gamePoints({ evaluated: 140, averageScore: average })).name

describe('段位', () => {
  it('0ポイントは10級、ちょうどで上がる', () => {
    expect(rankOfPoints(0).name).toBe('10級')
    expect(rankOfPoints(19)).toMatchObject({ name: '10級', next: { name: '9級', remaining: 1 } })
    expect(rankOfPoints(20)).toMatchObject({ name: '9級', progress: 0 })
    expect(rankOfPoints(19_999).name).toBe('1級')
    expect(rankOfPoints(20_000).name).toBe('初段')
  })
  it('十段より上はない。ポイントは増え続ける', () => {
    expect(rankOfPoints(5_000_000)).toMatchObject({ name: '十段', points: 5_000_000, next: null, progress: 1 })
  })
  it('ポイントが増えて段位が下がることはなく、進み具合は0〜1に収まる', () => {
    let last = -1
    for (let p = 0; p <= 3_100_000; p += 100) {
      const r = rankOfPoints(p)
      expect(r.index).toBeGreaterThanOrEqual(last)
      if (r.progress < 0 || r.progress > 1) throw new Error(`${p}: ${r.progress}`)
      last = r.index
    }
    expect(last).toBe(19)
  })
  it('次の段位までに必要なポイントは、上へ行くほど増える', () => {
    const at: number[] = []
    for (let p = 0, name = ''; p <= 3_000_000; p += 10) {
      const r = rankOfPoints(p)
      if (r.name !== name) at.push(p)
      name = r.name
    }
    const steps = at.slice(1).map((p, i) => p - at[i])
    expect(steps).toHaveLength(19)
    expect(steps).toEqual([...steps].sort((a, b) => a - b))
  })
  it('平均が5点上がるごとに2倍。低くても1判断1ポイントは入る', () => {
    const p = (averageScore: number) => gamePoints({ evaluated: 100, averageScore })
    expect([p(85), p(90), p(95), p(100)]).toEqual([250, 500, 1000, 2000])
    expect([p(0), p(70)]).toEqual([100, 100])
    expect(gamePoints({ evaluated: 0, averageScore: null })).toBe(0)
  })
  it('最初の対局で上がり、上手い人は1週間（1日2回）で初段に届く', () => {
    expect(rankOfPoints(gamePoints({ evaluated: 25, averageScore: 40 })).name).toBe('9級') // 早く終わった東風戦
    expect(after(4, 80)).toBe('7級')
    expect(after(15, 95)).toBe('初段')
    expect(after(14, 90)).toBe('2級')
  })
  it('十段は、平均95点で2,000回打っても届かない', () => {
    expect(after(2000, 95)).toBe('九段')
    expect(after(5000, 85)).toBe('九段')
  })
  it('終局した対局だけを数える', () => {
    const g = (finishedAt: string | null, evaluated: number, averageScore: number | null) => ({ finishedAt, summary: { evaluated, averageScore } })
    expect(careerOf([g('2027-01-01', 100, 95), g('2027-01-02', 0, null), g(null, 100, 95)])).toEqual({ points: 1000, games: 1, reachedIn: 1 })
    expect(careerOf([])).toEqual({ points: 0, games: 0, reachedIn: 0 })
  })
  it('何対局目で今の段位に上がったかを、記録の並び順によらず打った順で数える', () => {
    const g = (day: number, evaluated: number) => ({ finishedAt: `2027-01-0${day}`, summary: { evaluated, averageScore: 95 } })
    // 1局目 100pt（9級）→ 2局目 400pt（7級）→ 3局目 500pt（7級のまま）
    const games = [g(3, 10), g(1, 10), g(2, 30)]
    expect(careerOf(games)).toEqual({ points: 500, games: 3, reachedIn: 2 })
    expect(careerOf([...games].reverse())).toEqual(careerOf(games))
    // まだ10級のまま
    expect(careerOf([g(1, 1)])).toEqual({ points: 10, games: 1, reachedIn: 0 })
  })
  it('級の間は昇級、段に入れば昇段、同じなら何もなし', () => {
    const at = rankOfPoints
    expect(promotion(at(0), at(300))).toBe('昇級')
    expect(promotion(at(15_000), at(21_000))).toBe('昇段')
    expect(promotion(at(50), at(100))).toBeNull()
  })
})
