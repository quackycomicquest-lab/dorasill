/**
 * 段位。終局した対局ごとに「段位ポイント」が入り、その合計で決まる（打つほど上がり、下がらない）。
 *
 * 段位そのものは保存しない。対局の記録にある集計（判断の数と平均点）から毎回計算するので、
 * この機能ができる前に打った対局も数えられ、記録と段位が食い違うこともない。
 *
 * ポイントは「判断の数 × 平均点で決まる倍率」。平均が5点上がるごとに2倍になる。
 * 何も考えずにツモ切りしても平均は84点ほど、かなり強い打ち手で93〜98点（2026-12-30 に AI の対局で実測）と、
 * 平均点の差は小さい。点をそのまま足すと、段位が打った量だけで決まってしまうため、差を大きく広げている。
 *
 * 必要なポイントの目安（東南戦1回＝約140判断）
 * - 9級は、早く終わった東風戦でも、1回打ち切ればほぼ上がる。初段は、平均95点の人で約14回（1日2回で1週間）、85点の人で約57回
 * - 十段は、平均95点の人でも約2,100回。ほとんど出ない
 */
const RANKS: readonly (readonly [name: string, points: number])[] = [
  ['10級', 0],
  ['9級', 20],
  ['8級', 150],
  ['7級', 400],
  ['6級', 900],
  ['5級', 1_800],
  ['4級', 3_200],
  ['3級', 5_500],
  ['2級', 9_000],
  ['1級', 13_500],
  ['初段', 20_000],
  ['二段', 35_000],
  ['三段', 60_000],
  ['四段', 100_000],
  ['五段', 160_000],
  ['六段', 260_000],
  ['七段', 450_000],
  ['八段', 800_000],
  ['九段', 1_500_000],
  ['十段', 3_000_000],
]

/** 平均がこの点のとき、1判断で BASE_POINTS 入る */
const BASE_AVERAGE = 95
const BASE_POINTS = 10
/** 平均がこれだけ上がるごとに2倍 */
const DOUBLE_EVERY = 5
/** 平均が低くても、1判断で最低これだけは入る（始めたばかりの人も少しずつ上がれるように） */
const MIN_POINTS = 1

/** 1対局で入る段位ポイント */
export function gamePoints({ evaluated, averageScore }: { evaluated: number; averageScore: number | null }): number {
  if (evaluated === 0 || averageScore === null) return 0
  return Math.round(evaluated * Math.max(MIN_POINTS, BASE_POINTS * 2 ** ((averageScore - BASE_AVERAGE) / DOUBLE_EVERY)))
}

export interface Rank {
  /** 0（10級）から始まる順番。大きいほど上 */
  index: number
  name: string
  /** これまでの段位ポイントの合計 */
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

/** これまでの対局の積み重ね */
export interface Career {
  /** 段位ポイントの合計 */
  points: number
  /** 段位ポイントが入った対局の数 */
  games: number
  /** そのうち何対局目で今の段位に上がったか（10級のままなら 0） */
  reachedIn: number
}

/**
 * 対局の記録から数える。終局していない対局は数えない
 * （途中の平均点で数えると、その後に平均が下がったとき、上がった段位が元に戻ってしまう）
 */
export function careerOf(
  games: readonly { finishedAt: string | null; summary: { evaluated: number; averageScore: number | null } }[],
): Career {
  const career: Career = { points: 0, games: 0, reachedIn: 0 }
  // 記録の並び順によらず、打ち終えた順に足す
  const finished = games.filter((g) => g.finishedAt !== null).sort((a, b) => (a.finishedAt! < b.finishedAt! ? -1 : 1))
  for (const g of finished) {
    const gained = gamePoints(g.summary)
    if (gained === 0) continue
    const before = rankOfPoints(career.points).index
    career.points += gained
    career.games++
    if (rankOfPoints(career.points).index > before) career.reachedIn = career.games
  }
  return career
}

/** before から after で上がったか。上がっていれば呼び方（級の間は「昇級」、段に入れば「昇段」） */
export function promotion(before: Rank, after: Rank): '昇級' | '昇段' | null {
  if (after.index <= before.index) return null
  return after.name.endsWith('段') ? '昇段' : '昇級'
}
