/**
 * 対局の振り返り（牌譜の再生）
 *
 * 対局画面と同じ並びで、3D の卓に保存した対局を1手ずつ再現する。
 * - 卓：4人の手牌を表向きで見せる（伏せることもできる）。自分の手牌は下に大きく
 * - 手牌は対局画面と同じ位置。操作バーはその下：局 ⏮⏭ ／ 巡目 ⏪⏩ ／ 1手戻る・再生・1手進む ／ 自分の判断へ飛ぶ
 * - 左の列：自分の判断のコマでは、その判断の点数と解説（AI評価）。それ以外はその場面の説明と局の結果
 * キーボード：← → で1手ずつ、スペースで再生・停止
 */
import { useEffect, useMemo, useState } from 'react'
import type { Action, Seat } from '../engine/game/types'
import { flagKey, listEvaluations, listFlags, type FlagRecord, type GameRecord, type StoredEvaluation } from '../storage/db'
import { Board, Melds } from './Board'
import { EvaluationDetail } from './EvaluationPanel'
import { FlagEditor } from './FlagEditor'
import { Tile } from './Tile'
import { DRAW_REASONS, roundLabel, scoreGrade, SEAT_NAMES, tileLabel, WIND_NAMES } from './labels'
import { buildReplay, findFrame, nextJunme, nextRound, prevJunme, prevRound, type ReplayFrame } from './replay'
import type { PlayerInfo } from './useGame'

/** 再生の速さ（1コマの間隔） */
const PLAY_INTERVAL_MS = 700

const formatDate = (iso: string) =>
  new Date(iso).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })

/** このコマの直後の行動が、評価のある自分の判断か */
const myDecision = (f: ReplayFrame, byIndex: Map<number, StoredEvaluation>) =>
  f.action !== null && f.action.type !== 'nextRound' && f.action.seat === 0 ? (byIndex.get(f.index) ?? null) : null

export function ReplayScreen({
  game,
  onBack,
  onResume,
}: {
  game: GameRecord
  onBack: () => void
  onResume: (g: GameRecord) => void
}) {
  const [records, setRecords] = useState<StoredEvaluation[] | null>(null)
  const [flags, setFlags] = useState<Map<string, FlagRecord>>(new Map())
  const [at, setAt] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [openHands, setOpenHands] = useState(true)

  useEffect(() => {
    listEvaluations(game.id).then(setRecords, () => setRecords([]))
    listFlags().then(
      (fs) => setFlags(new Map(fs.filter((f) => f.gameId === game.id).map((f) => [flagKey(f.gameId, f.decisionId), f]))),
      () => {},
    )
  }, [game.id])

  const byIndex = useMemo(() => new Map((records ?? []).map((r) => [r.decisionId, r])), [records])
  const replay = useMemo((): { frames: ReplayFrame[] } | { error: string } | null => {
    if (!records) return null
    try {
      return { frames: buildReplay(game, new Set(byIndex.keys())) }
    } catch (e) {
      return { error: (e as Error).message }
    }
  }, [game, records, byIndex])
  const frames = replay && 'frames' in replay ? replay.frames : null
  const last = frames ? frames.length - 1 : 0

  // 再生：一定の間隔で1コマずつ進める。最後のコマに着いたら止まって見える（running が false になる）
  const running = playing && at < last
  useEffect(() => {
    if (!running) return
    const timer = setTimeout(() => setAt((i) => Math.min(i + 1, last)), PLAY_INTERVAL_MS)
    return () => clearTimeout(timer)
  }, [running, at, last])

  // キーボード：← → で1手ずつ、スペースで再生・停止（メモの入力中は効かせない）
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return
      if (e.key === 'ArrowLeft') {
        setPlaying(false)
        setAt((i) => Math.max(0, i - 1))
      } else if (e.key === 'ArrowRight') {
        setPlaying(false)
        setAt((i) => Math.min(last, i + 1))
      } else if (e.key === ' ') {
        e.preventDefault()
        setPlaying((p) => !p)
      } else return
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [last])

  // 名前は席の呼び名にする（古い記録に残る AI の型の名前は出さない）
  const players: PlayerInfo[] = SEAT_NAMES.map((name, seat) => ({ seat: seat as Seat, name, profile: null }))

  if (!frames) {
    return (
      <div className="page">
        <header className="page__header">
          <button type="button" className="btn btn--ghost" onClick={onBack}>
            ← 一覧
          </button>
          <h1>{formatDate(game.startedAt)} の対局</h1>
        </header>
        {replay && 'error' in replay ? (
          <p className="eval__error">対局を再現できませんでした：{replay.error}</p>
        ) : (
          <p className="muted">読み込み中…</p>
        )}
      </div>
    )
  }

  const f = frames[Math.min(at, last)]
  const r = f.view.round
  const record = myDecision(f, byIndex)
  const go = (i: number | null) => {
    if (i === null) return
    setPlaying(false)
    setAt(i)
  }
  const isMine = (x: ReplayFrame) => myDecision(x, byIndex) !== null
  const isMistake = (x: ReplayFrame) => (myDecision(x, byIndex)?.evaluation.score ?? 100) < 70
  const roundName = `${WIND_NAMES[r.wind]}${r.dealer + 1}局`
  const flag = record ? (flags.get(flagKey(record.gameId, record.decisionId)) ?? null) : null

  return (
    <div className="game game--replay">
      <header className="topbar">
        <span className="topbar__brand">振り返り</span>
        <span className="topbar__round">{roundLabel(r.wind, r.dealer, r.honba)}</span>
        <span className="topbar__info">
          供託{r.kyoutaku}・残{f.view.wallRemaining}
          <span className="topbar__dora" aria-label="ドラ表示牌">
            {f.view.doraIndicators.map((k, i) => (
              <Tile key={i} tile={{ id: -1 - i, kind: k, red: false }} size="mini" />
            ))}
          </span>
          <span className="topbar__date">{formatDate(game.startedAt)}</span>
        </span>
        <button
          type="button"
          className="btn btn--ghost"
          aria-pressed={openHands}
          title="他家の手牌を表向きにするか、伏せるか"
          onClick={() => setOpenHands((v) => !v)}
        >
          {openHands ? '手牌を伏せる' : '手牌を見る'}
        </button>
        {game.finishedAt === null && (
          <button type="button" className="btn btn--ghost" onClick={() => onResume(game)}>
            続きから
          </button>
        )}
        <button type="button" className="btn btn--ghost" onClick={onBack}>
          一覧
        </button>
      </header>

      <main className="table-area">
        <Board
          view={f.view}
          players={players}
          activeSeat={f.activeSeat}
          openHands={openHands ? { hands: f.hands, drawn: f.drawn } : undefined}
        />
        <div className="controls">
          <MyHand frame={f} record={record} />
          <div className="replay-bar" role="toolbar" aria-label="牌譜の操作">
            <div className="replay-bar__group">
              <IconButton icon="first" label="前の局" onClick={() => go(prevRound(frames, at))} disabled={at === 0} />
              <span className="replay-bar__label">{roundName}</span>
              <IconButton icon="last" label="次の局" onClick={() => go(nextRound(frames, at))} disabled={at === last} />
            </div>
            <div className="replay-bar__group">
              <IconButton icon="rew" label="1巡戻る" onClick={() => go(prevJunme(frames, at))} disabled={at === 0} />
              <span className="replay-bar__label">{f.junme}巡目</span>
              <IconButton icon="ff" label="1巡進む" onClick={() => go(nextJunme(frames, at))} disabled={at === last} />
            </div>
            <div className="replay-bar__group">
              <IconButton icon="back" label="1手戻る" onClick={() => go(Math.max(0, at - 1))} disabled={at === 0} />
              <IconButton
                icon={running ? 'pause' : 'play'}
                label={running ? '止める' : '再生'}
                onClick={() => setPlaying(!running)}
                disabled={at === last}
                primary
              />
              <IconButton icon="step" label="1手進む" onClick={() => go(Math.min(last, at + 1))} disabled={at === last} />
            </div>
            <div className="replay-bar__group">
              <IconButton icon="back" label="前の自分の判断" onClick={() => go(findFrame(frames, at, -1, isMine))} />
              <span className="replay-bar__label">判断</span>
              <IconButton icon="step" label="次の自分の判断" onClick={() => go(findFrame(frames, at, 1, isMine))} />
            </div>
          </div>
        </div>
      </main>

      <aside className="side">
        <section className="eval replay-side" aria-label="この場面の評価">
          <div className="eval__handle">
            <span className="eval__title">{record ? 'あなたの判断' : '場面'}</span>
            <span className="eval__summary">{describe(f, players)}</span>
          </div>
          <div className="eval__body">
            {record ? (
              <>
                <EvaluationDetail ev={record.evaluation} label={record.label} />
                <FlagEditor
                  key={flagKey(record.gameId, record.decisionId)}
                  gameId={record.gameId}
                  decisionId={record.decisionId}
                  flag={flag}
                  onChange={(nf) =>
                    setFlags((m) => {
                      const next = new Map(m)
                      const k = flagKey(record.gameId, record.decisionId)
                      if (nf) next.set(k, nf)
                      else next.delete(k)
                      return next
                    })
                  }
                />
              </>
            ) : f.result ? (
              <RoundResultLines frame={f} players={players} />
            ) : f.action === null ? (
              <GameSummary game={game} />
            ) : (
              <p className="eval__empty">自分が判断した場面で、その判断の点数と解説がここに出ます。下の「判断」の ▶ で次の判断へ進めます。</p>
            )}
            <div className="replay-side__jumps">
              <button type="button" className="btn btn--plain" onClick={() => go(findFrame(frames, at, -1, isMistake))}>
                ◀ 前の70点未満
              </button>
              <button type="button" className="btn btn--plain" onClick={() => go(findFrame(frames, at, 1, isMistake))}>
                次の70点未満 ▶
              </button>
            </div>
            <RoundDecisions frames={frames} at={at} byIndex={byIndex} flags={flags} onPick={go} />
          </div>
        </section>
      </aside>
    </div>
  )
}

/** 自分の手牌。自分の判断のコマでは、選んだ牌（黄色の枠）と最善の牌（枠線）に印を付ける */
function MyHand({ frame, record }: { frame: ReplayFrame; record: StoredEvaluation | null }) {
  const hand = frame.hands[0]
  const drawnId = frame.drawn?.seat === 0 ? frame.drawn.tileId : null
  const rest = hand.filter((t) => t.id !== drawnId).sort((a, b) => a.kind - b.kind || Number(b.red) - Number(a.red))
  const drawn = hand.find((t) => t.id === drawnId)
  const ordered = drawn ? [...rest, drawn] : rest
  const chosenId = record?.action.type === 'discard' ? record.action.tileId : -1
  const bestKind = record?.action.type === 'discard' ? record.evaluation.best?.kind : undefined
  const melds = frame.view.players[0].melds
  return (
    <div className="hand-row">
      <div className="hand" aria-label="自分の手牌">
        {ordered.map((t) => (
          <span key={t.id} className={drawn && t.id === drawn.id ? 'hand__drawn' : undefined}>
            <Tile tile={t} size="hand" selected={t.id === chosenId} highlight={t.kind === bestKind && t.id !== chosenId} />
          </span>
        ))}
      </div>
      {melds.length > 0 && (
        <div className="my-melds">
          <Melds melds={melds} owner={0} size="meld" />
        </div>
      )}
    </div>
  )
}

/** このコマの直後に起きることの説明（例：あなた 5萬を切る） */
function describe(f: ReplayFrame, players: PlayerInfo[]): string {
  const a: Action | null = f.action
  if (a === null) return f.gameEnded ? '対局終了' : '中断したところ'
  if (a.type === 'nextRound') return '局の終わり'
  const who = a.seat === 0 ? 'あなた' : players[a.seat].name
  const tileById = (id: number) => {
    const t = f.hands[a.seat].find((x) => x.id === id)
    return t ? tileLabel(t) : ''
  }
  const target = f.view.responseTo ? tileLabel(f.view.responseTo.tile) : ''
  switch (a.type) {
    case 'discard':
      return `${who}：${tileById(a.tileId)}を切る${a.riichi ? '（立直）' : ''}`
    case 'tsumo':
      return `${who}：ツモ`
    case 'ron':
      return `${who}：${target}でロン`
    case 'pon':
      return `${who}：${target}をポン`
    case 'chi':
      return `${who}：${target}をチー`
    case 'daiminkan':
      return `${who}：${target}をカン`
    case 'ankan':
      return `${who}：暗槓`
    case 'kakan':
      return `${who}：加槓`
    case 'kyuushu':
      return `${who}：九種九牌`
    case 'pass':
      return `${who}：${target}を見送る`
  }
}

/** 局の終わりのコマ：和了・流局と、点数の増減 */
function RoundResultLines({ frame, players }: { frame: ReplayFrame; players: PlayerInfo[] }) {
  const res = frame.result!
  const name = (s: Seat) => (s === 0 ? 'あなた' : players[s].name)
  return (
    <div className="replay-result">
      {res.type === 'agari' ? (
        res.wins.map((w, i) => (
          <p key={i}>
            <b>{name(w.seat)}</b> {w.from === null ? 'ツモ' : `ロン（${name(w.from)}から）`}　{w.value.han}翻{w.value.fu}符
          </p>
        ))
      ) : (
        <p>
          <b>{DRAW_REASONS[res.reason]}</b>
          {res.reason === 'exhaustive' && (
            <span className="muted">
              　聴牌：{res.tenpai.flatMap((t, s) => (t ? [name(s as Seat)] : [])).join('・') || 'なし'}
            </span>
          )}
        </p>
      )}
      <ul className="replay-result__deltas">
        {res.deltas.map((d, s) => (
          <li key={s} className={s === 0 ? 'is-me' : ''}>
            <span>{name(s as Seat)}</span>
            <b className={d > 0 ? 'tone--great' : d < 0 ? 'tone--poor' : 'muted'}>
              {d > 0 ? '+' : ''}
              {d.toLocaleString()}
            </b>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** 最後のコマ：順位と、判断の評価のまとめ */
function GameSummary({ game }: { game: GameRecord }) {
  const res = game.result
  return (
    <div className="replay-result">
      {res ? (
        <ol className="ranking ranking--compact">
          {[0, 1, 2, 3]
            .sort((a, b) => res.ranks[a] - res.ranks[b])
            .map((s) => (
              <li key={s} className={s === 0 ? 'is-me' : ''}>
                <span className="ranking__rank">{res.ranks[s] + 1}位</span>
                <span className="ranking__name">{SEAT_NAMES[s]}</span>
                <span className="ranking__points">{res.finalPoints[s].toLocaleString()}点</span>
              </li>
            ))}
        </ol>
      ) : (
        <p className="muted">ここで中断しています（{game.roundLabel}）。</p>
      )}
      <p>
        評価した判断 {game.summary.evaluated}回 ／ 平均{' '}
        <b>{game.summary.averageScore != null ? `${game.summary.averageScore.toFixed(1)}点` : '—'}</b>
      </p>
    </div>
  )
}

/** この局の自分の判断の一覧（押すとそのコマへ） */
function RoundDecisions({
  frames,
  at,
  byIndex,
  flags,
  onPick,
}: {
  frames: ReplayFrame[]
  at: number
  byIndex: Map<number, StoredEvaluation>
  flags: Map<string, FlagRecord>
  onPick: (i: number) => void
}) {
  const ri = frames[at].view.roundIndex
  const items = frames.flatMap((f, i) => {
    const rec = f.view.roundIndex === ri ? myDecision(f, byIndex) : null
    return rec ? [{ i, rec }] : []
  })
  if (items.length === 0) return null
  return (
    <div className="eval__history" aria-label="この局の自分の判断">
      {items.map(({ i, rec }) => {
        const s = rec.evaluation.score
        return (
          <button
            key={rec.decisionId}
            type="button"
            className={`chip chip--${s == null ? 'none' : scoreGrade(s).tone} ${i === at ? 'is-current' : ''}`}
            onClick={() => onPick(i)}
          >
            {flags.has(flagKey(rec.gameId, rec.decisionId)) && <span aria-label="要検証">⚑ </span>}
            {rec.label} {s ?? '—'}
          </button>
        )
      })}
    </div>
  )
}

type IconName = 'first' | 'last' | 'rew' | 'ff' | 'back' | 'step' | 'play' | 'pause'

/** 操作バーの記号（絵文字にならないよう SVG で描く） */
const ICON_PATHS: Record<IconName, string> = {
  first: 'M3 5h2.6v14H3zM14 5l-8 7 8 7zM22 5l-8 7 8 7z',
  last: 'M18.4 5H21v14h-2.6zM10 5l8 7-8 7zM2 5l8 7-8 7z',
  rew: 'M12 5l-9 7 9 7zM21 5l-9 7 9 7z',
  ff: 'M3 5l9 7-9 7zM12 5l9 7-9 7z',
  back: 'M16 5L5 12l11 7zM17.5 5H20v14h-2.5z',
  step: 'M8 5l11 7-11 7zM4 5h2.5v14H4z',
  play: 'M7 4l13 8-13 8z',
  pause: 'M6 5h4v14H6zM14 5h4v14h-4z',
}

function IconButton({
  icon,
  label,
  onClick,
  disabled,
  primary,
}: {
  icon: IconName
  label: string
  onClick: () => void
  disabled?: boolean
  primary?: boolean
}) {
  return (
    <button
      type="button"
      className={`replay-bar__btn ${primary ? 'is-primary' : ''}`}
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
    >
      <svg viewBox="0 0 24 24" aria-hidden>
        <path d={ICON_PATHS[icon]} />
      </svg>
    </button>
  )
}
