/**
 * 評価 Worker の呼び出し口。Worker が使えない環境ではメインスレッドで評価する。
 */
import { evaluateDecision } from '../engine/evaluator/evaluate'
import type { Evaluation, EvaluationMode } from '../engine/evaluator/types'
import type { Action } from '../engine/game/types'
import type { PlayerView } from '../engine/game/view'
import type { EvaluateRequest } from '../workers/evaluator.worker'

/** Worker がこの時間なにも返さなければ、止まったとみなす（遅い端末の高精度でも1回は十分に終わる長さ） */
const STALL_MS = 30_000
/** 1つの評価を Worker に頼む回数の上限 */
const MAX_TRIES = 2

type Reply = { id: number; evaluation?: Evaluation; error?: string }
type Pending = { req: EvaluateRequest; tries: number; resolve: (e: Evaluation) => void; reject: (err: Error) => void }
type Evaluate = (req: EvaluateRequest) => Evaluation

/**
 * 評価の受付。Worker が読み込めない・落ちた・返事をしないときは、Worker を作り直して頼み直す。
 * 2回続けてだめなら、読み込めない・落ちたときはこのスレッドで計算し、返事がないときはエラーにする
 * （計算が終わらないものをこのスレッドで動かすと、画面ごと固まるため）
 * @param createWorker Worker を作る。使えない環境では null
 */
export function createEvaluatorQueue(createWorker: () => Worker | null, evaluate: Evaluate, stallMs = STALL_MS) {
  let worker: Worker | null = null
  let seq = 0
  let watchdog: ReturnType<typeof setTimeout> | undefined
  const pending = new Map<number, Pending>()

  /** 見張りを始め直す（返事が来るたび・頼むたび）。待っている評価がなければ止める */
  const watch = () => {
    clearTimeout(watchdog)
    if (pending.size > 0) watchdog = setTimeout(() => recover('stalled'), stallMs)
  }

  const getWorker = (): Worker | null => {
    if (worker) return worker
    try {
      worker = createWorker()
    } catch {
      worker = null
    }
    if (!worker) return null
    worker.onmessage = (e: MessageEvent<Reply>) => {
      const p = pending.get(e.data.id)
      if (!p) return
      pending.delete(e.data.id)
      watch()
      if (e.data.evaluation) p.resolve(e.data.evaluation)
      else p.reject(new Error(e.data.error ?? '評価に失敗しました'))
    }
    worker.onerror = () => recover('broken')
    worker.onmessageerror = () => recover('broken')
    return worker
  }

  const runHere = (p: Pending) => {
    try {
      p.resolve(evaluate(p.req))
    } catch (err) {
      p.reject(err instanceof Error ? err : new Error(String(err)))
    }
  }

  const send = (p: Pending) => {
    const w = getWorker()
    if (!w) return runHere(p)
    p.tries++
    pending.set(p.req.id, p)
    w.postMessage(p.req)
    watch()
  }

  /** 今の Worker を捨て、待っていた評価を頼み直す */
  const recover = (why: 'broken' | 'stalled') => {
    worker?.terminate()
    worker = null
    const waiting = [...pending.values()]
    pending.clear()
    clearTimeout(watchdog)
    for (const p of waiting) {
      if (p.tries < MAX_TRIES) send(p)
      else if (why === 'broken') runHere(p)
      else p.reject(new Error('計算が終わりませんでした'))
    }
  }

  return (req: Omit<EvaluateRequest, 'id'>): Promise<Evaluation> =>
    new Promise((resolve, reject) => send({ req: { ...req, id: ++seq }, tries: 0, resolve, reject }))
}

const request = createEvaluatorQueue(
  () =>
    typeof Worker === 'undefined'
      ? null
      : new Worker(new URL('../workers/evaluator.worker.ts', import.meta.url), { type: 'module' }),
  ({ view, action, mode, simulations, seed }) => evaluateDecision(view, action, { mode, simulations, seed }),
)

/** 端末に合わせた評価モード（iPhone などは軽量評価） */
export function defaultEvaluationMode(): EvaluationMode {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : ''
  return /iPhone|iPad|iPod|Android/i.test(ua) ? 'light' : 'full'
}

export function requestEvaluation(
  view: PlayerView,
  action: Action,
  mode: EvaluationMode,
  extra: { simulations?: number; seed?: number } = {},
): Promise<Evaluation> {
  return request({ view, action, mode, ...extra })
}
