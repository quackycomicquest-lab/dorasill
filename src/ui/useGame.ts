/**
 * 対局の進行管理（UI 用フック）
 *
 * - 席0が自分、席1〜3が AI。AI の手番・応答は少し間を置いて自動で進める。
 * - 自分が判断（打牌・鳴き・スキップ・和了・カン）したら、直前の局面スナップショットを評価 Worker に送り、
 *   対局はそのまま進める（評価を待たない。仕様 §5-3）。
 * - 評価結果は局面ID（decisionId）と結び付けて保持する。
 * - 対局（seed＋全行動）と打牌評価は IndexedDB に自動保存し、途中からでも再開できる。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createAiBot } from '../engine/ai/player'
import { DEFAULT_OPPONENT_IDS, makeOpponents, randomOpponents, type AiProfile, type PersonalityId } from '../engine/ai/profile'
import { haipaiOf, type HaipaiScore } from '../engine/coach/haipai'
import { pointsOfGames } from '../engine/coach/rank'
import type { Evaluation } from '../engine/evaluator/types'
import { MahjongGame } from '../engine/game/game'
import type { Action, Seat } from '../engine/game/types'
import { autoDiscardAction, getPlayerView, type PlayerView } from '../engine/game/view'
import { createRng } from '../engine/game/wall'
import { SEAT_NAMES } from './labels'
import {
  listGames,
  saveEvaluation,
  saveGame,
  saveQuizResult,
  type GameRecord,
  type QuizRecord,
  type StoredEvaluation,
  type StoredSettings,
} from '../storage/db'
import { actionLabel, roundLabel } from './labels'
import { defaultEvaluationMode, requestEvaluation } from './evaluatorClient'
import { playActionSound, unlockAudio } from './sound'

export const HUMAN: Seat = 0

export type GameSettings = StoredSettings

export interface PlayerInfo {
  seat: Seat
  name: string
  profile: AiProfile | null
}

export interface EvalEntry {
  decisionId: number
  roundIndex: number
  roundLabel: string
  /** 打牌の表示名（例: 東、5萬（立直）） */
  label: string
  evaluation: Evaluation | null
  error: string | null
  /** 判断した場面と、選んだ行動（シェア用の画像に使う） */
  view: PlayerView
  action: Action
  /** この判断が局の最初の自分の番なら、その配牌の方針（押し引きの4分類。評価が届いてから計算する。保存はしない） */
  haipai?: HaipaiScore | null
}

/**
 * AI の打牌・応答までの間（ミリ秒）。設定「相手の打牌の速さ」で選ぶ。
 * 2026-12 に1段ずつ遅くした（以前の「遅め」を「普通」に。以前の「速い」120ms はなくした）
 */
export const AI_DELAYS = {
  fast: { turn: 550, response: 250 },
  normal: { turn: 1200, response: 550 },
  slow: { turn: 2000, response: 900 },
} as const

export const AI_SPEED_LABELS: [GameSettings['aiSpeed'], string][] = [
  ['fast', '速い'],
  ['normal', '普通'],
  ['slow', '遅め'],
]

const SAVE_DEBOUNCE_MS = 400
/** 立直後の自動ツモ切りまでの最短の間（ツモった牌が見えるように） */
const AUTO_DISCARD_MIN_MS = 450

function makePlayers(strength: GameSettings['strength'], opponents: PersonalityId[]): PlayerInfo[] {
  const profiles = makeOpponents(opponents, strength)
  return [
    { seat: 0, name: SEAT_NAMES[0], profile: null },
    ...profiles.map((p, i) => ({ seat: (i + 1) as Seat, name: SEAT_NAMES[i + 1], profile: p })),
  ]
}

function newId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

interface Session {
  id: string
  startedAt: string
  /** この対局の設定（強さ・形式は対局中に変わらない） */
  settings: GameSettings
  /** 席1〜3の AI の性格（対局ごとにランダム） */
  opponents: PersonalityId[]
}

/**
 * @param prefs 現在の設定。評価の精度と AI の速さは対局中でもこの値に従う
 */
export function useGame(prefs: GameSettings) {
  const [game, setGame] = useState<MahjongGame | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const botsRef = useRef<Record<number, (v: PlayerView) => Action>>({})
  const [version, setVersion] = useState(0)
  const [evals, setEvals] = useState<EvalEntry[]>([])
  const [saveError, setSaveError] = useState<string | null>(null)
  /** AI の行動中のエラー。時間待ちの後のエラーは ErrorBoundary に届かないので、描画のときに投げ直す */
  const [fatal, setFatal] = useState<Error | null>(null)
  if (fatal) throw fatal
  /** この対局の点数計算テストの結果 */
  const [quizLog, setQuizLog] = useState<QuizRecord[]>([])
  /** この対局より前の、段位ポイントの合計（段位の計算に使う。どの対局のものかを添える）。記録を読めなければ null のまま */
  const [earlier, setEarlier] = useState<{ gameId: string; points: number } | null>(null)
  const loadEarlier = useCallback((gameId: string) => {
    listGames().then(
      (games) => setEarlier({ gameId, points: pointsOfGames(games.filter((g) => g.id !== gameId)) }),
      () => setEarlier(null),
    )
  }, [])
  /** 対局を保存した回数。タイトルの段位は、終局と最後の評価が保存されてから数え直す */
  const [saves, setSaves] = useState(0)
  const bump = useCallback(() => setVersion((v) => v + 1), [])
  // 音の設定は対局中でも切り替えられる（AI の行動のタイマーを作り直さないよう ref で読む）
  const soundRef = useRef(prefs.sound ?? 'all')
  useEffect(() => {
    soundRef.current = prefs.sound ?? 'all'
  }, [prefs.sound])

  const strength = session?.settings.strength ?? prefs.strength
  const opponents = session?.opponents ?? DEFAULT_OPPONENT_IDS
  const players = useMemo(() => makePlayers(strength, opponents), [strength, opponents])

  const setupBots = (seed: number, list: PlayerInfo[]) => {
    const rand = createRng(seed ^ 0x5bd1e995)
    botsRef.current = {}
    for (const p of list) if (p.profile) botsRef.current[p.seat] = createAiBot(p.profile, rand)
  }

  const start = useCallback(() => {
    const seed = (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0
    const settings = { ...prefs }
    const opponents = randomOpponents()
    unlockAudio()
    setupBots(seed, makePlayers(settings.strength, opponents))
    const id = newId()
    setSession({ id, startedAt: new Date().toISOString(), settings, opponents })
    loadEarlier(id)
    setGame(new MahjongGame({ seed, config: { length: settings.length } }))
    setEvals([])
    setQuizLog([])
    bump()
  }, [prefs, bump, loadEarlier])

  /** 保存した対局を、seed と行動列から再現して続きから打つ */
  const resume = useCallback(
    (record: GameRecord, stored: StoredEvaluation[]) => {
      unlockAudio()
      const g = MahjongGame.replay({ seed: record.seed, config: { length: record.settings.length } }, record.actions)
      const opponents = record.opponents ?? DEFAULT_OPPONENT_IDS
      setupBots(record.seed + record.actions.length, makePlayers(record.settings.strength, opponents))
      setSession({ id: record.id, startedAt: record.startedAt, settings: record.settings, opponents })
      loadEarlier(record.id)
      setGame(g)
      setQuizLog([])
      setEvals(
        stored.map((s) => ({
          decisionId: s.decisionId,
          roundIndex: s.roundIndex,
          roundLabel: s.roundLabel,
          label: s.label,
          evaluation: s.evaluation,
          error: null,
          view: s.snapshot,
          action: s.action,
          haipai: haipaiOf(s.snapshot, s.evaluation),
        })),
      )
      bump()
    },
    [bump, loadEarlier],
  )

  // AI の行動を自動で進める
  useEffect(() => {
    const g = game
    if (!g) return
    const ph = g.phase
    if (ph.type !== 'turn' && ph.type !== 'response') return
    const aiSeats = g.pendingSeats().filter((s) => s !== HUMAN)
    if (aiSeats.length === 0) return
    const timer = setTimeout(
      () => {
        try {
          for (const s of aiSeats) {
            if (!g.pendingSeats().includes(s)) continue
            const a = botsRef.current[s](getPlayerView(g, s))
            g.apply(a)
            playActionSound(a, soundRef.current)
          }
          bump()
        } catch (err) {
          setFatal(err instanceof Error ? err : new Error(String(err)))
        }
      },
      ph.type === 'turn' ? (AI_DELAYS[prefs.aiSpeed] ?? AI_DELAYS.normal).turn : (AI_DELAYS[prefs.aiSpeed] ?? AI_DELAYS.normal).response,
    )
    return () => clearTimeout(timer)
  }, [game, version, bump, prefs.aiSpeed])

  // 立直後は、ツモ切りしか選べないときは自動で切る（ツモ和了・カンを選べるときは自分で選ぶ）。
  // 選択肢のない打牌なので評価もしない
  useEffect(() => {
    const g = game
    if (!g) return
    const ph = g.phase
    if (ph.type !== 'turn' || ph.seat !== HUMAN) return
    const v = getPlayerView(g, HUMAN)
    const only = autoDiscardAction(v)
    if (!only) return
    const timer = setTimeout(() => {
      if (g.phase.type !== 'turn' || !g.pendingSeats().includes(HUMAN)) return
      g.apply(only)
      playActionSound(only, soundRef.current)
      bump()
    }, Math.max(AUTO_DISCARD_MIN_MS, (AI_DELAYS[prefs.aiSpeed] ?? AI_DELAYS.normal).turn))
    return () => clearTimeout(timer)
  }, [game, version, bump, prefs.aiSpeed])

  // 対局を自動保存（行動のたびに、少しまとめて書き込む）
  useEffect(() => {
    if (!game || !session) return
    const timer = setTimeout(() => {
      const record = buildGameRecord(game, session, players, evals)
      saveGame(record).then(
        () => {
          setSaveError(null)
          setSaves((n) => n + 1)
        },
        (err: Error) => setSaveError(`対局を保存できませんでした（${err.message}）`),
      )
    }, SAVE_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [game, session, players, evals, version])

  const act = useCallback(
    (action: Action) => {
      const g = game
      if (!g || !session) return
      if (action.type !== 'nextRound' && action.seat === HUMAN) {
        // 判断確定時点のスナップショット（仕様 §3-1）。打牌だけでなく鳴き・スキップ・和了・カンも評価する
        const view = getPlayerView(g, HUMAN)
        const entry: EvalEntry = {
          decisionId: view.decisionId,
          roundIndex: view.roundIndex,
          roundLabel: roundLabel(view.round.wind, view.round.dealer, view.round.honba),
          label: actionLabel(view, action),
          evaluation: null,
          error: null,
          view,
          action,
        }
        setEvals((prev) => [...prev, entry])
        const mode = prefs.evalMode === 'auto' ? defaultEvaluationMode() : prefs.evalMode
        requestEvaluation(view, action, mode).then(
          (evaluation) => {
            const haipai = haipaiOf(view, evaluation)
            setEvals((prev) => prev.map((e) => (e.decisionId === entry.decisionId ? { ...e, evaluation, haipai } : e)))
            // 局面・打牌・評価を保存（仕様 §3-4）
            saveEvaluation({
              gameId: session.id,
              decisionId: entry.decisionId,
              roundIndex: entry.roundIndex,
              roundLabel: entry.roundLabel,
              label: entry.label,
              snapshot: view,
              action,
              evaluation,
              createdAt: new Date().toISOString(),
            }).catch((err: Error) => setSaveError(`評価を保存できませんでした（${err.message}）`))
          },
          (err: Error) =>
            setEvals((prev) => prev.map((e) => (e.decisionId === entry.decisionId ? { ...e, error: err.message } : e))),
        )
      }
      unlockAudio()
      g.apply(action)
      playActionSound(action, soundRef.current)
      bump()
    },
    [game, session, prefs.evalMode, bump],
  )

  /** 点数計算テストの結果を記録する */
  const recordQuiz = useCallback(
    (q: Omit<QuizRecord, 'id' | 'gameId' | 'at'>) => {
      if (!session) return
      const rec: QuizRecord = {
        ...q,
        id: `${session.id}:${q.roundIndex}:${q.seat}`,
        gameId: session.id,
        at: new Date().toISOString(),
      }
      setQuizLog((l) => [...l.filter((x) => x.id !== rec.id), rec])
      saveQuizResult(rec).catch((err: Error) => setSaveError(`点数計算テストを保存できませんでした（${err.message}）`))
    },
    [session],
  )

  const view = game ? getPlayerView(game, HUMAN) : null
  const quizEnabled = prefs.scoreQuiz !== false
  const earlierPoints = earlier && earlier.gameId === session?.id ? earlier.points : null
  const length = session?.settings.length ?? prefs.length
  return { game, version, view, players, evals, saveError, start, resume, act, quizLog, recordQuiz, quizEnabled, earlierPoints, length, saves }
}

/** 保存用の対局レコードを作る */
export function buildGameRecord(
  game: MahjongGame,
  session: Session,
  players: PlayerInfo[],
  evals: EvalEntry[],
): GameRecord {
  const ph = game.phase
  const scored = evals.filter((e) => e.evaluation?.score != null)
  const r = game.round
  const now = new Date().toISOString()
  return {
    id: session.id,
    startedAt: session.startedAt,
    updatedAt: now,
    finishedAt: ph.type === 'gameEnd' ? now : null,
    settings: session.settings,
    seed: game.state.seed,
    actions: game.state.actions,
    playerNames: players.map((p) => p.name),
    opponents: session.opponents,
    roundLabel: roundLabel(r.wind, r.dealer, r.honba),
    result: ph.type === 'gameEnd' ? ph.result : null,
    summary: {
      evaluated: scored.length,
      averageScore: scored.length ? scored.reduce((n, e) => n + e.evaluation!.score!, 0) / scored.length : null,
      totalLoss: scored.reduce((n, e) => n + (e.evaluation!.loss ?? 0), 0),
    },
  }
}
