/**
 * AI評価パネル（仕様 §3-2）
 *
 * 点数の下に、候補の一覧（最善に近い順）と、あなたと最善の比較を常に出す。
 * 評価点は色だけでなく言葉と数値でも示す（仕様 §8-1）。
 */
import { useState } from 'react'
import { STANCE_HINTS, STANCE_LABELS, type HaipaiScore } from '../engine/coach/haipai'
import type { CandidateEvaluation, Evaluation } from '../engine/evaluator/types'
import type { Action } from '../engine/game/types'
import type { PlayerView } from '../engine/game/view'
import { kindName, rankOf, suitOf, type TileKind } from '../engine/rules/tile'
import { CHALLENGE_MAX_SCORE, type ShareContent } from '../share/content'
import { ShareDialog } from './ShareDialog'
import { DECISION_NAMES, labelChunks, pct, scoreGrade } from './labels'
import type { EvalEntry } from './useGame'

interface Props {
  evals: EvalEntry[]
  /** iPhone の下部パネルで折りたたまれているか */
  collapsed: boolean
  onToggle: () => void
}

export function EvaluationPanel({ evals, collapsed, onToggle }: Props) {
  const [pick, setPick] = useState<{ id: number; latestAtPick: number } | null>(null)
  const latest = evals[evals.length - 1]
  // 過去の評価を選んでいても、新しい判断をしたら最新の評価に戻る
  const pickedId = pick && pick.latestAtPick === latest?.decisionId ? pick.id : null
  const entry = evals.find((e) => e.decisionId === pickedId) ?? latest
  const ev = entry?.evaluation ?? null

  return (
    <section className={`eval ${collapsed ? 'is-collapsed' : ''}`} aria-label="AI評価">
      <button type="button" className="eval__handle" onClick={onToggle} aria-expanded={!collapsed}>
        <span className="eval__title">AI評価</span>
        <Summary entry={entry} />
        <span className="eval__chevron" aria-hidden>
          {collapsed ? '▲' : '▼'}
        </span>
      </button>

      <div className="eval__body">
        {!entry && <p className="eval__empty">牌を切る・鳴く・見送るなどの判断をすると、その評価がここに表示されます。</p>}
        {entry && !ev && !entry.error && <p className="eval__pending">「{entry.label}」を評価しています…</p>}
        {entry?.error && <p className="eval__error">評価できませんでした：{entry.error}</p>}
        {entry?.haipai && <HaipaiLine score={entry.haipai} />}
        {ev && <EvaluationDetail ev={ev} label={entry.label} view={entry.view} action={entry.action} />}

        {evals.length > 1 && (
          <div className="eval__history" aria-label="これまでの判断">
            {evals
              .slice(-24)
              .reverse()
              .map((e) => {
                const s = e.evaluation?.score
                const tone = s == null ? 'none' : scoreGrade(s).tone
                return (
                  <button
                    key={e.decisionId}
                    type="button"
                    className={`chip chip--${tone} ${e === entry ? 'is-current' : ''}`}
                    onClick={() => setPick({ id: e.decisionId, latestAtPick: latest.decisionId })}
                  >
                    {e.label} {s ?? '…'}
                  </button>
                )
              })}
          </div>
        )}
      </div>
    </section>
  )
}

function Summary({ entry }: { entry: EvalEntry | undefined }) {
  const s = entry?.evaluation?.score
  if (!entry) return <span className="eval__summary">—</span>
  if (s == null) return <span className="eval__summary">{entry.evaluation ? '評価不能' : '評価中…'}</span>
  const g = scoreGrade(s)
  return (
    <span className={`eval__summary tone--${g.tone}`}>
      {entry.label}：{s}点 {g.label}
    </span>
  )
}

export function EvaluationDetail({
  ev,
  label,
  view,
  action,
}: {
  ev: Evaluation
  label: string
  /** 判断した場面と、選んだ行動（シェア用の画像に使う） */
  view: PlayerView
  action: Action
}) {
  if (ev.status === 'unavailable' || ev.score == null) {
    return <p className="eval__empty">評価不能：{ev.statusReason}</p>
  }
  const g = scoreGrade(ev.score)
  const chosen = ev.chosen!
  const best = ev.best!
  return (
    <div className="eval__detail">
      {/* レベル1：簡易評価 */}
      <div className="eval__score-row">
        <div className={`score tone--${g.tone}`}>
          <span className="score__value">{ev.score}</span>
          <span className="score__max">/ 100</span>
        </div>
        <div className="eval__headline">
          <div className={`grade tone--${g.tone}`}>{g.label}</div>
          <div className="eval__badges">
            <span className="badge badge--kind">{DECISION_NAMES[ev.decision ?? 'discard']}</span>
            {ev.status === 'provisional' && <span className="badge">暫定評価</span>}
          </div>
          <div className="eval__choice">
            あなた：<b>{label}</b>　最善：<b>{best.label}</b>
          </div>
        </div>
      </div>
      {ev.score <= CHALLENGE_MAX_SCORE && (
        <ChallengeButton content={{ kind: 'challenge', view, action, label, decision: ev.decision ?? 'discard', score: ev.score }} />
      )}
      {ev.analysis.riichi && <RiichiLine r={ev.analysis.riichi} />}
      <Details chosen={chosen} best={best} candidates={ev.candidates} loss={ev.loss ?? 0} />
    </div>
  )
}

/** 点の低かった場面を「あなたなら何を切る？」と出題するボタン */
function ChallengeButton({ content }: { content: ShareContent }) {
  // 開いたときの内容を持っておく（開いている間に描き直されても、画像を作り直さない）
  const [open, setOpen] = useState<ShareContent | null>(null)
  return (
    <>
      <button type="button" className="btn btn--plain challenge-button" onClick={() => setOpen(content)}>
        この場面を出題する（Xでシェア）
      </button>
      {open && <ShareDialog content={open} onClose={() => setOpen(null)} />}
    </>
  )
}

function RiichiLine({ r }: { r: NonNullable<Evaluation['analysis']['riichi']> }) {
  const ok = r.recommended === r.chosen
  return (
    <div className={`riichi-line ${ok ? 'is-ok' : 'is-ng'}`}>
      <span className="riichi-line__title">立直判断</span>
      <span>{riichiGap(r)}</span>
      <span>
        おすすめ：{r.recommended === 'riichi' ? '立直' : 'ダマ'}
        {ok ? '（一致）' : `（あなたは${r.chosen === 'riichi' ? '立直' : 'ダマ'}）`}
      </span>
    </div>
  )
}

/** 詳細で最初に出す候補の数 */
const TOP_CANDIDATES = 5

/** 詳細：候補の一覧（上）と、あなたと最善の比較（下） */
function Details({
  chosen,
  best,
  candidates,
  loss,
}: {
  chosen: CandidateEvaluation
  best: CandidateEvaluation
  candidates: CandidateEvaluation[]
  loss: number
}) {
  // 候補は上位だけ出す（あなたの選択が下位でも必ず出す）。残りはボタンで開く
  const [all, setAll] = useState(false)
  const top = candidates.slice(0, TOP_CANDIDATES)
  const shown = all || candidates.length <= TOP_CANDIDATES + 1 ? candidates : top.some((c) => c.label === chosen.label) ? top : [...top, chosen]
  const hidden = candidates.length - shown.length
  const rows: [string, (c: CandidateEvaluation) => string][] = [
    ['シャンテン', (c) => (c.shanten === 0 ? '聴牌' : `${c.shanten}向聴`)],
    ['受け入れ', (c) => `${c.ukeire}枚`],
    ['有効牌', (c) => compactKinds(c.effectiveKinds) || '—'],
    ['和了率', (c) => pct(c.winRate)],
    ['平均打点', (c) => (c.winValue ? `${c.winValue.toLocaleString()}点` : '—')],
    ['打牌の放銃率', (c) => pct(c.immediateDealIn)],
    ['局の放銃率', (c) => pct(c.dealInRate)],
    ['最善との差', (c) => (c.label === best.label ? '—' : minus(loss))],
  ]
  return (
    <div className="level">
      <h4 className="level__title">候補（最善に近い順）</h4>
      <table className="candidates">
        <thead>
          <tr>
            <th>候補</th>
            <th>差</th>
            <th>
              和了<span className="wide-only">率</span>
            </th>
            <th>
              放銃<span className="wide-only">率</span>
            </th>
            <th>向聴</th>
            <th>受入</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((c) => (
            <tr key={c.label} className={c.label === chosen.label ? 'is-chosen' : c.label === best.label ? 'is-best' : ''}>
              <td>
                <CandLabel label={c.label} />
              </td>
              <td>
                {/* スマホでは「点」を出さない（−5,127点 のような4桁の差で表が評価欄からはみ出すため） */}
                {c.label === best.label ? (
                  '最善'
                ) : (
                  <>
                    {minus(Math.max(0, best.ev - c.ev)).replace(/点$/, '')}
                    <span className="wide-only">点</span>
                  </>
                )}
              </td>
              <td>{pct(c.winRate)}</td>
              <td>{pct(c.dealInRate)}</td>
              <td>{c.shanten}</td>
              <td>{c.ukeire}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {hidden > 0 && (
        <button type="button" className="link-button candidates__more" onClick={() => setAll(true)}>
          ほかの {hidden} 候補も見る
        </button>
      )}
      <table className="compare">
        <thead>
          <tr>
            <th></th>
            <th>
              あなた
              <br />
              <CandLabel label={chosen.label} />
            </th>
            <th>
              最善
              <br />
              <CandLabel label={best.label} />
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, f]) => (
            <tr key={name}>
              <th>{name}</th>
              <td>{f(chosen)}</td>
              <td>{f(best)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/**
 * 候補の名前（例：チー（6筒7筒＋8筒） → 9筒切り）を、意味のまとまりごとに折り返せるようにする。
 * まとまりの途中では折らないので、スマホの狭い表でも「6筒」が「6」と「筒」に分かれない
 */
function CandLabel({ label }: { label: string }) {
  return (
    <span className="cand-label">
      {labelChunks(label).map((c, i) => (
        <span key={i}>{c}</span>
      ))}
    </span>
  )
}

/** 牌の一覧を種類ごとにまとめて短く書く（例：6萬 7萬 8萬 1筒 東 → 678萬 1筒 東） */
function compactKinds(kinds: TileKind[]): string {
  const sorted = [...kinds].sort((a, b) => a - b)
  const parts: string[] = []
  for (const [suit, name] of [['m', '萬'], ['p', '筒'], ['s', '索']] as const) {
    const ranks = sorted.filter((k) => suitOf(k) === suit).map(rankOf)
    if (ranks.length > 0) parts.push(`${ranks.join('')}${name}`)
  }
  const honors = sorted.filter((k) => suitOf(k) === 'z').map(kindName)
  if (honors.length > 0) parts.push(honors.join(''))
  return parts.join(' ')
}

/** 最善との差の表示（−1,234点。差がなければ 0点） */
function minus(n: number): string {
  const r = Math.round(n)
  return r === 0 ? '0点' : `−${r.toLocaleString()}点`
}

/** 立直とダマの差（例：立直の方が 820点 上） */
function riichiGap(r: NonNullable<Evaluation['analysis']['riichi']>): string {
  const gap = Math.abs(r.riichiEv - r.damaEv)
  const better = r.riichiEv >= r.damaEv ? '立直' : 'ダマ'
  return gap === 0 ? '立直とダマの差なし' : `${better}の方が ${gap.toLocaleString()}点 上`
}

/** 配牌の方針（局の最初の判断のときだけ） */
export function HaipaiLine({ score }: { score: HaipaiScore }) {
  return (
    <div className={`haipai-line stance--${score.stance}`}>
      <p>
        この局の配牌：<b>{STANCE_LABELS[score.stance]}</b>
      </p>
      <p className="haipai-line__numbers">
        和了率 <b>{Math.round(score.winRate * 100)}%</b>（{score.fast ? '速い' : '遅い'}）・和了時{' '}
        <b>{Math.round(score.winValue).toLocaleString()}点</b>（{score.high ? '高い' : '安い'}）
      </p>
      <p className="muted">{STANCE_HINTS[score.stance]}</p>
    </div>
  )
}
