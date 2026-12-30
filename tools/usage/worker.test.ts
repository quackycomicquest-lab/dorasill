import { describe, expect, it } from 'vitest'
import { buildPing } from '../../src/usage/usage'
import worker, { parsePing } from './worker'

const now = Date.parse('2027-01-08T03:00:00Z')
const good = { day: '2027-01-08', first: '2027-01-01', newInWeek: false, newInMonth: false, games: 3, os: 'ios', via: 'home' }

function env(success = true) {
  const rows: unknown[][] = []
  const e = { DB: { prepare: () => ({ bind: (...v: unknown[]) => ({ run: async () => rows.push(v) }) }) }, LIMIT: { limit: async () => ({ success }) } }
  return { e, rows }
}
const post = (body: string, origin = 'https://dorasill.plotduck.com') => new Request('https://usage.test/', { method: 'POST', headers: { Origin: origin }, body })

describe('利用者数の受け口', () => {
  it('アプリが作る札をそのまま受け取れる', () => {
    const ping = buildPing(null, [], new Date(now), { os: 'android', via: 'browser' })
    expect(parsePing(JSON.stringify(ping), now)).toEqual(ping)
  })
  it.each([
    ['壊れた文字', '{'],
    ['null', 'null'],
    ['ない日付', { ...good, day: '2027-02-31' }],
    ['遠い日付', { ...good, day: '2027-01-20' }],
    ['使い始めが未来', { ...good, first: '2027-01-09' }],
    ['計測より前', { ...good, first: '2026-01-01' }],
    ['対局数が多すぎ', { ...good, games: 201 }],
    ['対局数が小数', { ...good, games: 1.5 }],
    ['知らない端末', { ...good, os: 'x' }],
    ['真偽が文字', { ...good, newInWeek: 'true' }],
  ])('%s は断る', (_name, v) => {
    expect(parsePing(typeof v === 'string' ? v : JSON.stringify(v), now)).toBeNull()
  })
  it('余分な項目は捨てる', () => {
    expect(parsePing(JSON.stringify({ ...good, name: 'x' }), now)).toEqual(good)
  })
  it('よそのページ・連続の送信・長すぎる本文は、表に足さない', async () => {
    const { e, rows } = env()
    expect((await worker.fetch(post('{}', 'https://example.com'), e)).status).toBe(403)
    expect((await worker.fetch(post('x'.repeat(401)), e)).status).toBe(400)
    expect((await worker.fetch(new Request('https://usage.test/'), e)).status).toBe(405)
    expect((await worker.fetch(post('{}'), env(false).e)).status).toBe(429)
    expect(rows).toHaveLength(0)
  })
  it('正しい札は1行ぶん足す', async () => {
    const { e, rows } = env()
    const day = new Date().toISOString().slice(0, 10)
    expect((await worker.fetch(post(JSON.stringify({ ...good, day, first: day, newInWeek: true })), e)).status).toBe(204)
    expect(rows).toEqual([[day, day, 'ios', 'home', 1, 0, 3]])
  })
})
