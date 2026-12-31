import { useEffect, useState } from 'react'
import { careerOf, type Career } from './engine/coach/rank'
import { IS_IOS_APP } from './platform'
import { FREE_GAMES_PER_DAY, FREE_LIMIT_ENABLED, remainingToday } from './plan/limit'
import { readyToSell } from './plan/seller'
import { usePlan } from './plan/usePlan'
import { PAGES } from './site/config'
import { latestUnfinishedGame, listEvaluations, listGames, type GameRecord } from './storage/db'
import { keepRecords, shouldSuggestHomeScreen } from './storage/persist'
import type { ReviewRequest } from './ui/AnalysisSection'
import { GameScreen } from './ui/GameScreen'
import { HistoryScreen, type HistoryTab } from './ui/HistoryScreen'
import { LegalScreen } from './ui/LegalScreen'
import { PurchaseNote } from './ui/PurchaseNote'
import { RankCard } from './ui/RankCard'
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
  const [screen, setScreen] = useState<'title' | 'settings' | 'game' | 'history' | 'review' | 'legal'>('title')
  // 表記の画面から戻る先
  const [legalFrom, setLegalFrom] = useState<'title' | 'settings'>('title')
  // 対局履歴で開いているタブ（復習問題から戻ったときに、弱点分析のタブを開き直す）
  const [historyTab, setHistoryTab] = useState<HistoryTab>('games')
  const [reviewRequest, setReviewRequest] = useState<ReviewRequest>({ mode: 'due' })
  const [unfinished, setUnfinished] = useState<GameRecord | null>(null)
  const handle = useGame(settings)
  const { plan, unlimited, register, remove } = usePlan()
  // 今日あと何回始められるか（無制限版なら null、数え終わるまで undefined）
  const [remaining, setRemaining] = useState<number | null | undefined>(undefined)
  // 段位（まだ1つも評価がない・記録を読めないときは null）
  const [career, setCareer] = useState<Career | null>(null)
  const [limitOpen, setLimitOpen] = useState(false)

  // タイトルに戻るたびに「続きから」の対象を探す
  useEffect(() => {
    if (screen !== 'title') return
    latestUnfinishedGame().then(
      (g) => setUnfinished(g ?? null),
      () => setUnfinished(null),
    )
  }, [screen])

  // タイトルに戻るたび・無制限版の状態が変わるたびに、段位と今日の残り回数を数え直す
  useEffect(() => {
    if (screen !== 'title') return
    listGames().then(
      (games) => {
        setRemaining(remainingToday(games, new Date(), unlimited))
        // 1回でも打ち始めた人には、まだ終局していなくても10級から見せる
        setCareer(games.length > 0 ? careerOf(games) : null)
      },
      () => {
        setRemaining(unlimited ? null : undefined)
        setCareer(null)
      },
    )
  }, [screen, unlimited, handle.saves])

  /** 新しい対局を始める。無料版で今日の回数を使い切っていたら、タイトルで案内を出す */
  const startNew = async () => {
    unlockAudio()
    if (plan.checked && !unlimited) {
      const games = await listGames().catch(() => null)
      const left = games ? remainingToday(games, new Date(), false) : null
      if (left === 0) {
        setRemaining(0)
        setLimitOpen(true)
        setScreen('title')
        return
      }
    }
    handle.start()
    setScreen('game')
    void keepRecords()
  }

  const resume = async (record: GameRecord) => {
    unlockAudio()
    const stored = await listEvaluations(record.id).catch(() => [])
    handle.resume(record, stored)
    setScreen('game')
    void keepRecords()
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
        onRestart={() => void startNew()}
        onQuit={() => setScreen('title')}
      />
    )
  }
  if (screen === 'history') {
    return (
      <HistoryScreen
        tab={historyTab}
        onTab={setHistoryTab}
        onBack={() => setScreen('title')}
        onReview={(r) => {
          setReviewRequest(r)
          setScreen('review')
        }}
      />
    )
  }
  if (screen === 'review') return <ReviewScreen request={reviewRequest} onExit={() => setScreen('history')} />

  if (screen === 'settings') {
    return (
      <SettingsScreen
        settings={settings}
        onChange={update}
        onBack={() => setScreen('title')}
        plan={plan}
        onRegister={register}
        onRemoveLicense={remove}
        onLegal={() => {
          setLegalFrom('settings')
          setScreen('legal')
        }}
      />
    )
  }
  if (!IS_IOS_APP && screen === 'legal') {
    return <LegalScreen onBack={() => setScreen(legalFrom)} />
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
          <img
            className="title__maker"
            src={`${import.meta.env.BASE_URL}brand/plotduck.png`}
            alt="PLOT DUCK'S PRODUCTS"
            width={300}
            height={198}
          />
          <h1 className="title__brand">
            DORASILL{' '}<span className="title__kind">打牌解析エンジン</span>
          </h1>
          <p className="title__tagline">Think. Play. Improve.</p>
          {/* 打ったことのある人には、説明の代わりに段位を出す */}
          {career ? (
            <RankCard career={career} />
          ) : (
            <p className="title__lead">自分で考えて打ち、打牌のあとにAIの答え合わせを受ける麻雀トレーニング。</p>
          )}
          <nav className="title__links" aria-label="このアプリについて">
            {PAGES.map((p) => (
              <a key={p.file} href={`${import.meta.env.BASE_URL}pages/${p.file}`}>
                {p.label}
              </a>
            ))}
          </nav>
        </div>

        <div className="title__actions">
          <button
            type="button"
            className="btn btn--riichi btn--large"
            onClick={() => void startNew()}
          >
            対局を始める
          </button>
          <button type="button" className="title__summary" onClick={() => setScreen('settings')}>
            {summary}
            <span className="title__summary-edit">変更</span>
          </button>
          <PlanLine plan={plan} remaining={remaining} onOpen={() => setScreen('settings')} />
          {unfinished && (
            <button type="button" className="btn btn--call btn--large" onClick={() => resume(unfinished)}>
              続きから（{unfinished.roundLabel}・{unfinished.settings.length === 'tonpuu' ? '東風戦' : '東南戦'}）
            </button>
          )}
          <button
            type="button"
            className="btn btn--plain btn--large"
            onClick={() => {
              setHistoryTab('games')
              setScreen('history')
            }}
          >
            対局履歴
          </button>
          <button type="button" className="btn btn--ghost btn--large" onClick={() => setScreen('settings')}>
            ⚙ 設定
          </button>
          {shouldSuggestHomeScreen() && (
            <p className="title__keep">
              打つ前に<a href={`${import.meta.env.BASE_URL}pages/guide.html#home-screen`}>ホーム画面に追加</a>
              すると、記録が消えにくくなります。
            </p>
          )}
        </div>
      </div>
      {!IS_IOS_APP && limitOpen && (
        <div className="modal" role="dialog" aria-modal="true" aria-label="今日の無料対局">
          <div className="modal__card modal__card--small limit">
            <p className="modal__message">今日の無料対局（{FREE_GAMES_PER_DAY}回）を使い切りました</p>
            <p>明日の0時にまた{FREE_GAMES_PER_DAY}回打てます。「続きから」の再開、弱点分析・復習、対局履歴は今日も使えます。</p>
            <p>
              <b>無制限版（月額）</b>なら、回数の制限なく打てます。{' '}
              <PurchaseNote
                onLegal={() => {
                  setLimitOpen(false)
                  setLegalFrom('title')
                  setScreen('legal')
                }}
              />
            </p>
            <div className="modal__buttons">
              <button type="button" className="btn btn--plain" onClick={() => setLimitOpen(false)}>
                閉じる
              </button>
              <button
                type="button"
                // 購入ボタンが出ているときは、そちらを主な操作（黄色）にする
                className={readyToSell() ? 'btn btn--plain' : 'btn btn--riichi'}
                onClick={() => {
                  setLimitOpen(false)
                  setScreen('settings')
                }}
              >
                購入コードを入れる
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

/** タイトルの「今日の無料対局 あと○回」／「無制限版（○○まで）」 */
function PlanLine({
  plan,
  remaining,
  onOpen,
}: {
  plan: ReturnType<typeof usePlan>['plan']
  remaining: number | null | undefined
  onOpen: () => void
}) {
  if (!plan.checked) return null
  if (plan.license && !plan.expired) {
    return (
      <button type="button" className="title__plan" onClick={onOpen}>
        無制限版（{plan.license.expires} まで）
      </button>
    )
  }
  if (!FREE_LIMIT_ENABLED) return null
  return (
    <button type="button" className={`title__plan ${remaining === 0 ? 'is-empty' : ''}`} onClick={onOpen}>
      <span>
        {plan.expired && plan.license ? `無制限版の期限が切れました（${plan.license.expires}）・` : ''}
        今日の無料対局 あと<b>{remaining ?? '…'}</b>回（1日{FREE_GAMES_PER_DAY}回まで）
      </span>
      <span className="title__summary-edit">無制限版</span>
    </button>
  )
}
