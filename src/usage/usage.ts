/**
 * 利用者数の計測（tools/usage/README.md）
 *
 * 何人が使い、続いているかを、1人ずつ見分けずに数える。アプリを開いた日に1回だけ、次の「数えるための札」を送る。
 * - 今日の日付と、初めて送った日（受け口は、同じ組み合わせの人数を足すだけ）
 * - 今週・今月に入って初めてか（1週間・1か月の人数を、同じ人を二重に数えずに出すため）
 * - 前に送ってから打った対局の数、端末の種類、ホーム画面から開いたか
 *
 * 端末を見分ける番号・牌譜・成績は送らない。設定の「利用状況を送る」を切ると、何も送らない。
 */
import { SITE_URL } from '../site/config'
import { listGames, type GameRecord } from '../storage/db'
import { USAGE_URL } from './config'

const STATE_KEY = 'dorasill:usage'
const SETTINGS_KEY = 'mahjong-analyst:settings'
/** 1回に送る対局数の上限（受け口も、これより多いものは受け取らない） */
export const MAX_GAMES = 200

export type Os = 'ios' | 'android' | 'pc'
export type Via = 'home' | 'browser'

/** 端末に覚えておくこと。送れたときだけ書き換える */
export interface UsageState {
  /** 初めて送れた日（YYYY-MM-DD） */
  first: string
  /** 最後に送れた日 */
  last: string
  /** 最後に送れた時刻（ISO）。次に送る対局数を数える起点 */
  at: string
}

/** 送る札 */
export interface UsagePing {
  day: string
  first: string
  newInWeek: boolean
  newInMonth: boolean
  games: number
  os: Os
  via: Via
}

const pad = (n: number) => String(n).padStart(2, '0')

/** 端末の時計での日付（YYYY-MM-DD） */
export const localDay = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/** その日を含む週の月曜日 */
export function mondayOf(day: string): string {
  const d = new Date(`${day}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7))
  return d.toISOString().slice(0, 10)
}

/** 今日送る札。今日の分を送り終えていれば null（時計が戻ったときも、二重に数えないよう送らない） */
export function buildPing(
  state: UsageState | null,
  games: Pick<GameRecord, 'startedAt' | 'summary'>[],
  now: Date,
  device: { os: Os; via: Via },
): UsagePing | null {
  const day = localDay(now)
  if (state && state.last >= day) return null
  return {
    day,
    first: state?.first ?? day,
    newInWeek: !state || mondayOf(state.last) !== mondayOf(day),
    newInMonth: !state || state.last.slice(0, 7) !== day.slice(0, 7),
    // 1打も評価されていない対局（開いてすぐやめたもの）は数えない
    games: state ? Math.min(MAX_GAMES, games.filter((g) => g.startedAt > state.at && g.summary.evaluated > 0).length) : 0,
    ...device,
  }
}

export function detectOs(ua: string, touchPoints: number): Os {
  if (/Android/i.test(ua)) return 'android'
  // iPad の Safari は Mac と名乗るので、指で触れるかどうかで見分ける
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && touchPoints > 1)) return 'ios'
  return 'pc'
}

function readJson<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null
  } catch {
    return null
  }
}

/** 送ってよいか：公開しているアドレスで人が開いていて、設定で切っていないとき（開発中と、自動操作のブラウザは数えない） */
function enabled(): boolean {
  return (
    USAGE_URL !== null &&
    location.origin === new URL(SITE_URL).origin &&
    !navigator.webdriver &&
    readJson<{ sendUsage?: boolean }>(SETTINGS_KEY)?.sendUsage !== false
  )
}

let running = false

/** 今日の分をまだ送っていなければ送る。失敗したら覚えないので、次に開いたときに送り直す */
export async function sendUsage(): Promise<void> {
  if (running || !enabled()) return
  running = true
  try {
    const now = new Date()
    const via: Via = window.matchMedia('(display-mode: standalone)').matches ? 'home' : 'browser'
    const state = readJson<UsageState>(STATE_KEY)
    const ping = buildPing(state, await listGames(), now, { os: detectOs(navigator.userAgent, navigator.maxTouchPoints), via })
    if (!ping) return
    // 文字列の本文は text/plain で送られ、ブラウザの事前確認（CORS の preflight）が要らない
    const res = await fetch(USAGE_URL!, { method: 'POST', body: JSON.stringify(ping), credentials: 'omit', referrerPolicy: 'no-referrer' })
    if (!res.ok) return
    const next: UsageState = { first: ping.first, last: ping.day, at: now.toISOString() }
    localStorage.setItem(STATE_KEY, JSON.stringify(next))
  } catch {
    // 電波がない・保存できないなど。数えられないだけで、対局には影響しない
  } finally {
    running = false
  }
}

/** アプリの起動時に1回。開いたまま日をまたいだ場合に備え、画面に戻ったときにも確かめる */
export function startUsage(): void {
  setTimeout(() => void sendUsage(), 4000)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void sendUsage()
  })
}
