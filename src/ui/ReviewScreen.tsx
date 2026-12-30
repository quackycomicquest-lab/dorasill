/**
 * 復習問題（仕様 §7-3）
 *
 * 実際の対局で 70 点未満だった判断を、その局面のまま、対局画面と同じ卓・手牌・ボタンで出題する。
 * 答えをその場で評価し直し（仕様 §3-4 の再評価）、前回の自分の選択と比べる。
 * 結果から次の出題日を決めて保存する。
 */
import { useEffect, useMemo, useState } from 'react'
import { pickPractice, pickSession, schedule, type ReviewItem } from '../engine/coach/review'
import type { Evaluation } from '../engine/evaluator/types'
import type { Action, Seat } from '../engine/game/types'
import { saveReviews } from '../storage/db'
import type { ReviewRequest } from './AnalysisSection'
import { Board } from './Board'
import { Controls } from './Controls'
import { EvaluationDetail } from './EvaluationPanel'
import { MyHand } from './MyHand'
import { Tile } from './Tile'
import { loadCoachData, reviewKey, type CoachData, type CoachDecision } from './coachData'
import { defaultEvaluationMode, requestEvaluation } from './evaluatorClient'
import { actionLabel, roundLabel, scoreGrade, SEAT_NAMES, tileLabel } from './labels'
import type { PlayerInfo } from './useGame'

const SESSION_SIZE = 10

interface Answer {
  action: Action
  label: string
  evaluation: Evaluation | null
  error: string | null
}

export function ReviewScreen({ request, onExit }: { request: ReviewRequest; onExit: () => void }) {
  const [data, setData] = useState<CoachData | null>(null)
  const [queue, setQueue] = useState<ReviewItem[] | null>(null)
  const [index, setIndex] = useState(0)
  const [answer, setAnswer] = useState<Answer | null>(null)
  const [results, setResults] = useState<number[]>([])

  useEffect(() => {
    loadCoachData().then((d) => {
      setData(d)
      setQueue(
        request.mode === 'due'
          ? pickSession(d.reviews, d.loadedAt, SESSION_SIZE)
          : pickPractice(d.reviews, request.category, SESSION_SIZE),
      )
    })
  }, [request])

  const byKey = useMemo(() => {
    const m = new Map<string, CoachDecision>()
    for (const d of data?.decisions ?? []) m.set(reviewKey(d.gameId, d.record.decisionId), d)
    return m
  }, [data])

  const title = request.mode === 'due' ? '今日の復習' : `重点練習：${request.category}`
  if (!queue || !data) {
    return (
      <div className="page">
        <p className="muted">問題を準備しています…</p>
      </div>
    )
  }
  const item = queue[index]
  const decision = item ? byKey.get(reviewKey(item.gameId, item.decisionId)) : undefined

  if (!item || !decision) {
    const avg = results.length ? results.reduce((a, b) => a + b, 0) / results.length : null
    return (
      <div className="page">
        <header className="page__header">
          <h1>{title}</h1>
        </header>
        <section className="review-card">
          <div className="review-card__text">
            <h2>{queue.length === 0 ? '出題できる問題がありません' : 'おつかれさまでした'}</h2>
            {avg !== null && (
              <p>
                {results.length}問 ／ 平均 <b>{avg.toFixed(1)}点</b> ／ 正解（90点以上）{results.filter((s) => s >= 90).length}問
              </p>
            )}
            <p className="muted">間違えた問題は10分後、正解した問題は間隔を空けてまた出題されます。</p>
          </div>
          <button type="button" className="btn btn--riichi" onClick={onExit}>
            分析に戻る
          </button>
        </section>
      </div>
    )
  }

  const players: PlayerInfo[] = SEAT_NAMES.map((name, seat) => ({ seat: seat as Seat, name, profile: null }))

  const view = decision.record.snapshot
  const r = view.round
  const target = view.responseTo
  const done = answer !== null && (answer.evaluation !== null || answer.error !== null)

  const submit = (action: Action) => {
    if (answer) return
    const a: Answer = { action, label: actionLabel(view, action), evaluation: null, error: null }
    setAnswer(a)
    requestEvaluation(view, action, defaultEvaluationMode()).then(
      (evaluation) => {
        setAnswer({ ...a, evaluation })
        const score = evaluation.score ?? 0
        setResults((r) => [...r, score])
        const updated = schedule(item, score, new Date())
        saveReviews([updated]).catch(() => {})
      },
      (err: Error) => setAnswer({ ...a, error: err.message }),
    )
  }

  const next = () => {
    setAnswer(null)
    setIndex((i) => i + 1)
  }

  return (
    <div className="game game--review">
      <header className="topbar">
        <span className="topbar__brand">{title}</span>
        <span className="topbar__round">{roundLabel(r.wind, r.dealer, r.honba)}</span>
        <span className="topbar__info">
          供託{r.kyoutaku}・残{view.wallRemaining}
          <span className="topbar__dora" aria-label="ドラ表示牌">
            {view.doraIndicators.map((k, i) => (
              <Tile key={i} tile={{ id: -1 - i, kind: k, red: false }} size="mini" />
            ))}
          </span>
        </span>
        <button type="button" className="btn btn--ghost" onClick={onExit}>
          やめる
        </button>
      </header>

      <main className="table-area">
        <Board view={view} players={players} activeSeat={target ? target.seat : view.seat} />
        {!answer ? (
          <Controls key={index} view={view} players={players} activeSeat={target ? target.seat : view.seat} onAct={submit} />
        ) : (
          <div className="controls">
            <div className="action-bar">
              <span className="action-bar__status" />
              <div className="action-bar__buttons">
                {done && (
                  <button type="button" className="btn btn--riichi" autoFocus onClick={next}>
                    {index + 1 < queue.length ? '次の問題' : '結果を見る'}
                  </button>
                )}
              </div>
            </div>
            <MyHand
              hand={view.hand}
              drawnId={view.drawn?.id ?? null}
              melds={view.players[view.seat].melds}
              action={answer.action}
              evaluation={answer.evaluation}
            />
          </div>
        )}
      </main>

      <aside className="side" key={index}>
        <section className="eval" aria-label="復習問題">
          <div className="eval__handle">
            <span className="eval__title">
              復習 {index + 1} / {queue.length}
            </span>
            <span className="eval__summary">{answer ? answer.label : item.category}</span>
          </div>
          <div className="eval__body">
            {!answer && (
              <>
                <p className="problem__question">
                  {target
                    ? `${SEAT_NAMES[target.seat]}の「${tileLabel(target.tile)}」をどうしますか？`
                    : 'あなたならどうしますか？'}
                </p>
                <p className="muted small">以前の対局で70点未満だった場面です。対局と同じ操作で答えると、点数と候補の比較が出ます。</p>
              </>
            )}
            {answer && !done && <p className="eval__pending">「{answer.label}」を評価しています…</p>}
            {answer?.error && <p className="eval__error">評価できませんでした：{answer.error}</p>}
            {answer?.evaluation && (
              <>
                <Comparison
                  before={{ label: decision.record.label, score: decision.score }}
                  after={{ label: answer.label, score: answer.evaluation.score ?? 0 }}
                />
                <EvaluationDetail ev={answer.evaluation} label={answer.label} view={view} action={answer.action} />
              </>
            )}
          </div>
        </section>
      </aside>
    </div>
  )
}

function Comparison({ before, after }: { before: { label: string; score: number }; after: { label: string; score: number } }) {
  const b = scoreGrade(before.score)
  const a = scoreGrade(after.score)
  return (
    <div className="comparison">
      <div>
        <span className="muted">元の対局</span>
        <b>{before.label}</b>
        <span className={`tone--${b.tone}`}>
          {before.score}点 {b.label}
        </span>
      </div>
      <span aria-hidden>→</span>
      <div>
        <span className="muted">今回</span>
        <b>{after.label}</b>
        <span className={`tone--${a.tone}`}>
          {after.score}点 {a.label}
        </span>
      </div>
    </div>
  )
}
