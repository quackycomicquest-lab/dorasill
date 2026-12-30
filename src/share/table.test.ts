import { describe, expect, it } from 'vitest'
import { project, turn } from './table'

describe('シェア画像の卓', () => {
  it('卓の中央は動かず、奥は小さく、手前は大きく見える', () => {
    expect(project(50, 50, 0)).toEqual([0, 0])
    const width = (y: number) => project(100, y, 0)[0] - project(0, y, 0)[0]
    expect(width(0)).toBeLessThan(width(50))
    expect(width(50)).toBeCloseTo(100)
    expect(width(100)).toBeGreaterThan(width(50))
  })
  it('高いものほど、画面では上に見える', () => {
    expect(project(50, 80, 3)[1]).toBeLessThan(project(50, 80, 0)[1])
  })
  it('自分の手前の点が、下家では右、対面では奥、上家では左に来る', () => {
    expect([0, 1, 2, 3].map((pos) => turn(pos, 50, 90))).toEqual([[50, 90], [90, 50], [50, 10], [10, 50]])
    // 自分から見て右手は、下家では奥側になる
    expect(turn(1, 60, 90)).toEqual([90, 40])
  })
})
