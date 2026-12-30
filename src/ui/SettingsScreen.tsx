/**
 * 設定画面（タイトルの「設定」から開く）
 *
 * 対局形式・相手の強さ・評価の精度・点数計算テスト・相手の速さ・音を選ぶ。
 * 選んだ値はその場で保存される（App の update が localStorage に書く）。iPhone の横画面でもスクロールせずに収まるよう、
 * 項目は2列（Mac では1列のカード）に並べる。
 */
import { useState } from 'react'
import { scheduleFlagSync } from '../collect/flagSync'
import { COLLECT_URL } from '../collect/config'
import { USAGE_URL } from '../usage/config'
import { PERSONALITIES, PERSONALITY_IDS } from '../engine/ai/profile'
import { FREE_GAMES_PER_DAY, FREE_LIMIT_ENABLED } from '../plan/limit'
import { planVisible } from '../plan/seller'
import type { PlanState } from '../plan/usePlan'
import { clearRecords, listGames } from '../storage/db'
import { PurchaseNote } from './PurchaseNote'
import { SOUND_LABELS, unlockAudio } from './sound'
import { AI_SPEED_LABELS, type GameSettings } from './useGame'

export function SettingsScreen({
  settings,
  onChange,
  onBack,
  plan,
  onRegister,
  onRemoveLicense,
  onLegal,
}: {
  settings: GameSettings
  onChange: (patch: Partial<GameSettings>) => void
  onBack: () => void
  plan: PlanState
  /** 購入コードを登録する。通らなければ理由を返す */
  onRegister: (code: string) => Promise<string | null>
  onRemoveLicense: () => void
  /** 特定商取引法に基づく表記を開く */
  onLegal: () => void
}) {
  return (
    <div className="settings">
      <div className="settings__card">
        <header className="settings__head">
          <button type="button" className="btn btn--ghost" onClick={onBack}>
            ← 戻る
          </button>
          <h1 className="settings__title">設定</h1>
          <span className="settings__saved">変えるとすぐ保存されます</span>
          <ClearRecords />
        </header>

        <div className="settings__fields">
          <Field label="対局形式">
            <Segmented
              value={settings.length}
              options={[
                ['tonpuu', '東風戦'],
                ['hanchan', '東南戦'],
              ]}
              onChange={(v) => onChange({ length: v as GameSettings['length'] })}
            />
          </Field>
          <Field label="相手の強さ">
            <Segmented
              value={String(settings.strength)}
              options={[
                ['1', '初級'],
                ['2', '中級'],
                ['3', '上級'],
              ]}
              onChange={(v) => onChange({ strength: Number(v) as GameSettings['strength'] })}
            />
          </Field>
          <Field label="相手の打牌の速さ">
            <Segmented
              value={settings.aiSpeed}
              options={AI_SPEED_LABELS}
              onChange={(v) => onChange({ aiSpeed: v as GameSettings['aiSpeed'] })}
            />
          </Field>
          <Field label="打牌音・発声（リーチ・ポンなど）">
            <Segmented
              value={settings.sound ?? 'all'}
              options={SOUND_LABELS}
              onChange={(v) => {
                unlockAudio()
                onChange({ sound: v as GameSettings['sound'] })
              }}
            />
          </Field>
          <Field label="評価の精度">
            <Segmented
              value={settings.evalMode}
              options={[
                ['auto', '端末に合わせる'],
                ['full', '高精度'],
                ['light', '軽量'],
              ]}
              onChange={(v) => onChange({ evalMode: v as GameSettings['evalMode'] })}
            />
          </Field>
          <Field label="和了時の点数計算テスト">
            <Segmented
              value={settings.scoreQuiz === false ? 'off' : 'on'}
              options={[
                ['on', '出す'],
                ['off', '出さない'],
              ]}
              onChange={(v) => onChange({ scoreQuiz: v === 'on' })}
            />
          </Field>
          {USAGE_URL !== null && (
            <Field label="利用状況を匿名で送る">
              <Segmented
                value={settings.sendUsage === false ? 'off' : 'on'}
                options={[
                  ['on', '送る'],
                  ['off', '送らない'],
                ]}
                onChange={(v) => onChange({ sendUsage: v === 'on' })}
              />
            </Field>
          )}
          {COLLECT_URL !== null && (
            <Field label="要検証を開発者に送る">
              <Segmented
                value={settings.sendFlags === false ? 'off' : 'on'}
                options={[
                  ['on', '送る'],
                  ['off', '送らない'],
                ]}
                onChange={(v) => {
                  onChange({ sendFlags: v === 'on' })
                  // 「送る」に戻したら、送らなかった間の印もまとめて送る
                  if (v === 'on') scheduleFlagSync()
                }}
              />
            </Field>
          )}
        </div>

        {(planVisible() || plan.license) && (
          <PlanSection plan={plan} onRegister={onRegister} onRemove={onRemoveLicense} onLegal={onLegal} />
        )}

        <section className="settings__opponents" aria-label="対戦相手のタイプ">
          <p className="settings__note">
            対戦相手は対局ごとに、次の{PERSONALITY_IDS.length}タイプからランダムに3人（同じタイプが重なることもあります）
          </p>
          <ul className="opponents">
            {PERSONALITY_IDS.map((id) => (
              <li key={id}>
                <b>{PERSONALITIES[id].label}</b>
                <span>{PERSONALITIES[id].description}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  )
}

/** 記録をすべて消す：この端末の対局・評価・復習・点数テストを空にする。押し間違えないよう確認をはさむ */
function ClearRecords() {
  const [open, setOpen] = useState(false)
  const [count, setCount] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  return (
    <>
      <button
        type="button"
        className="btn btn--ghost"
        onClick={() => {
          setError(null)
          setOpen(true)
          listGames().then(
            (games) => setCount(games.length),
            () => setCount(null),
          )
        }}
      >
        記録を消す
      </button>
      {open && (
        <div className="modal" role="dialog" aria-modal="true" aria-label="記録をすべて消す">
          <div className="modal__card modal__card--small limit">
            <p className="modal__message">この端末の記録をすべて消しますか？</p>
            <p>
              対局履歴{count !== null && `（${count}件）`}・途中の対局・弱点分析・復習問題・点数計算テストの成績が消え、段位も10級に戻ります。
              <b>元には戻せません。</b>
            </p>
            <p className="muted">相手の強さや音などの設定は残ります。消したあとは、タイトルに戻ります。</p>
            {error && <p className="tone--poor">消せませんでした：{error}</p>}
            <div className="modal__buttons">
              <button type="button" className="btn btn--plain" autoFocus disabled={busy} onClick={() => setOpen(false)}>
                やめる
              </button>
              <button
                type="button"
                className="btn btn--win"
                disabled={busy}
                onClick={() => {
                  setBusy(true)
                  clearRecords().then(
                    // 直前まで打っていた対局の自動保存や評価が後から書き戻さないよう、アプリごと読み込み直す
                    () => window.location.reload(),
                    (err: Error) => {
                      setBusy(false)
                      setError(err.message)
                    },
                  )
                }}
              >
                {busy ? '消しています…' : 'すべて消す'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <fieldset className="field">
      <legend>{label}</legend>
      {children}
    </fieldset>
  )
}

function Segmented({
  value,
  options,
  onChange,
}: {
  value: string
  options: [string, string][]
  onChange: (v: string) => void
}) {
  return (
    <div className="segmented" role="radiogroup">
      {options.map(([v, label]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          className="segmented__item"
          onClick={() => onChange(v)}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

/** 無制限版：今の状態と、購入コードの入力 */
function PlanSection({
  plan,
  onRegister,
  onRemove,
  onLegal,
}: {
  plan: PlanState
  onRegister: (code: string) => Promise<string | null>
  onRemove: () => void
  onLegal: () => void
}) {
  const [code, setCode] = useState('')
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const active = plan.license !== null && !plan.expired
  return (
    <section className="settings__plan" aria-label="無制限版">
      <h2>無制限版（月額）</h2>
      {active ? (
        <p>
          <b>有効です</b>（{plan.license!.expires} まで）。回数の制限なく対局できます。
        </p>
      ) : (
        <p>
          {!FREE_LIMIT_ENABLED && <b>今は回数の制限を止めているので、無料版でも何回でも対局できます。</b>}
          無料版は1日{FREE_GAMES_PER_DAY}回まで対局できます（弱点分析・復習・対局履歴は回数に関係なく使えます）。無制限版は回数の制限がなくなります。
          {plan.expired && plan.license && <b> 購入コードの期限（{plan.license.expires}）が切れています。</b>}
{' '}
          <PurchaseNote onLegal={onLegal} />
        </p>
      )}
      <form
        className="plan-form"
        onSubmit={async (e) => {
          e.preventDefault()
          if (!code.trim()) return
          setBusy(true)
          const error = await onRegister(code)
          setBusy(false)
          setMessage(error ? { ok: false, text: error } : { ok: true, text: '登録しました。回数の制限なく対局できます。' })
          if (!error) setCode('')
        }}
      >
        <label className="plan-form__label" htmlFor="license-code">
          購入コード
        </label>
        <input
          id="license-code"
          className="plan-form__input"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="DSL1. で始まるコードを貼り付け"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
        />
        <button type="submit" className="btn btn--riichi" disabled={busy || !code.trim()}>
          {busy ? '確認中…' : '登録'}
        </button>
        {plan.license && (
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => {
              if (window.confirm('この端末から購入コードを消しますか？（コードを控えていれば、また登録できます）')) {
                onRemove()
                setMessage(null)
              }
            }}
          >
            コードを消す
          </button>
        )}
      </form>
      {message && <p className={message.ok ? 'tone--great' : 'tone--poor'}>{message.text}</p>}
    </section>
  )
}
