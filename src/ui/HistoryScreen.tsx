/**
 * 対局履歴（仕様 §3-4, §7）。対局を選ぶと、牌譜を再生する振り返り画面（ReplayScreen）を開く
 */
import { useEffect, useState } from 'react'
import { listGames, type GameRecord } from '../storage/db'
import { ReplayScreen } from './ReplayScreen'
import { scoreGrade } from './labels'

const STRENGTH = { 1: '初級', 2: '中級', 3: '上級' } as const
const formatDate = (iso: string) =>
  new Date(iso).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })

export function HistoryScreen({ onBack, onResume }: { onBack: () => void; onResume: (g: GameRecord) => void }) {
  const [games, setGames] = useState<GameRecord[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<GameRecord | null>(null)

  useEffect(() => {
    listGames().then(setGames, (e: Error) => setError(e.message))
  }, [])

  if (selected) return <ReplayScreen game={selected} onBack={() => setSelected(null)} onResume={onResume} />

  return (
    <div className="page">
      <header className="page__header">
        <button type="button" className="btn btn--ghost" onClick={onBack}>
          ← 戻る
        </button>
        <h1>対局履歴</h1>
      </header>
      {error && <p className="eval__error">履歴を読み込めませんでした：{error}</p>}
      {games && games.length === 0 && <p className="muted">まだ対局の記録がありません。</p>}
      <ul className="history-list">
        {games?.map((g) => {
          const rank = g.result ? g.result.ranks[0] + 1 : null
          const avg = g.summary.averageScore
          return (
            <li key={g.id}>
              <button type="button" className="history-item" onClick={() => setSelected(g)}>
                <span className="history-item__date">{formatDate(g.startedAt)}</span>
                <span className="history-item__kind">
                  {g.settings.length === 'tonpuu' ? '東風戦' : '東南戦'}・AI{STRENGTH[g.settings.strength]}
                </span>
                <span className="history-item__result">
                  {rank ? `${rank}位 ${g.result!.finalPoints[0].toLocaleString()}点` : `中断（${g.roundLabel}）`}
                </span>
                <span className={`history-item__score ${avg != null ? `tone--${scoreGrade(avg).tone}` : ''}`}>
                  {avg != null ? `平均 ${avg.toFixed(1)}点` : '評価なし'}
                  <span className="muted">（{g.summary.evaluated}判断）</span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
