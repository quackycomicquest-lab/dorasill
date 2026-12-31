/**
 * 対局画面（仕様 §2-2, §8-2）
 * Mac：横長の卓＋右側に評価パネル
 * iPhone：横画面で、手牌を下いっぱい、右側の列に局の情報とAI評価（常に表示。見出しを押すと畳める）、
 *         その左に卓を奥へ傾けて大きく置く。操作ボタンは手牌の右上。
 *         縦持ちでも画面ごと回して横画面にする（src/viewport.ts）
 * 縦長の画面・幅の狭いウィンドウ：縦長の卓＋下部に折りたためる評価パネル
 */
import { useState } from 'react'
import { STANCE_LABELS, STANCE_SHORT } from '../engine/coach/haipai'
import { Board } from './Board'
import { Controls } from './Controls'
import { Tile } from './Tile'
import { EvaluationPanel } from './EvaluationPanel'
import { GameResultModal, RoundResultModal } from './ResultModal'
import { roundLabel } from './labels'
import { SOUND_LABELS, unlockAudio, type SoundSetting } from './sound'
import { AI_SPEED_LABELS, type GameSettings, type useGame } from './useGame'

type GameHandle = ReturnType<typeof useGame>

export function GameScreen({
  handle,
  aiSpeed,
  onSpeedChange,
  sound,
  onSoundChange,
  evalFolded,
  onEvalFoldedChange,
  onRestart,
  onQuit,
}: {
  handle: GameHandle
  aiSpeed: GameSettings['aiSpeed']
  onSpeedChange: (s: GameSettings['aiSpeed']) => void
  sound: SoundSetting
  onSoundChange: (s: SoundSetting) => void
  /** iPhone の横画面で AI評価を畳んでいるか（設定に保存する） */
  evalFolded: boolean
  onEvalFoldedChange: (folded: boolean) => void
  /** 対局終了後の「もう一度」：新しい対局を始める（無料版の回数制限は App が確かめる） */
  onRestart: () => void
  onQuit: () => void
}) {
  const { game, view, players, evals, act, saveError, quizEnabled, recordQuiz, quizLog, earlier, length } = handle
  // 縦長の画面の下部パネル：開いた場面（uiKey）の間だけ開く。自分が判断する場面になったら自動で閉じて手牌を見せる
  // （iPhone の横画面では右の列に常に出し、畳むかどうかは設定に保存する）
  const [expandedKey, setExpandedKey] = useState<string | null>(null)
  /** 「終了」の確認を出しているか（window.confirm は、iOS 版だとボタンが英語になる） */
  const [quitting, setQuitting] = useState(false)
  if (!game || !view) return null
  const ph = game.phase
  const activeSeat = ph.type === 'turn' ? ph.seat : ph.type === 'response' ? ph.actor : null
  const r = view.round
  // iPhone の横画面か（src/viewport.ts が html に付ける印。画面を回すと次の描き直しで反映される）
  const phoneLand = document.documentElement.classList.contains('phone-land')
  // この局の配牌の方針（最初の打牌の評価が届いたら出る）
  const haipai = evals.find((e) => e.roundIndex === view.roundIndex && e.haipai)?.haipai ?? null
  // 自分が判断する場面ごとに操作部品を作り直す（AIの行動では作り直さない）
  const uiKey =
    ph.type === 'turn' && ph.seat === 0
      ? `turn-${view.roundIndex}-${view.hand.length}-${view.drawn?.id ?? 'call'}`
      : ph.type === 'response'
        ? `resp-${view.roundIndex}-${ph.tile.id}`
        : `idle-${view.roundIndex}`

  return (
    <div className="game">
      <header className="topbar">
        <span className="topbar__brand">DORASILL</span>
        <span className="topbar__round">{roundLabel(r.wind, r.dealer, r.honba)}</span>
        {/* iPhone では卓の中央が狭いので、局の情報をここに出す */}
        <span className="topbar__info">
          供託{r.kyoutaku}・残{view.wallRemaining}
          <span className="topbar__dora" aria-label="ドラ表示牌">
            {view.doraIndicators.map((k, i) => (
              <Tile key={i} tile={{ id: -1 - i, kind: k, red: false }} size="mini" />
            ))}
          </span>
          {haipai && (
            <span
              className={`topbar__haipai stance--${haipai.stance}`}
              title={`この局の配牌：${STANCE_LABELS[haipai.stance]}（和了率 ${Math.round(haipai.winRate * 100)}%・和了時 ${Math.round(haipai.winValue).toLocaleString()}点）`}
            >
              配牌 {STANCE_SHORT[haipai.stance]}
            </span>
          )}
        </span>
        <button
          type="button"
          className="btn btn--ghost topbar__sound"
          title="打牌音・発声を切り替える（効果音＋発声→効果音だけ→なし）"
          onClick={() => {
            unlockAudio()
            const i = SOUND_LABELS.findIndex(([v]) => v === sound)
            onSoundChange(SOUND_LABELS[(i + 1) % SOUND_LABELS.length][0])
          }}
        >
          <span aria-hidden>{sound === 'all' ? '🔊' : sound === 'se' ? '🔉' : '🔇'}</span>
          <span className="topbar__sound-text">{sound === 'all' ? ' 音声' : sound === 'se' ? ' 効果音' : ' 音なし'}</span>
        </button>
        <button
          type="button"
          className="btn btn--ghost topbar__speed"
          title="AIの打牌の速さを切り替える（速い→普通→遅め）"
          onClick={() => {
            const i = AI_SPEED_LABELS.findIndex(([v]) => v === aiSpeed)
            onSpeedChange(AI_SPEED_LABELS[(i + 1) % AI_SPEED_LABELS.length][0])
          }}
        >
          <span className="topbar__speed-label">速さ：</span>
          {AI_SPEED_LABELS.find(([v]) => v === aiSpeed)?.[1] ?? '普通'}
        </button>
        <button
          type="button"
          className="btn btn--ghost"
          onClick={() => setQuitting(true)}
        >
          終了
        </button>
      </header>

      {saveError && (
        <div className="save-error" role="status">
          {saveError}（対局は続けられます）
        </div>
      )}
      <main className="table-area">
        <Board view={view} players={players} activeSeat={activeSeat} />
        <Controls key={uiKey} view={view} players={players} activeSeat={activeSeat} onAct={act} />
      </main>

      <aside className="side">
        <EvaluationPanel
          evals={evals}
          collapsed={phoneLand ? evalFolded : expandedKey !== uiKey}
          onToggle={() =>
            phoneLand ? onEvalFoldedChange(!evalFolded) : setExpandedKey(expandedKey === uiKey ? null : uiKey)
          }
        />
      </aside>

      {quitting && (
        <div className="modal" role="dialog" aria-modal="true" aria-label="対局をやめる">
          <div className="modal__card modal__card--small limit">
            <p className="modal__message">対局をやめてタイトルに戻りますか？</p>
            {!saveError && <p>ここまでの対局は保存されています。タイトルの「続きから」で再開できます。</p>}
            <div className="modal__buttons">
              <button type="button" className="btn btn--plain" autoFocus onClick={() => setQuitting(false)}>
                対局を続ける
              </button>
              <button type="button" className="btn btn--riichi" onClick={onQuit}>
                タイトルに戻る
              </button>
            </div>
          </div>
        </div>
      )}
      {ph.type === 'roundEnd' && (
        <RoundResultModal
          key={view.roundIndex}
          result={ph.result}
          players={players}
          willEnd={ph.next === null}
          onNext={() => act({ type: 'nextRound' })}
          round={view.round}
          roundIndex={view.roundIndex}
          doraIndicators={view.doraIndicators}
          quizEnabled={quizEnabled}
          onQuizAnswered={recordQuiz}
        />
      )}
      {ph.type === 'gameEnd' && (
        <GameResultModal
          result={ph.result}
          players={players}
          evals={evals}
          quizLog={quizLog}
          length={length}
          view={view}
          earlier={earlier}
          onRestart={onRestart}
          onTitle={onQuit}
        />
      )}
    </div>
  )
}
