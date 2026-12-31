/**
 * シェアした画像の置き場（Cloudflare Workers ＋ D1）。src/share/upload.ts が送る画像を預かり、X が画像を読めるページを出す。
 *
 * - POST /?kind=種類 … 画像（JPEG の base64）を預かり、ページのアドレスを返す
 * - GET /番号 … 画像を大きく出し、アプリへ案内するページ。X はこのページを読んで、投稿に画像を付ける
 * - GET /番号.jpg … 画像
 *
 * 送り主を表すもの（IP アドレスなど）は保存しない。利用者が書いた文字も受け取らない（ページの文は、ここに書いたものだけ）。
 */
import { UPLOAD_H, UPLOAD_MAX, UPLOAD_W, type ShareKind } from '../../src/share/upload.ts'

/** 残す枚数。これより古いものから消す（無料枠の1つのデータベース 500MB に収める） */
const KEEP = 1500
/** 1日に預かる枚数の上限（いたずらで、ほかの人の画像が押し出されないように） */
const PER_DAY = 300

interface Statement {
  bind(...values: unknown[]): Statement
  first<T>(): Promise<T | null>
}
interface Env {
  /** 送ってよいアプリのアドレス */
  APP_ORIGIN: string
  DB: { prepare(sql: string): Statement; batch(s: Statement[]): Promise<{ meta: { changes: number } }[]> }
  /** 同じ相手からの連続の送信を断る係（IP は数えるためだけに使い、残さない） */
  LIMIT: { limit(o: { key: string }): Promise<{ success: boolean }> }
}

const PAGES: Record<ShareKind, { title: string; lead: string; button: string }> = {
  challenge: { title: 'DORASILLチャレンジ', lead: 'あなたなら、この場面でどうする？', button: '自分も打ってみる' },
  result: { title: '対局の結果', lead: 'DORASILL で打った対局の結果です。', button: '自分も打ってみる' },
  rank: { title: '段位', lead: 'よい判断で打ち切るほど、早く上がる段位です。', button: '自分も始める' },
}
const isKind = (v: string | null): v is ShareKind => v !== null && Object.hasOwn(PAGES, v)

/** JPEG の大きさを読む。JPEG でなければ null */
export function jpegSize(b: Uint8Array): [w: number, h: number] | null {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null
  let i = 2
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null
    const marker = b[i + 1]
    // SOF（画像の大きさが書かれた区切り）。C4・C8・CC は別の意味
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return [(b[i + 7] << 8) | b[i + 8], (b[i + 5] << 8) | b[i + 6]]
    }
    i += 2 + ((b[i + 2] << 8) | b[i + 3])
  }
  return null
}

const decode = (base64: string) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))

/** アプリが作る画像の形か（文字の種類・長さ・JPEG・決まった大きさ） */
export function isCard(text: string): boolean {
  if (text.length < 1000 || text.length > UPLOAD_MAX || text.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(text)) return false
  const size = jpegSize(decode(text))
  return size?.[0] === UPLOAD_W && size[1] === UPLOAD_H
}

const newId = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(9)))).replace(/\+/g, '-').replace(/\//g, '_')

const STYLE = `body{margin:0;background:#f5f6f3;color:#20251f;font-family:"Hiragino Sans","Noto Sans JP","Yu Gothic",Meiryo,sans-serif;line-height:1.7}
main{max-width:960px;margin:0 auto;padding:16px;text-align:center}
h1{font-size:22px;margin:8px 0 0}p{margin:4px 0 16px}
img{display:block;width:100%;height:auto;border:1px solid #e2e5df;box-sizing:border-box}
.go{display:inline-block;margin:20px 0 8px;padding:12px 32px;background:#f5c842;color:#20251f;font-weight:700;text-decoration:none}
small{color:#68736b}`

function page(app: string, body: string, head = ''): string {
  return `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
${head}<style>${STYLE}</style>
</head>
<body><main>
${body}
<p><small>DORASILL：自分で考えて打ち、打牌のあとに答え合わせを受ける、無料の麻雀トレーニング<br><a href="${app}/pages/about.html">運営・問い合わせ</a></small></p>
</main></body>
</html>`
}

function cardPage(app: string, url: string, kind: ShareKind): string {
  const { title, lead, button } = PAGES[kind]
  // twitter:title は画像の左下に重なって出ることがあるので、いちばん短くする
  return page(
    app,
    `<h1>${title}</h1>
<p>${lead}</p>
<img src="${url}.jpg" alt="シェアされた画像" width="${UPLOAD_W}" height="${UPLOAD_H}">
<a class="go" href="${app}/">${button}</a>`,
    `<title>${title}｜DORASILL</title>
<meta name="description" content="${lead}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:site" content="@plotduck">
<meta name="twitter:title" content="DORASILL">
<meta name="twitter:description" content="${lead}">
<meta name="twitter:image" content="${url}.jpg">
<meta property="og:type" content="website">
<meta property="og:site_name" content="DORASILL">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${lead}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${url}.jpg">
<meta property="og:image:width" content="${UPLOAD_W}">
<meta property="og:image:height" content="${UPLOAD_H}">
`,
  )
}

const SAFE = { 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'" }
const html = (text: string, status = 200) =>
  new Response(text, { status, headers: { ...SAFE, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': status === 200 ? 'public, max-age=3600' : 'no-store' } })

async function receive(req: Request, env: Env, url: URL): Promise<Response> {
  const reply = (status: number, text: string | null = null) => new Response(text, { status, headers: { 'Access-Control-Allow-Origin': env.APP_ORIGIN } })
  if (req.headers.get('Origin') !== env.APP_ORIGIN) return reply(403)
  if (!(await env.LIMIT.limit({ key: req.headers.get('CF-Connecting-IP') ?? '' })).success) return reply(429)
  const kind = url.searchParams.get('kind')
  // 大きすぎるものは、読み込む前に断る
  if (!isKind(kind) || Number(req.headers.get('Content-Length') ?? 0) > UPLOAD_MAX) return reply(400)
  const jpeg = await req.text()
  if (!isCard(jpeg)) return reply(400)
  const id = newId()
  const day = new Date().toISOString().slice(0, 10)
  const [added] = await env.DB.batch([
    env.DB.prepare('INSERT INTO images (id, kind, day, jpeg) SELECT ?1, ?2, ?3, ?4 WHERE (SELECT count(*) FROM images WHERE day = ?3) < ?5').bind(id, kind, day, jpeg, PER_DAY),
    env.DB.prepare('DELETE FROM images WHERE n <= (SELECT max(n) FROM images) - ?1').bind(KEEP),
  ])
  return added.meta.changes ? reply(201, `${url.origin}/${id}`) : reply(429)
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url)
    if (req.method === 'POST') return receive(req, env, url)
    if (req.method !== 'GET' && req.method !== 'HEAD') return new Response(null, { status: 405 })
    if (url.pathname === '/') return Response.redirect(`${env.APP_ORIGIN}/`, 302)
    const m = /^\/([\w-]{12})(\.jpg)?$/.exec(url.pathname)
    if (m?.[2]) {
      const row = await env.DB.prepare('SELECT jpeg FROM images WHERE id = ?1').bind(m[1]).first<{ jpeg: string }>()
      if (row) return new Response(decode(row.jpeg), { headers: { ...SAFE, 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400' } })
    } else if (m) {
      const row = await env.DB.prepare('SELECT kind FROM images WHERE id = ?1').bind(m[1]).first<{ kind: string }>()
      if (row && isKind(row.kind)) return html(cardPage(env.APP_ORIGIN, `${url.origin}/${m[1]}`, row.kind))
    }
    return html(page(env.APP_ORIGIN, `<h1>この画像は、もうありません</h1>\n<p>古い画像は順に消しています。</p>\n<a class="go" href="${env.APP_ORIGIN}/">DORASILL を開く</a>`, '<title>DORASILL</title>\n'), 404)
  },
}
