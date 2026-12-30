/**
 * 段位。打牌などの判断に付いた評価点を足していき、合計で決まる（打つほど上がり、下がらない）。
 *
 * 段位そのものは保存しない。対局の記録にある集計（判断の数と平均点）から毎回計算するので、
 * この機能ができる前に打った対局も数えられ、記録と段位が食い違うこともない。
 *
 * 必要な点は、東南戦1回が約140判断・1.1万点ほど、東風戦がその6割ほどになること
 * （2026-12-30 に AI 同士の対局で数えた判断数の中央値は 142 と 80）から決めた。
 * 最初の昇級は1〜2局、初段は東南戦で約7回、十段は約90回が目安。
 */
const RANKS: readonly (readonly [name: string, points: number])[] = [
  ['10級', 0],
  ['9級', 1_000],
  ['8級', 3_000],
  ['7級', 6_000],
  ['6級', 10_000],
  ['5級', 15_000],
  ['4級', 22_000],
  ['3級', 30_000],
  ['2級', 40_000],
  ['1級', 55_000],
  ['初段', 75_000],
  ['二段', 110_000],
  ['三段', 160_000],
  ['四段', 220_000],
  ['五段', 300_000],
  ['六段', 400_000],
  ['七段', 520_000],
  ['八段', 660_000],
  ['九段', 820_000],
  ['十段', 1_000_000],
]

export interface Rank {
  /** 0（10級）から始まる順番。大きいほど上 */
  index: number
  name: string
  /** これまでの評価点の合計 */
  points: number
  /** 次の段位。いちばん上なら null */
  next: { name: string; remaining: number } | null
  /** 今の段位の中でどこまで来たか（0〜1）。いちばん上なら 1 */
  progress: number
}

export function rankOfPoints(total: number): Rank {
  const points = Math.max(0, Math.round(total))
  let index = 0
  while (index + 1 < RANKS.length && points >= RANKS[index + 1][1]) index++
  const [name, from] = RANKS[index]
  const up = RANKS[index + 1]
  return {
    index,
    name,
    points,
    next: up ? { name: up[0], remaining: up[1] - points } : null,
    progress: up ? (points - from) / (up[1] - from) : 1,
  }
}

/** 対局の集計から、評価点の合計を出す */
export function pointsOfGames(games: readonly { summary: { evaluated: number; averageScore: number | null } }[]): number {
  return games.reduce((n, g) => n + g.summary.evaluated * (g.summary.averageScore ?? 0), 0)
}

/** before から after で上がったか。上がっていれば呼び方（級の間は「昇級」、段に入れば「昇段」） */
export function promotion(before: Rank, after: Rank): '昇級' | '昇段' | null {
  if (after.index <= before.index) return null
  return after.name.endsWith('段') ? '昇段' : '昇級'
}
