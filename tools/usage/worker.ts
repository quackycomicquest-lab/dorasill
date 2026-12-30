/**
 * 利用者数の受け口（Cloudflare Workers ＋ D1）。src/usage/usage.ts が送る札を確かめ、集計表の人数を1つ足す。
 * 送り主を表すもの（IP アドレス・ブラウザの種類など）は保存しない。読み出す入り口はなく、集計は report.ts で見る。
 */
import { MAX_GAMES, type UsagePing } from '../../src/usage/usage.ts'

const APP_ORIGIN = 'https://dorasill.plotduck.com'
/** 計測を始めた日。これより前に使い始めた人はいない */
const START_DAY = '2026-12-30'
const DAY_MS = 86_400_000

interface Env {
  DB: { prepare(sql: string): { bind(...values: unknown[]): { run(): Promise<unknown> } } }
  /** 同じ相手からの連続の送信を断る係（IP は数えるためだけに使い、残さない） */
  LIMIT: { limit(o: { key: string }): Promise<{ success: boolean }> }
}

const isDay = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v)

/** 受け取った文字を札として読む。形や日付がおかしければ null */
export function parsePing(text: string, now: number): UsagePing | null {
  let p: Partial<Record<keyof UsagePing, unknown>> | null
  try {
    p = JSON.parse(text)
  } catch {
    return null
  }
  if (typeof p !== 'object' || p === null) return null
  const { day, first, newInWeek, newInMonth, games, os, via } = p
  if (!isDay(day) || !isDay(first) || first > day || first < START_DAY) return null
  // 端末の日付は国によって1日ずれる。それ以上ずれているものは受け取らない
  if (Math.abs(Date.parse(day) - now) > 2 * DAY_MS) return null
  if (typeof newInWeek !== 'boolean' || typeof newInMonth !== 'boolean') return null
  if (typeof games !== 'number' || !Number.isInteger(games) || games < 0 || games > MAX_GAMES) return null
  if (os !== 'ios' && os !== 'android' && os !== 'pc') return null
  if (via !== 'home' && via !== 'browser') return null
  return { day, first, newInWeek, newInMonth, games, os, via }
}

const ADD = `INSERT INTO daily (day, first, os, via, users, week_new, month_new, games) VALUES (?1, ?2, ?3, ?4, 1, ?5, ?6, ?7)
ON CONFLICT (day, first, os, via) DO UPDATE SET
  users = users + 1, week_new = week_new + excluded.week_new, month_new = month_new + excluded.month_new, games = games + excluded.games`

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const reply = (status: number) => new Response(null, { status, headers: { 'Access-Control-Allow-Origin': APP_ORIGIN } })
    if (req.method !== 'POST') return reply(405)
    if (req.headers.get('Origin') !== APP_ORIGIN) return reply(403)
    if (!(await env.LIMIT.limit({ key: req.headers.get('CF-Connecting-IP') ?? '' })).success) return reply(429)
    const text = await req.text()
    const p = text.length <= 400 ? parsePing(text, Date.now()) : null
    if (!p) return reply(400)
    await env.DB.prepare(ADD).bind(p.day, p.first, p.os, p.via, Number(p.newInWeek), Number(p.newInMonth), p.games).run()
    return reply(204)
  },
}
