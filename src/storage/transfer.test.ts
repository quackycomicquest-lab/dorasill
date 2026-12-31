import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReviewItem } from '../engine/coach/review'
import {
  clearRecords,
  listAllEvaluations,
  listFlags,
  listGames,
  listQuizzes,
  listReviews,
  saveEvaluation,
  saveFlag,
  saveGame,
  saveQuizResult,
  saveReviews,
  type FlagRecord,
  type GameRecord,
  type QuizRecord,
  type StoredEvaluation,
} from './db'
import { compareGames, exportRecords, importRecords, readRecordsFile } from './transfer'

const game = (id: string, over: Partial<GameRecord> = {}): GameRecord => ({
  id,
  startedAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T01:00:00Z',
  finishedAt: '2026-12-01T01:00:00Z',
  settings: { length: 'tonpuu', strength: 2, evalMode: 'light', aiSpeed: 'fast' },
  seed: 1,
  actions: [],
  playerNames: ['あなた', 'A', 'B', 'C'],
  roundLabel: '東4局 0本場',
  result: null,
  summary: { evaluated: 2, averageScore: 95, totalLoss: 0 },
  ...over,
})
const evaluation = (gameId: string, decisionId: number, label = '打牌') =>
  ({ gameId, decisionId, label, snapshot: {}, action: {}, evaluation: { score: 60 } }) as unknown as StoredEvaluation
const review = (gameId: string, decisionId: number, over: Partial<ReviewItem> = {}) =>
  ({ gameId, decisionId, addedAt: '2026-12-02T00:00:00Z', dueAt: '2026-12-02T00:00:00Z', reps: 0, lastReviewedAt: null, ...over }) as ReviewItem
const quiz = (id: string, correct = true) => ({ id, gameId: 'a', correct }) as QuizRecord
const flag = (gameId: string, decisionId: number, note = ''): FlagRecord => ({ gameId, decisionId, reasons: [], note, createdAt: 'x', updatedAt: 'x' })

const everything = async () => ({
  games: (await listGames()).sort((a, b) => a.id.localeCompare(b.id)),
  evaluations: await listAllEvaluations(),
  reviews: await listReviews(),
  quizzes: await listQuizzes(),
  flags: await listFlags(),
})
/** 今の記録をファイルにして、別の端末のつもりで空にする */
const moveOut = async () => {
  const { file } = await exportRecords()
  await clearRecords()
  return file
}
const load = async (file: Blob) => importRecords(await readRecordsFile(file))

beforeEach(clearRecords)
afterEach(() => vi.unstubAllGlobals())

describe('記録の書き出しと読み込み', () => {
  it('書き出して空の端末に読み込むと、まったく同じ記録になる', async () => {
    await saveGame(game('a'))
    await saveGame(game('b', { finishedAt: null }))
    // 一度に読み出す件数（200）をまたいでも、抜けや重なりがない
    for (let i = 0; i < 450; i++) await saveEvaluation(evaluation(i < 230 ? 'a' : 'b', i, `打牌${i} 赤5萬`))
    await saveReviews([review('a', 3)])
    await saveQuizResult(quiz('a:0:0'))
    await saveFlag(flag('a', 3, 'メモ\n2行目'))
    const before = await everything()

    const { file, counts } = await exportRecords(new Date(2026, 11, 31, 9))
    expect(file.name).toBe('dorasill-2026-12-31.json.gz')
    expect(counts).toEqual({ games: 2, evaluations: 450, reviews: 1, quizzes: 1, flags: 1 })
    await clearRecords()
    await load(file)
    expect(await everything()).toEqual(before)
    // 2回読み込んでも増えない
    await load(file)
    expect(await everything()).toEqual(before)
  })

  it('圧縮できない端末で書き出したファイルも読める', async () => {
    await saveGame(game('a'))
    vi.stubGlobal('CompressionStream', undefined)
    const { file } = await exportRecords()
    expect(file.name).toMatch(/\.json$/)
    await clearRecords()
    await load(file)
    expect(await listGames()).toEqual([game('a')])
  })

  it('今の記録に足し、もとからある対局は消さない', async () => {
    await saveGame(game('old'))
    const file = await moveOut()
    await saveGame(game('new'))
    const incoming = await readRecordsFile(file)
    expect(compareGames(await listGames(), incoming.games)).toEqual({ added: 1, updated: 0 })
    await importRecords(incoming)
    expect((await everything()).games.map((g) => g.id)).toEqual(['new', 'old'])
  })
})

describe('同じ対局が両方にあるとき', () => {
  it('続きを打ったほうを採り、評価・復習・印も入れ替える（別々に打った評価を混ぜない）', async () => {
    await saveGame(game('a', { finishedAt: null, updatedAt: '2026-12-05T00:00:00Z' }))
    await saveEvaluation(evaluation('a', 1, 'ファイル'))
    await saveReviews([review('a', 1)])
    const file = await moveOut()
    await saveGame(game('a', { finishedAt: null, updatedAt: '2026-12-04T00:00:00Z' }))
    await saveEvaluation(evaluation('a', 1, '端末'))
    await saveEvaluation(evaluation('a', 2, '端末'))
    await saveReviews([review('a', 2)])
    await saveFlag(flag('a', 2))

    const incoming = await readRecordsFile(file)
    expect(compareGames(await listGames(), incoming.games)).toEqual({ added: 0, updated: 1 })
    await importRecords(incoming)
    const now = await everything()
    expect(now.evaluations.map((e) => e.label)).toEqual(['ファイル'])
    expect(now.reviews.map((r) => r.decisionId)).toEqual([1])
    expect(now.flags).toEqual([])
  })

  it('打ち終えた対局は、後から触った打ちかけの記録で上書きしない', async () => {
    await saveGame(game('a', { finishedAt: null, updatedAt: '2026-12-09T00:00:00Z' }))
    await saveEvaluation(evaluation('a', 9, 'ファイル'))
    await saveReviews([review('a', 9)])
    const file = await moveOut()
    await saveGame(game('a'))
    await saveEvaluation(evaluation('a', 1, '端末'))
    await load(file)
    const now = await everything()
    expect(now.games).toEqual([game('a')])
    expect(now.evaluations.map((e) => e.label)).toEqual(['端末'])
    // 評価のない復習を入れると、出題がそこで止まってしまう
    expect(now.reviews).toEqual([])
  })

  it('復習は後から解いたほうを残し、点数テストは今の結果を残す', async () => {
    const setUp = async (reps: number[], days: string[], correct: boolean) => {
      await saveGame(game('a'))
      for (const [i, d] of days.entries()) {
        await saveEvaluation(evaluation('a', i))
        await saveReviews([review('a', i, { reps: reps[i], lastReviewedAt: d })])
      }
      await saveQuizResult(quiz('q', correct))
    }
    await setUp([5, 5], ['2026-12-20', '2026-12-10'], false)
    const file = await moveOut()
    await setUp([1, 1], ['2026-12-15', '2026-12-15'], true)
    await load(file)
    const now = await everything()
    expect(now.reviews.map((r) => r.reps)).toEqual([5, 1])
    expect(now.quizzes.map((q) => q.correct)).toEqual([true])
  })
})

describe('読めないファイル', () => {
  const lines = (...rows: unknown[]) => new Blob([rows.map((r) => JSON.stringify(r)).join('\n')])
  const head = { app: 'dorasill', kind: 'records', format: 1 }
  const none = { games: 0, evaluations: 0, reviews: 0, quizzes: 0, flags: 0 }

  it('ほかのファイル・空のファイルは断る', async () => {
    for (const f of [new Blob([]), new Blob(['こんにちは']), new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])]), lines({ app: 'other' }), new Blob(['null'])]) {
      await expect(readRecordsFile(f)).rejects.toThrow('記録のファイルではありません')
    }
  })

  it('途中で切れたファイル・項目の欠けたファイル・件数の合わないファイルは断り、記録は変わらない', async () => {
    for (let i = 0; i < 30; i++) await saveGame(game(`g${i}`, { seed: i * 7919 }))
    const { file } = await exportRecords()
    const cut = file.slice(0, file.size - 30)
    const broken = [
      cut,
      lines(head),
      lines(head, { end: { ...none, games: 1 } }),
      lines(head, { s: 'games', v: { id: 'x' } }, { end: { ...none, games: 1 } }),
      lines(head, { s: '知らない', v: {} }, { end: none }),
    ]
    for (const f of broken) await expect(load(f)).rejects.toThrow('途中で切れているか、壊れています')
    expect(await listGames()).toHaveLength(30)
  })

  it('新しい版のファイルは、アプリを新しくするよう伝える', async () => {
    await expect(readRecordsFile(lines({ ...head, format: 2 }))).rejects.toThrow('アプリを新しくして')
  })

  it('保存の途中で失敗したら、何も変わらない', async () => {
    await saveGame(game('mine'))
    await saveEvaluation(evaluation('mine', 1))
    const before = await everything()
    const records = { games: [game('theirs')], evaluations: [evaluation('theirs', 1)], reviews: [], quizzes: [{} as QuizRecord], flags: [] }
    await expect(importRecords(records)).rejects.toThrow()
    expect(await everything()).toEqual(before)
  })
})
