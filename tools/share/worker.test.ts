import { describe, expect, it } from 'vitest'
import { UPLOAD_MAX } from '../../src/share/upload'
import worker, { isCard, jpegSize } from './worker'

const APP = 'https://dorasill.plotduck.com'
/** 大きさの情報だけが正しい、にせの JPEG（base64） */
function fake(w: number, h: number, bytes = 1500): string {
  const b = new Uint8Array(bytes)
  b.set([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 17, 8, h >> 8, h & 255, w >> 8, w & 255])
  return btoa(String.fromCharCode(...b))
}
const card = fake(1200, 630)

/** 表の代わり。INSERT と SELECT だけに答える */
function env({ allow = true, full = false } = {}) {
  const rows = new Map<string, { kind: string; jpeg: string }>()
  const prepare = (sql: string) => {
    let args: unknown[] = []
    const s = {
      sql,
      bind: (...v: unknown[]) => ((args = v), s),
      first: async <T,>() => (rows.get(args[0] as string) ?? null) as T | null,
      run: () => {
        if (!sql.startsWith('INSERT')) return { meta: { changes: 0 } }
        if (full) return { meta: { changes: 0 } }
        rows.set(args[0] as string, { kind: args[1] as string, jpeg: args[3] as string })
        return { meta: { changes: 1 } }
      },
    }
    return s
  }
  const e = { APP_ORIGIN: APP, DB: { prepare, batch: async (l: unknown[]) => (l as { run(): { meta: { changes: number } } }[]).map((s) => s.run()) }, LIMIT: { limit: async () => ({ success: allow }) } }
  return { e, rows }
}
const post = (body: string, kind = 'challenge', origin = APP) => new Request(`https://share.test/?kind=${kind}`, { method: 'POST', headers: { Origin: origin }, body })
const get = (path: string) => new Request(`https://share.test${path}`)

describe('シェアした画像の置き場', () => {
  it('預けた画像のページに、X が読む大きな画像の指定が入り、画像も返る', async () => {
    const { e } = env()
    const res = await worker.fetch(post(card), e)
    expect(res.status).toBe(201)
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(APP)
    const url = await res.text()
    expect(url).toMatch(/^https:\/\/share\.test\/[\w-]{12}$/)
    const html = await (await worker.fetch(new Request(url), e)).text()
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image">')
    expect(html).toContain(`<meta name="twitter:image" content="${url}.jpg">`)
    expect(html).toContain(`<a class="go" href="${APP}/">`)
    const img = await worker.fetch(new Request(`${url}.jpg`), e)
    expect(img.headers.get('Content-Type')).toBe('image/jpeg')
    expect(jpegSize(new Uint8Array(await img.arrayBuffer()))).toEqual([1200, 630])
  })
  it('アプリが作る形と違うものは断る', () => {
    expect(isCard(card)).toBe(true)
    expect(isCard(fake(630, 1200))).toBe(false)
    expect(isCard(btoa('<script>alert(1)</script>'.repeat(60)))).toBe(false)
    expect(isCard(`${card.slice(0, -4)}<b>=`)).toBe(false)
    expect(isCard('A'.repeat(UPLOAD_MAX + 4))).toBe(false)
    expect(isCard('')).toBe(false)
  })
  it('よそのページ・連続の送信・知らない種類・1日の上限は、保存しない', async () => {
    const { e, rows } = env()
    expect((await worker.fetch(post(card, 'challenge', 'https://example.com'), e)).status).toBe(403)
    expect((await worker.fetch(post(card, 'toString'), e)).status).toBe(400)
    expect((await worker.fetch(post('x'), e)).status).toBe(400)
    expect((await worker.fetch(post(card), env({ allow: false }).e)).status).toBe(429)
    expect((await worker.fetch(post(card), env({ full: true }).e)).status).toBe(429)
    expect(rows.size).toBe(0)
  })
  it('消えた画像やおかしなアドレスでは、アプリへの案内を出す', async () => {
    const { e } = env()
    for (const p of ['/abcdefghijkl', '/abcdefghijkl.jpg', '/x', '/../a']) {
      const res = await worker.fetch(get(p), e)
      expect(res.status).toBe(404)
      expect(await res.text()).toContain('DORASILL を開く')
    }
    expect((await worker.fetch(get('/'), e)).headers.get('Location')).toBe(`${APP}/`)
  })
})
