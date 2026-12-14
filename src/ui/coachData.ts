/**
 * 弱点分析・復習のためのデータ読み込み
 *
 * 保存済みの対局と判断の評価を読み、判断を分類する。
 * 70点未満で、まだ復習問題になっていない判断は、ここで復習問題として登録する。
 */
import { type ScoredDecision } from '../engine/coach/abilities'
import { countPlayStyle, EMPTY_COUNTS, type PlayStyleCounts } from '../engine/coach/playStyle'
import { MahjongGame } from '../engine/game/game'
import { classifyDecision } from '../engine/coach/classify'
import { enroll, REVIEW_THRESHOLD, type ReviewItem } from '../engine/coach/review'
import {
  listAllEvaluations,
  listGames,
  listQuizzes,
  listReviews,
  saveReviews,
  type GameRecord,
  type QuizRecord,
  type StoredEvaluation,
} from '../storage/db'

export interface CoachDecision extends ScoredDecision {
  record: StoredEvaluation
}

export interface CoachData {
  /** 新しい順 */
  games: GameRecord[]
  decisions: CoachDecision[]
  reviews: ReviewItem[]
  quizzes: QuizRecord[]
  /** 読み込んだ時刻（出題の期限判定に使う） */
  loadedAt: Date
}

export const reviewKey = (gameId: string, decisionId: number) => `${gameId}:${decisionId}`

export async function loadCoachData(now = new Date()): Promise<CoachData> {
  const [games, evals, reviews, quizzes] = await Promise.all([
    listGames(),
    listAllEvaluations(),
    listReviews(),
    listQuizzes(),
  ])
  const lengthOf = new Map(games.map((g) => [g.id, g.settings.length]))
  const decisions: CoachDecision[] = []
  for (const r of evals) {
    const ev = r.evaluation
    if (ev.status === 'unavailable' || ev.score == null) continue
    decisions.push({
      gameId: r.gameId,
      category: classifyDecision(ev, r.snapshot, lengthOf.get(r.gameId) ?? 'hanchan'),
      score: ev.score,
      loss: ev.loss ?? 0,
      record: r,
    })
  }
  const existing = new Set(reviews.map((i) => reviewKey(i.gameId, i.decisionId)))
  const added = decisions
    .filter((d) => d.score < REVIEW_THRESHOLD && !existing.has(reviewKey(d.gameId, d.record.decisionId)))
    .map((d) => enroll(d.gameId, d.record.decisionId, d.category, d.score, now))
  await saveReviews(added)
  return { games, decisions, reviews: [...reviews, ...added], quizzes, loadedAt: now }
}

// 終わった対局の気風の数（対局を再現するのは重いので、一度数えたら覚えておく。終わった対局は変わらない）
const styleCache = new Map<string, PlayStyleCounts>()

/** 対局の記録を再現して、自分（席0）の気風の数を合計する。再現できない記録は飛ばす */
export function styleCountsOf(games: GameRecord[]): PlayStyleCounts {
  const total = { ...EMPTY_COUNTS }
  for (const g of games) {
    let c = g.finishedAt ? styleCache.get(g.id) : undefined
    if (!c) {
      try {
        const log = MahjongGame.replay({ seed: g.seed, config: { length: g.settings.length } }, g.actions).state.log
        c = countPlayStyle(log, 0)
      } catch {
        continue
      }
      if (g.finishedAt) styleCache.set(g.id, c)
    }
    for (const k of Object.keys(total) as (keyof PlayStyleCounts)[]) total[k] += c[k]
  }
  return total
}
