/**
 * 記録の書き出しと読み込み（機種変更や、ブラウザ版から iPhone のアプリへの引っ越しに使う）
 *
 * ファイルの形：1行に1件の JSON を並べ、gzip で圧縮したもの（東南戦1回で約1MBが約0.1MBになる）
 *   {"app":"dorasill","kind":"records","format":1,"exportedAt":"…"}
 *   {"s":"games","v":{…}}          ← s はストアの名前、v は1件
 *   {"end":{"games":12,…}}         ← 最後の行に件数。ファイルが途中で切れていないかを確かめる
 *
 * - 圧縮できない古い端末では、そのまま書き出す。読むときは中身の先頭で見分ける
 *   （Mac の Safari のように、受け取った gzip を勝手に開くブラウザもある）
 * - 読み込みは、今の記録に足す。同じ対局が両方にあれば片方を残す（fileWins）
 * - 設定・購入コードは localStorage にあるので入らない
 */
import type { ReviewItem } from '../engine/coach/review'
import { openDb, request, STORES, type FlagRecord, type GameRecord, type QuizRecord, type StoredEvaluation, type StoreName } from './db'

/** ファイルの形の番号。前のアプリで読めなくなる変え方をしたら増やす */
const FORMAT = 1
/** 一度に読み出す件数（評価は1件約8KB。全部を一度に文字列にしない） */
const BATCH = 200

export interface Records {
  games: GameRecord[]
  evaluations: StoredEvaluation[]
  reviews: ReviewItem[]
  quizzes: QuizRecord[]
  flags: FlagRecord[]
}

export type Counts = Record<StoreName, number>

const zero = (): Counts => ({ games: 0, evaluations: 0, reviews: 0, quizzes: 0, flags: 0 })

// ------------------------------------------------------------------ 書き出し

/** ストアの中身を、少しずつ順に読む */
async function* rowsOf(name: StoreName): AsyncGenerator<unknown> {
  const db = await openDb()
  let after: IDBKeyRange | undefined
  for (;;) {
    const s = db.transaction(name, 'readonly').objectStore(name)
    const [rows, keys] = await Promise.all([request(s.getAll(after, BATCH)), request(s.getAllKeys(after, BATCH))])
    yield* rows
    if (rows.length < BATCH) return
    after = IDBKeyRange.lowerBound(keys[keys.length - 1], true)
  }
}

async function* linesOf(now: Date, counts: Counts): AsyncGenerator<string> {
  yield JSON.stringify({ app: 'dorasill', kind: 'records', format: FORMAT, exportedAt: now.toISOString() })
  for (const s of STORES) {
    for await (const v of rowsOf(s)) {
      counts[s]++
      yield JSON.stringify({ s, v })
    }
  }
  yield JSON.stringify({ end: counts })
}

const pad = (n: number) => String(n).padStart(2, '0')

/** 端末のすべての記録を、1つのファイルにする */
export async function exportRecords(now = new Date()): Promise<{ file: File; counts: Counts }> {
  const counts = zero()
  const day = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
  const encoder = new TextEncoder()
  if (typeof CompressionStream === 'undefined') {
    const parts: BlobPart[] = []
    for await (const line of linesOf(now, counts)) parts.push(encoder.encode(`${line}\n`))
    return { file: new File(parts, `dorasill-${day}.json`, { type: 'application/json' }), counts }
  }
  const gzip = new CompressionStream('gzip')
  const packed = new Response(gzip.readable).blob()
  const writer = gzip.writable.getWriter()
  try {
    for await (const line of linesOf(now, counts)) await writer.write(encoder.encode(`${line}\n`))
    await writer.close()
  } catch (e) {
    packed.catch(() => {})
    writer.abort(e).catch(() => {})
    throw e
  }
  return { file: new File([await packed], `dorasill-${day}.json.gz`, { type: 'application/gzip' }), counts }
}

// ------------------------------------------------------------------ 読み込み

const isText = (v: unknown): v is string => typeof v === 'string'
const isNumber = (v: unknown): v is number => typeof v === 'number'
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isDecision = (v: Record<string, unknown>) => isText(v.gameId) && isNumber(v.decisionId)

/** 1件ごとの確かめ。画面が前提にしている項目が欠けたものは入れない */
const VALID: Record<StoreName, (v: Record<string, unknown>) => boolean> = {
  games: (v) =>
    isText(v.id) &&
    isText(v.startedAt) &&
    isText(v.updatedAt) &&
    (v.finishedAt === null || isText(v.finishedAt)) &&
    isNumber(v.seed) &&
    Array.isArray(v.actions) &&
    Array.isArray(v.playerNames) &&
    isObject(v.settings) &&
    isObject(v.summary) &&
    isNumber(v.summary.evaluated),
  evaluations: (v) => isDecision(v) && isObject(v.snapshot) && isObject(v.action) && isObject(v.evaluation),
  reviews: (v) => isDecision(v) && isText(v.dueAt) && isText(v.addedAt),
  quizzes: (v) => isText(v.id) && isText(v.gameId),
  flags: (v) => isDecision(v) && isText(v.createdAt) && isText(v.updatedAt),
}

const NOT_OURS = 'DORASILL の記録のファイルではありません。'
const BROKEN = 'ファイルが途中で切れているか、壊れています。もう一度書き出してください。'

function parse(line: string, otherwise: string): Record<string, unknown> {
  try {
    const v: unknown = JSON.parse(line)
    if (isObject(v)) return v
  } catch {
    /* 下でまとめて断る */
  }
  throw new Error(otherwise)
}

async function* readLines(file: Blob): AsyncGenerator<string> {
  const head = new Uint8Array(await file.slice(0, 2).arrayBuffer())
  let bytes: ReadableStream<BufferSource> = file.stream()
  if (head[0] === 0x1f && head[1] === 0x8b) {
    if (typeof DecompressionStream === 'undefined') throw new Error('この端末では開けません。OS を新しくしてから、もう一度お試しください。')
    bytes = bytes.pipeThrough(new DecompressionStream('gzip'))
  }
  const reader = bytes.getReader()
  const decoder = new TextDecoder()
  let rest = ''
  for (;;) {
    const { done, value } = await reader.read().catch(() => {
      throw new Error(BROKEN)
    })
    rest += done ? decoder.decode() : decoder.decode(value, { stream: true })
    const lines = rest.split('\n')
    rest = lines.pop()!
    yield* lines
    if (done) break
  }
  if (rest) yield rest
}

/** ファイルを読んで中身を確かめる。まだ保存はしない */
export async function readRecordsFile(file: Blob): Promise<Records> {
  const records: Records = { games: [], evaluations: [], reviews: [], quizzes: [], flags: [] }
  let started = false
  let end: unknown
  for await (const line of readLines(file)) {
    if (!started) {
      const head = parse(line, NOT_OURS)
      if (head.app !== 'dorasill' || head.kind !== 'records' || !isNumber(head.format)) throw new Error(NOT_OURS)
      if (head.format > FORMAT) throw new Error('新しい版の DORASILL で書き出されたファイルです。こちらのアプリを新しくしてから読み込んでください。')
      started = true
      continue
    }
    const row = parse(line, BROKEN)
    if ('end' in row) {
      end = row.end
      break
    }
    const name = STORES.find((s) => s === row.s)
    if (!name || !isObject(row.v) || !VALID[name](row.v)) throw new Error(BROKEN)
    ;(records[name] as unknown[]).push(row.v)
  }
  if (!started) throw new Error(NOT_OURS)
  if (!isObject(end) || STORES.some((s) => (end as Record<string, unknown>)[s] !== records[s].length)) throw new Error(BROKEN)
  return records
}

/** 同じ対局が両方にあるとき、ファイルのほうを採るか。打ち終えたほうを先に、同じなら新しいほうを残す（段位が下がらないように） */
export function fileWins(mine: GameRecord, theirs: GameRecord): boolean {
  if ((mine.finishedAt === null) !== (theirs.finishedAt === null)) return theirs.finishedAt !== null
  return theirs.updatedAt > mine.updatedAt
}

/** 読み込むと増える対局と、中身が新しくなる対局の数 */
export function compareGames(mine: readonly GameRecord[], theirs: readonly GameRecord[]): { added: number; updated: number } {
  const byId = new Map(mine.map((g) => [g.id, g]))
  const known = theirs.filter((g) => byId.has(g.id))
  return { added: theirs.length - known.length, updated: known.filter((g) => fileWins(byId.get(g.id)!, g)).length }
}

const lastTouched = (r: ReviewItem) => r.lastReviewedAt ?? r.addedAt

/** 今の記録に足す。1つの取引で行い、途中で失敗したら何も変わらない */
export async function importRecords(records: Records): Promise<void> {
  const db = await openDb()
  const tx = db.transaction(STORES, 'readwrite')
  const done = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error ?? new Error('保存できませんでした'))
  })
  try {
    const at = (name: StoreName) => tx.objectStore(name)
    const all = <T>(name: StoreName) => request(at(name).getAll()) as Promise<T[]>
    const key = (r: { gameId: string; decisionId: number }) => `${r.gameId}:${r.decisionId}`

    const mine = new Map((await all<GameRecord>('games')).map((g) => [g.id, g]))
    const taken = records.games.filter((g) => !mine.has(g.id) || fileWins(mine.get(g.id)!, g))
    const takenIds = new Set(taken.map((g) => g.id))

    // 評価は対局とひとそろい。採った対局のぶんは丸ごと入れ替える（別々に続きを打った対局の評価が混ざらないように）
    const evaluated = new Set<string>()
    for (const k of (await request(at('evaluations').getAllKeys())) as [string, number][]) {
      if (takenIds.has(k[0])) at('evaluations').delete(k)
      else evaluated.add(`${k[0]}:${k[1]}`)
    }
    for (const g of taken) at('games').put(g)
    for (const e of records.evaluations) {
      if (!takenIds.has(e.gameId)) continue
      at('evaluations').put(e)
      evaluated.add(key(e))
    }

    // 復習と印は、評価が残っているものだけを、後から触ったほうで残す
    const merge = async <T extends { gameId: string; decisionId: number }>(name: 'reviews' | 'flags', theirs: T[], touched: (r: T) => string) => {
      const kept = new Map<string, T>()
      for (const r of await all<T>(name)) {
        if (takenIds.has(r.gameId) && !evaluated.has(key(r))) at(name).delete([r.gameId, r.decisionId])
        else kept.set(key(r), r)
      }
      for (const r of theirs) {
        const old = kept.get(key(r))
        if (evaluated.has(key(r)) && (!old || touched(r) > touched(old))) at(name).put(r)
      }
    }
    await merge('reviews', records.reviews, lastTouched)
    await merge('flags', records.flags, (f) => f.updatedAt)

    const answered = new Set(await request(at('quizzes').getAllKeys()))
    for (const q of records.quizzes) if (!answered.has(q.id)) at('quizzes').put(q)
  } catch (e) {
    done.catch(() => {})
    try {
      tx.abort()
    } catch {
      /* すでに止まっている */
    }
    throw e
  }
  await done
}
