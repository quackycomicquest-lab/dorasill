/**
 * 設定画面（タイトルの「設定」から開く）
 *
 * 対局形式・相手の強さ・評価の精度・点数計算テスト・相手の速さ・音を選ぶ。
 * 選んだ値はその場で保存される（App の update が localStorage に書く）。iPhone の横画面でもスクロールせずに収まるよう、
 * 項目は2列（Mac では1列のカード）に並べる。
 */
import { PERSONALITIES, PERSONALITY_IDS } from '../engine/ai/profile'
import { SOUND_LABELS, unlockAudio } from './sound'
import { AI_SPEED_LABELS, type GameSettings } from './useGame'

export function SettingsScreen({
  settings,
  onChange,
  onBack,
}: {
  settings: GameSettings
  onChange: (patch: Partial<GameSettings>) => void
  onBack: () => void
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
        </div>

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
