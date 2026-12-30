/**
 * 高速版シャンテン数（色ごとのメモ化）と参照実装（全探索）の突き合わせ。
 * ランダム手牌を大量に使い、副露ありも含めて完全一致を確認する。
 */
import { describe, expect, it } from 'vitest'
import { regularAdvancingKinds, regularShantenUnadjusted } from './shanten'
import { referenceRegularShanten } from './shanten.reference'
import { countsToNotation } from './tile'

/** 再現可能な乱数（mulberry32） */
function rng(seed: number) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function randomHand(rand: () => number, size: number, kinds: number[]): number[] {
  const c = new Array<number>(34).fill(0)
  let n = 0
  while (n < size) {
    const k = kinds[Math.floor(rand() * kinds.length)]
    if (c[k] < 4) {
      c[k]++
      n++
    }
  }
  return c
}

describe('高速版と参照実装の一致', () => {
  // 全探索の参照実装は遅いので、CI の遅いマシンでも終わるよう上限を長めにする
  it('ランダム手牌 30,000件（全色・一色・字牌多め、副露0〜3）', { timeout: 120000 }, () => {
    const rand = rng(20261105)
    const all = Array.from({ length: 34 }, (_, i) => i)
    const pools = [
      all,
      Array.from({ length: 9 }, (_, i) => i), // 萬子のみ（清一色形）
      [...Array.from({ length: 9 }, (_, i) => 9 + i), 27, 28, 29, 30, 31, 32, 33], // 筒子＋字牌
    ]
    const mismatches: string[] = []
    for (let i = 0; i < 30000; i++) {
      const melds = Math.floor(rand() * 4)
      const size = (4 - melds) * 3 + 1 + Math.floor(rand() * 2)
      const counts = randomHand(rand, size, pools[i % pools.length])
      const fast = regularShantenUnadjusted(counts, melds)
      const ref = referenceRegularShanten(counts, melds)
      if (fast !== ref) mismatches.push(`${countsToNotation(counts)} 副露${melds}: 高速${fast} 参照${ref}`)
    }
    expect(mismatches.slice(0, 10)).toEqual([])
  })
})

describe('regularAdvancingKinds', () => {
  it('牌を1種類ずつ足して数え直すのと、同じ有効牌を返す', () => {
    const rand = rng(5)
    for (let i = 0; i < 1500; i++) {
      const melds = Math.floor(rand() * 5)
      const c = new Array<number>(34).fill(0)
      // 半分は萬子と筒子の一部だけから取り、面子・搭子の多い手も混ぜる
      const kinds = rand() < 0.5 ? 34 : 14
      for (let left = 13 - melds * 3; left > 0; ) {
        const k = Math.floor(rand() * kinds)
        if (c[k] >= 4) continue
        c[k]++
        left--
      }
      const s = regularShantenUnadjusted(c, melds)
      for (const limit of [s, s + 1]) {
        const slow: number[] = []
        for (let k = 0; k < 34; k++) {
          if (c[k] >= 4) continue
          c[k]++
          if (regularShantenUnadjusted(c, melds) < limit) slow.push(k)
          c[k]--
        }
        expect(regularAdvancingKinds(c, melds, limit, () => true)).toEqual(slow)
      }
    }
  })
})
