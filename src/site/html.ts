/**
 * 読み物のページ（pages/*.html）の共通部品を差し込み、公開用の ads.txt・sitemap.xml・robots.txt の中身を作る（vite.config.ts から使う）
 */
import { ADSENSE, CONTACT, FROM_APP_KEY, PAGES, SITE_URL } from './config.ts'

/** どちらの版の HTML を作るか（src/platform.ts。ここは vite.config.ts からも使うので、引数で受け取る） */
export type Target = 'web' | 'ios'

type Site = { url: string; contact: typeof CONTACT; adsense: typeof ADSENSE }
const SITE: Site = { url: SITE_URL, contact: CONTACT, adsense: ADSENSE }

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const AD_SCRIPT = (client: string) =>
  `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${client}" crossorigin="anonymous"></script>`

/**
 * HTML の中の <!--site:名前--> を部品に、__SITE_URL__ を公開先のアドレスに置き換える。
 * <!--web-->…<!--/web--> と <!--ios-->…<!--/ios--> は、その版でだけ残す
 */
export function fillSiteParts(html: string, site: Site = SITE, target: Target = 'web'): string {
  // iOS 版では AdSense を使わない
  if (target === 'ios') site = { ...site, adsense: { client: null, slots: { history: null, article: null } } }
  const { client, slots } = site.adsense
  const nav = PAGES.map((p) => `<a href="${p.file}">${p.label}</a>`).join('\n        ')
  const ad = client && slots.article
  const parts: Record<string, string> = {
    // アプリから開いたか（印があるか）を、最初に画面を描く前に調べる。ホーム画面から開いたときの見た目もアプリにそろえる
    app: `<meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
    <script>try { if (sessionStorage.getItem('${FROM_APP_KEY}')) document.documentElement.classList.add('from-app') } catch {}</script>
    <script type="module" src="../src/site/page.ts"></script>`,
    // 所有確認のタグ。広告を出すスクリプトは、広告を置いた場所でだけ読む（対局中に出さないため）
    'ad-meta': client ? `<meta name="google-adsense-account" content="${escape(client)}" />` : '',
    'ad-head': ad ? AD_SCRIPT(escape(client)) : '',
    ad: ad
      ? `<aside class="ad" aria-label="広告"><span class="ad__label">広告</span>
        <ins class="adsbygoogle" style="display:block" data-ad-client="${escape(client)}" data-ad-slot="${escape(slots.article!)}" data-ad-format="auto" data-full-width-responsive="true"></ins>
        <script>
          // 画面ごと回しているときは出さない（src/ui/AdSlot.tsx と同じ理由）。body が回っているかで見分ける
          if (getComputedStyle(document.body).transform === 'none') (window.adsbygoogle = window.adsbygoogle || []).push({})
          else document.currentScript.parentElement.remove()
        </script></aside>`
      : '',
    // アプリから開いたときは「戻る」、検索などから直接来たときは「アプリを開く」を出す（pages.css の .from-app）
    header: `<header class="doc__bar">
      <a class="doc__back" href="../">← ホームに戻る</a>
      <a class="doc__brand" href="../">DORASILL</a>
      <a class="doc__open" href="../">アプリを開く</a>
    </header>`,
    footer: `<footer class="doc__footer">
      <nav aria-label="ページ">
        ${nav}
      </nav>
      <p>DORASILL 打牌解析エンジン</p>
    </footer>`,
    contact: site.contact.url
      ? `<p><a href="${escape(site.contact.url)}" target="_blank" rel="noopener">${escape(site.contact.label)}</a>までお願いします。不具合は、${target === 'ios' ? 'iPhone の機種と iOS のバージョン' : '端末の種類（iPhone・Android・パソコン）'}と、起きたことを書いていただけると助かります。</p>`
      : '<p>お問い合わせ先は準備中です。</p>',
    operator: site.contact.operator ? `<p>運営：${escape(site.contact.operator)}</p>` : '',
    'privacy-ads': client
      ? `<p>${slots.article || slots.history ? 'このサイトでは、広告の配信に Google AdSense を使っています。' : 'このサイトでは、広告の配信に Google AdSense を使う予定です。今は準備中で、まだ広告は出していません。広告を始めた後の取り扱いは次のとおりです。'}</p>
        <ul>
          <li>Google などの第三者の広告配信事業者は、Cookie を使って、利用者がこのサイトやほかのサイトを過去に見た情報にもとづいて広告を配信します。</li>
          <li>Google は広告の Cookie を使うことで、利用者がこのサイトやほかのサイトを見た情報にもとづいて、Google とそのパートナーが適切な広告を出せるようにしています。</li>
          <li>利用者は、<a href="https://adssettings.google.com/">Google の広告設定</a>で、個人に合わせた広告を無効にできます。Google 以外の事業者の Cookie は、<a href="https://optout.aboutads.info/">aboutads.info</a> で無効にできます。</li>
          <li>Google が情報をどう使うかは、<a href="https://policies.google.com/technologies/partner-sites?hl=ja">Google のポリシーと規約</a>に書かれています。</li>
        </ul>
        <p>対局の記録や成績を、広告のために送ることはありません。</p>`
      : '<p>今は広告を出していません。広告を始めるときは、このページに、使う広告サービスと、取り扱う情報を書きます。</p>',
  }
  return html
    .replace(/<!--(web|ios)-->([\s\S]*?)<!--\/\1-->/g, (_, only: string, body: string) => (only === target ? body : ''))
    .replace(/<!--site:([\w-]+)-->/g, (_, name: string) => {
      if (!(name in parts)) throw new Error(`pages の HTML に知らない部品があります：${name}`)
      return parts[name]
    })
    .replaceAll('__SITE_URL__', site.url)
}

/**
 * iPhone アプリ版のプライバシーポリシー（公開先の pages/privacy-ios.html）。App Store の登録にアドレスが要る。
 * 文は privacy.html の iOS 版をそのまま使い、題名・正式なアドレス・ブラウザ版への案内だけを変える
 */
export function iosPrivacyPage(html: string, site: Site = SITE): string {
  const swap = (from: string, to: string) => {
    if (html.split(from).length !== 2) throw new Error(`privacy.html に、ちょうど1つあるはずの文がありません：${from}`)
    html = html.replace(from, to)
  }
  swap('<title>プライバシーポリシー', '<title>プライバシーポリシー（iPhone アプリ版）')
  swap('__SITE_URL__pages/privacy.html', '__SITE_URL__pages/privacy-ios.html')
  swap('<h1>プライバシーポリシー</h1>', '<h1>プライバシーポリシー（iPhone アプリ版）</h1>')
  swap('<h2>端末の中に保存する記録</h2>', '<p>ブラウザで使う DORASILL については、<a href="privacy.html">ブラウザ版のプライバシーポリシー</a>をご覧ください。</p>\n\n      <h2>端末の中に保存する記録</h2>')
  return fillSiteParts(html, site, 'ios')
}

/** 公開先の直下に置くファイル（名前 → 中身） */
export function siteFiles(site: Site = SITE): Record<string, string> {
  const urls = [site.url, ...PAGES.map((p) => `${site.url}pages/${p.file}`)]
  const files: Record<string, string> = {
    'sitemap.xml': `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${u}</loc></url>`).join('\n')}
</urlset>
`,
    'robots.txt': `User-agent: *\nAllow: /\n\nSitemap: ${site.url}sitemap.xml\n`,
  }
  // 広告枠を売ってよい相手の宣言。ID の先頭の ca- は付けない
  if (site.adsense.client) files['ads.txt'] = `google.com, ${site.adsense.client.replace(/^ca-/, '')}, DIRECT, f08c47fec0942fa0\n`
  return files
}
