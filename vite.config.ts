import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, join, relative } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import { configDefaults } from 'vitest/config'
import { PAGES, SITE_URL } from './src/site/config.ts'
import { fillSiteParts, iosPrivacyPage, siteFiles, type Target } from './src/site/html.ts'

/**
 * オフライン対応（仕様 §10-2「オフラインでも基本的な対局機能が利用できる」）
 *
 * ビルド時に、出力される全ファイル（JS・CSS・評価 Worker・アイコン等）を事前キャッシュする
 * Service Worker（dist/sw.js）を生成する。ファイル構成が変わるとキャッシュ名も変わり、古いキャッシュは消える。
 */
function serviceWorker(): Plugin {
  let base = '/'
  return {
    name: 'mahjong-analyst-service-worker',
    apply: 'build',
    configResolved(config) {
      base = config.base
    },
    // HTML が出力に加わり、中身のない JS が取り除かれた後の一覧を使う（1つでも無いファイルが載ると、端末への取り込み全体が失敗する）
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const publicDir = join(import.meta.dirname, 'public')
        const walk = (dir: string): string[] =>
          readdirSync(dir).flatMap((name) => {
            const p = join(dir, name)
            return statSync(p).isDirectory() ? walk(p) : [relative(publicDir, p)]
          })
        const files = [...Object.keys(bundle), ...walk(publicDir)]
          .filter((f) => !/\.(map|txt|xml)$/.test(f) && f !== 'sw.js')
          .map((f) => base + f.split('\\').join('/'))
          .sort()
        const hash = createHash('sha256')
        for (const f of files) hash.update(f)
        for (const [name, chunk] of Object.entries(bundle)) {
          if (name.endsWith('.html') && chunk.type === 'asset') hash.update(String(chunk.source))
        }
        for (const f of walk(publicDir)) hash.update(readFileSync(join(publicDir, f)))
        // Service Worker 自体を書き換えたときもキャッシュを作り直す
        hash.update(serviceWorkerSource('', base, []))
        const version = hash.digest('hex').slice(0, 12)
        this.emitFile({ type: 'asset', fileName: 'sw.js', source: serviceWorkerSource(version, base, [base, ...files]) })
      },
    },
  }
}

function serviceWorkerSource(version: string, base: string, precache: string[]): string {
  return `// 自動生成（vite.config.ts）。編集しないこと。
const CACHE = 'mahjong-analyst-${version}'
const BASE = ${JSON.stringify(base)}
const PRECACHE = ${JSON.stringify(precache)}

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('mahjong-analyst-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return
  // 画面（HTML）はネット優先（ブラウザの HTTP キャッシュを使わず毎回最新を確認）、つながらなければキャッシュ。
  // アプリと読み物のページは別々に覚える（同じ名前で覚えると、オフラインでアプリの代わりに読み物が開いてしまう）
  if (req.mode === 'navigate') {
    const url = new URL(req.url)
    const isPage = url.pathname.startsWith(BASE + 'pages/')
    const key = isPage ? url.pathname : BASE
    event.respondWith(
      fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' })
        .then((res) => {
          // アドレスが変わって転送されたとき。転送後の中身をそのまま返すとブラウザが画面を開かないので、転送先へ移らせる
          if (res.redirected) return Response.redirect(res.url)
          // 404 などのエラーの画面は覚えない
          if (res.ok) {
            const copy = res.clone()
            caches.open(CACHE).then((c) => c.put(key, copy))
          }
          return res
        })
        .catch(() => caches.match(key, { ignoreVary: true }).then((hit) => hit || caches.match(BASE, { ignoreVary: true }))),
    )
    return
  }
  // JS・CSS・画像はキャッシュ優先（ファイル名にハッシュが付くので内容が変われば別ファイル）
  // crossorigin 付きの読み込みは Origin ヘッダーが付くため、Vary を無視して照合する
  event.respondWith(
    caches.match(req, { ignoreSearch: true, ignoreVary: true }).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone()
            caches.open(CACHE).then((c) => c.put(req, copy))
          }
          return res
        }),
    ),
  )
})
`
}

/** 読み物のページ（pages/*.html）と index.html に共通の部品を差し込み、ads.txt・sitemap.xml・robots.txt を公開先の直下に置く */
function sitePages(target: Target): Plugin {
  return {
    name: 'dorasill-site-pages',
    transformIndexHtml: {
      order: 'pre',
      handler: (html, { filename }) =>
        basename(filename) === 'privacy-ios.html'
          ? iosPrivacyPage(readFileSync(join(import.meta.dirname, 'pages/privacy.html'), 'utf8'))
          : fillSiteParts(html, undefined, target),
    },
    generateBundle() {
      if (target === 'ios') return
      for (const [fileName, source] of Object.entries(siteFiles())) this.emitFile({ type: 'asset', fileName, source })
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ command, isPreview, mode }) => ({
  // 公開先のサブパスは SITE_URL（src/site/config.ts）から決まる。開発中は '/'
  // iOS 版（--mode ios）はアプリの中の直下に置く
  base: mode === 'ios' ? '/' : command === 'build' || isPreview ? new URL(SITE_URL).pathname : '/',
  plugins: [react(), sitePages(mode === 'ios' ? 'ios' : 'web'), mode !== 'ios' && serviceWorker()],
  build: {
    outDir: mode === 'ios' ? 'dist-ios' : 'dist',
    rolldownOptions: { input: ['index.html', ...PAGES.map((p) => `pages/${p.file}`), ...(mode === 'ios' ? [] : ['pages/privacy-ios.html'])] },
  },
  worker: { format: 'es' },
  // local-data/ は個人データと、手元に置いた他のプロジェクト（Miai の Mikiri など）。そこのテストは動かさない
  // 評価の計算を何度も回すテストは手元で3〜4秒。公開時の GitHub の機械は遅く、既定の5秒を超えて公開が止まったので延ばす
  test: { exclude: [...configDefaults.exclude, 'local-data/**'], testTimeout: 30_000 },
}))
