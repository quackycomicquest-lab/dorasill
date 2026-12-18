/**
 * 要検証の自動送信（docs/flags-workflow.md）
 *
 * 印をつけた・書き換えた・外した判断を、Google スプレッドシートの受け取り口（tools/flags-collector/Code.gs）へ送る。
 * テスターに「Mac へ送る」などの操作をしてもらわなくても、開発者の手元に集まるようにするため。
 *
 * - 送った印は、その時の updatedAt を端末に覚えておき（localStorage）、変わったものと外したものだけを送る
 * - 送れなかったとき（電波がないなど）は覚えないので、次の機会（起動・印の保存・オンラインに戻った時）に送り直す
 * - 端末はランダムな番号で見分ける。名前などの個人情報は送らない
 * - 設定の「要検証を開発者に送る」を切ると送らない
 */
import { EVALUATOR_VERSION } from '../engine/evaluator/types'
import { flagKey, getEvaluation, listFlags, type FlagRecord, type StoredEvaluation } from '../storage/db'
import { COLLECT_URL } from './config'

const DEVICE_KEY = 'mahjong-analyst:device'
const SENT_KEY = 'mahjong-analyst:flags-sent'
const SETTINGS_KEY = 'mahjong-analyst:settings'
/** 1回に送る件数（受け取り口の上限 50 より少なく） */
const BATCH = 20

/** 送った印：判断（gameId:decisionId）→ 送った時の updatedAt */
export type SentMap = Record<string, string>

export interface SyncItem {
  key: string
  deleted?: true
  flag?: FlagRecord
  record?: StoredEvaluation | null
}

/** 送るもの：まだ送っていない・送った後に書き換えた印と、送った後に外した印 */
export function pendingChanges(flags: FlagRecord[], sent: SentMap): { changed: FlagRecord[]; removed: string[] } {
  const keys = new Set(flags.map((f) => flagKey(f.gameId, f.decisionId)))
  return {
    changed: flags.filter((f) => sent[flagKey(f.gameId, f.decisionId)] !== f.updatedAt),
    removed: Object.keys(sent).filter((k) => !keys.has(k)),
  }
}

/** 送れた分を「送った」に反映する（外した印は覚えている一覧から消す） */
export function markSent(sent: SentMap, items: SyncItem[]): SentMap {
  const next = { ...sent }
  for (const it of items) {
    if (it.deleted) delete next[it.key]
    else if (it.flag) next[it.key] = it.flag.updatedAt
  }
  return next
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

/** 送る設定になっているか（受け取り口があり、設定で切っていない） */
export function flagSyncEnabled(): boolean {
  return COLLECT_URL !== null && readJson<{ sendFlags?: boolean }>(SETTINGS_KEY, {}).sendFlags !== false
}

/** この端末の番号（初めて使うときに作る） */
export function deviceId(): string {
  let id = localStorage.getItem(DEVICE_KEY)
  if (!id) {
    id = crypto.randomUUID()
    localStorage.setItem(DEVICE_KEY, id)
  }
  return id
}

let running: Promise<number> | null = null

/** 送るべき印をすべて送る。送れた件数を返す（送らない設定・失敗のときは 0） */
export function syncFlags(): Promise<number> {
  if (!flagSyncEnabled()) return Promise.resolve(0)
  // 同時に2回走らせない（同じ印を二重に送らないように）
  running ??= run().finally(() => {
    running = null
  })
  return running
}

async function run(): Promise<number> {
  const url = COLLECT_URL!
  const { changed, removed } = pendingChanges(await listFlags(), readJson<SentMap>(SENT_KEY, {}))
  const items: SyncItem[] = [
    ...(await Promise.all(
      changed.map(async (flag) => ({
        key: flagKey(flag.gameId, flag.decisionId),
        flag,
        record: (await getEvaluation(flag.gameId, flag.decisionId)) ?? null,
      })),
    )),
    ...removed.map((key): SyncItem => ({ key, deleted: true })),
  ]
  let count = 0
  for (let i = 0; i < items.length; i += BATCH) {
    const batch = items.slice(i, i + BATCH)
    try {
      // text/plain にすると、ブラウザが事前の確認（CORS の preflight）をしないので、Apps Script でも受け取れる
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ kind: 'mahjong-analyst/flags-sync', device: deviceId(), engineVersion: EVALUATOR_VERSION, items: batch }),
      })
      const body = (await res.json()) as { ok?: boolean }
      if (!res.ok || !body.ok) break
    } catch {
      break // 電波がないなど。次の機会に送り直す
    }
    localStorage.setItem(SENT_KEY, JSON.stringify(markSent(readJson<SentMap>(SENT_KEY, {}), batch)))
    count += batch.length
  }
  return count
}

let timer: ReturnType<typeof setTimeout> | undefined

/** 少し待ってから送る（印の理由・メモを続けて書き換えている間は送らない） */
export function scheduleFlagSync(delayMs = 2000): void {
  clearTimeout(timer)
  timer = setTimeout(() => void syncFlags(), delayMs)
}

/** アプリの起動時に1回：残っている印を送り、オンラインに戻ったときにも送る */
export function startFlagSync(): void {
  if (typeof window === 'undefined') return
  scheduleFlagSync(3000)
  window.addEventListener('online', () => scheduleFlagSync(1000))
}
