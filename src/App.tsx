import { useEffect, useState } from 'react'
import { latestUnfinishedGame, listEvaluations, type GameRecord } from './storage/db'
import { AnalysisScreen, type ReviewRequest } from './ui/AnalysisScreen'
import { GameScreen } from './ui/GameScreen'
import { HistoryScreen } from './ui/HistoryScreen'
import { ReviewScreen } from './ui/ReviewScreen'
import { SettingsScreen } from './ui/SettingsScreen'
import { unlockAudio } from './ui/sound'
import { AI_SPEED_LABELS, useGame, type GameSettings } from './ui/useGame'

const STORAGE_KEY = 'mahjong-analyst:settings'
const STRENGTH_LABELS: Record<GameSettings['strength'], string> = { 1: '初級', 2: '中級', 3: '上級' }

function loadSettings(): GameSettings {
  const fallback: GameSettings = { length: 'hanchan', strength: 2, evalMode: 'auto', aiSpeed: 'normal' }
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback
  } catch {
    return fallback
  }
}

export default function App() {
  const [settings, setSettings] = useState<GameSettings>(loadSettings)
  const [screen, setScreen] = useState<'title' | 'settings' | 'game' | 'history' | 'analysis' | 'review'>('title')
  const [reviewRequest, setReviewRequest] = useState<ReviewRequest>({ mode: 'due' })
  const [unfinished, setUnfinished] = useState<GameRecord | null>(null)
  const handle = useGame(settings)

  // タイトルに戻るたびに「続きから」の対象を探す
  useEffect(() => {
    if (screen !== 'title') return
    latestUnfinishedGame().then(
      (g) => setUnfinished(g ?? null),
      () => setUnfinished(null),
    )
  }, [screen])

  const resume = async (record: GameRecord) => {
    unlockAudio()
    const stored = await listEvaluations(record.id).catch(() => [])
    handle.resume(record, stored)
    setScreen('game')
  }

  const update = (patch: Partial<GameSettings>) => {
    const next = { ...settings, ...patch }
    setSettings(next)
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    } catch {
      /* 保存できなくても続行 */
    }
  }

  if (screen === 'game' && handle.game) {
    return (
      <GameScreen
        handle={handle}
        aiSpeed={settings.aiSpeed}
        onSpeedChange={(aiSpeed) => update({ aiSpeed })}
        sound={settings.sound ?? 'all'}
        onSoundChange={(sound) => update({ sound })}
        evalFolded={settings.evalFolded ?? false}
        onEvalFoldedChange={(evalFolded) => update({ evalFolded })}
        onQuit={() => setScreen('title')}
      />
    )
  }
  if (screen === 'history') return <HistoryScreen onBack={() => setScreen('title')} onResume={resume} />
  if (screen === 'analysis') {
    return (
      <AnalysisScreen
        onBack={() => setScreen('title')}
        onReview={(r) => {
          setReviewRequest(r)
          setScreen('review')
        }}
      />
    )
  }
  if (screen === 'review') return <ReviewScreen request={reviewRequest} onExit={() => setScreen('analysis')} />

  if (screen === 'settings') {
    return <SettingsScreen settings={settings} onChange={update} onBack={() => setScreen('title')} />
  }

  const speedLabel = AI_SPEED_LABELS.find(([v]) => v === settings.aiSpeed)?.[1] ?? '普通'
  const summary = [
    settings.length === 'tonpuu' ? '東風戦' : '東南戦',
    `相手 ${STRENGTH_LABELS[settings.strength]}`,
    `速さ ${speedLabel}`,
  ].join('・')

  return (
    <div className="title">
      <div className="title__card">
        <div className="title__intro">
          <h1 className="title__brand">
            DORASHIRU{' '}<span className="title__kind">打牌解析エンジン</span>
          </h1>
          <p className="title__tagline">Think. Play. Improve.</p>
          <p className="title__lead">自分で考えて打ち、打牌のあとにAIの答え合わせを受ける麻雀トレーニング。</p>
        </div>

        <div className="title__actions">
          <button
            type="button"
            className="btn btn--riichi btn--large"
            onClick={() => {
              handle.start()
              setScreen('game')
            }}
          >
            対局を始める
          </button>
          <button type="button" className="title__summary" onClick={() => setScreen('settings')}>
            {summary}
            <span className="title__summary-edit">変更</span>
          </button>
          {unfinished && (
            <button type="button" className="btn btn--call btn--large" onClick={() => resume(unfinished)}>
              続きから（{unfinished.roundLabel}・{unfinished.settings.length === 'tonpuu' ? '東風戦' : '東南戦'}）
            </button>
          )}
          <div className="title__row">
            <button type="button" className="btn btn--plain btn--large" onClick={() => setScreen('analysis')}>
              弱点分析・復習
            </button>
            <button type="button" className="btn btn--plain btn--large" onClick={() => setScreen('history')}>
              対局履歴
            </button>
          </div>
          <button type="button" className="btn btn--ghost btn--large" onClick={() => setScreen('settings')}>
            ⚙ 設定
          </button>
        </div>
      </div>
    </div>
  )
}
