/**
 * この端末の記録：書き出す・読み込む・すべて消す（設定画面の「記録の移動・削除」から開く）
 *
 * 読み込みと削除のあとは、アプリごと読み込み直す。直前まで打っていた対局の自動保存や評価が、後から書き戻さないようにするため。
 */
import { useRef, useState } from 'react'
import { careerOf, rankOfPoints } from '../engine/coach/rank'
import { canSend, sendFile } from '../share/send'
import { clearRecords, listGames } from '../storage/db'
import { compareGames, exportRecords, importRecords, readRecordsFile, type Records } from '../storage/transfer'

interface Summary {
  games: number
  rank: string
}

type Step =
  | { at: 'home' }
  | { at: 'busy'; label: string }
  | { at: 'export'; file: File; url: string; games: number; sent: boolean }
  | { at: 'import'; records: Records; added: number; updated: number }
  | { at: 'done'; before: Summary; after: Summary }
  | { at: 'clear' }

const summarize = async (): Promise<Summary> => {
  const games = await listGames()
  return { games: games.length, rank: rankOfPoints(careerOf(games).points).name }
}

const sizeText = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))}KB` : `${(bytes / 1024 / 1024).toFixed(1)}MB`)

export function RecordsButton() {
  const [summary, setSummary] = useState<Summary | null>(null)
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        className="btn btn--ghost"
        onClick={() => {
          setOpen(true)
          summarize().then(setSummary, () => setSummary(null))
        }}
      >
        記録の移動・削除
      </button>
      {open && <RecordsDialog summary={summary} onClose={() => setOpen(false)} />}
    </>
  )
}

function RecordsDialog({ summary, onClose }: { summary: Summary | null; onClose: () => void }) {
  const [step, setStep] = useState<Step>({ at: 'home' })
  const [error, setError] = useState<string | null>(null)
  const picker = useRef<HTMLInputElement>(null)

  /** 時間のかかる処理：終わったら次の画面へ、失敗したら理由を出して最初の画面へ */
  const run = (label: string, failed: string, work: () => Promise<Step>) => {
    setError(null)
    setStep({ at: 'busy', label })
    work().then(setStep, (e: Error) => {
      setError(`${failed}：${e.message}`)
      setStep({ at: 'home' })
    })
  }

  const prepare = () =>
    run('記録をまとめています…', '書き出せませんでした', async () => {
      const { file, counts } = await exportRecords()
      return { at: 'export', file, url: URL.createObjectURL(file), games: counts.games, sent: false }
    })

  const read = (file: File) =>
    run('ファイルを確かめています…', '読み込めませんでした', async () => {
      const records = await readRecordsFile(file)
      return { at: 'import', records, ...compareGames(await listGames(), records.games) }
    })

  const load = (records: Records) =>
    run('読み込んでいます…', '読み込めませんでした。今の記録は変わっていません', async () => {
      const before = await summarize()
      await importRecords(records)
      return { at: 'done', before, after: await summarize() }
    })

  const close = () => {
    if (step.at === 'export') URL.revokeObjectURL(step.url)
    onClose()
  }

  const body = () => {
    switch (step.at) {
      case 'busy':
        return (
          <p className="modal__message" role="status">
            {step.label}
          </p>
        )

      case 'home':
        return (
          <>
            <p className="modal__message">この端末の記録{summary && `（対局${summary.games}件・${summary.rank}）`}</p>
            <ul className="records">
              <li>
                <button type="button" className="btn btn--plain" disabled={summary?.games === 0} onClick={prepare}>
                  書き出す
                </button>
                <span>機種変更などのときに、記録を1つのファイルにまとめます。</span>
              </li>
              <li>
                <button type="button" className="btn btn--plain" onClick={() => picker.current?.click()}>
                  読み込む
                </button>
                <span>書き出したファイルの記録を、この端末の記録に足します。</span>
              </li>
              <li>
                <button type="button" className="btn btn--ghost" disabled={summary?.games === 0} onClick={() => setStep({ at: 'clear' })}>
                  すべて消す
                </button>
                <span>この端末の記録を空にします。</span>
              </li>
            </ul>
            {/* octet-stream は、種類の分からないファイルとして渡してくるアプリのため */}
            <input
              ref={picker}
              type="file"
              hidden
              accept=".gz,.json,application/gzip,application/x-gzip,application/json,application/octet-stream"
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = '' // 同じファイルをもう一度選べるように
                if (file) read(file)
              }}
            />
            {error && (
              <p className="tone--poor" role="alert">
                {error}
              </p>
            )}
            <div className="modal__buttons">
              <button type="button" className="btn btn--plain" onClick={close}>
                閉じる
              </button>
            </div>
          </>
        )

      case 'export':
        return (
          <>
            <p className="modal__message">
              対局{step.games}件をまとめました（{sizeText(step.file.size)}）
            </p>
            {step.sent ? (
              <p role="status">移す先の DORASILL を開き、設定の「記録の移動・削除」→「読み込む」で、このファイルを選んでください。</p>
            ) : (
              <p>
                {canSend(step.file)
                  ? '「ファイルに保存」を選ぶか、移す先の端末に送ってください。'
                  : '保存したファイルを、移す先の端末に送ってください。'}
                相手の強さや音などの設定は入りません。
              </p>
            )}
            {error && (
              <p className="tone--poor" role="alert">
                {error}
              </p>
            )}
            <div className="modal__buttons">
              <button type="button" className="btn btn--ghost" onClick={close}>
                閉じる
              </button>
              {canSend(step.file) && !error ? (
                <button
                  type="button"
                  className="btn btn--riichi"
                  onClick={() =>
                    void sendFile(step.file).then(
                      (sent) => sent && setStep({ ...step, sent }),
                      () => setError('共有メニューを開けませんでした。下のボタンで保存してください。'),
                    )
                  }
                >
                  保存・送る
                </button>
              ) : (
                <a className="btn btn--riichi" href={step.url} download={step.file.name} onClick={() => setStep({ ...step, sent: true })}>
                  ファイルを保存
                </a>
              )}
            </div>
          </>
        )

      case 'import':
        return (
          <>
            <p className="modal__message">
              {step.added > 0
                ? `対局${step.added}件が新しく加わります`
                : step.updated > 0
                  ? `対局${step.updated}件が新しい内容になります`
                  : '新しく加わる対局はありません'}
            </p>
            <p>
              ファイルには対局{step.records.games.length}件の記録が入っています。
              {step.added > 0 && step.updated > 0 && `ほかに${step.updated}件が、新しい内容になります。`}
              この端末にしかない記録は、そのまま残ります。
            </p>
            <div className="modal__buttons">
              <button type="button" className="btn btn--plain" onClick={() => setStep({ at: 'home' })}>
                やめる
              </button>
              <button type="button" className="btn btn--riichi" onClick={() => load(step.records)}>
                読み込む
              </button>
            </div>
          </>
        )

      case 'done':
        return (
          <>
            <p className="modal__message" role="status">
              記録を読み込みました
            </p>
            <p>
              対局 {step.before.games}件 → <b>{step.after.games}件</b>
              <br />
              段位 {step.before.rank} → <b>{step.after.rank}</b>
            </p>
            <div className="modal__buttons">
              <button type="button" className="btn btn--riichi" onClick={() => window.location.reload()}>
                タイトルに戻る
              </button>
            </div>
          </>
        )

      case 'clear':
        return (
          <>
            <p className="modal__message">この端末の記録をすべて消しますか？</p>
            <p>
              対局履歴{summary && `（${summary.games}件）`}・途中の対局・弱点分析・復習問題・点数計算テストの成績が消え、段位も10級に戻ります。
              <b>元には戻せません。</b>
            </p>
            <p className="muted">相手の強さや音などの設定は残ります。消したあとは、タイトルに戻ります。</p>
            <div className="modal__buttons">
              <button type="button" className="btn btn--plain" autoFocus onClick={() => setStep({ at: 'home' })}>
                やめる
              </button>
              <button
                type="button"
                className="btn btn--win"
                onClick={() =>
                  run('消しています…', '消せませんでした', async () => {
                    await clearRecords()
                    window.location.reload()
                    return { at: 'busy', label: '消しています…' }
                  })
                }
              >
                すべて消す
              </button>
            </div>
          </>
        )
    }
  }

  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label="この端末の記録">
      <div className="modal__card modal__card--small limit">{body()}</div>
    </div>
  )
}
