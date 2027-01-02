import { describe, expect, it } from 'vitest'
import { FROM_APP_KEY, PAGES } from './config'
import { fillSiteParts, iosPrivacyPage, siteFiles } from './html'

const none = { url: 'https://example.com/', contact: { operator: null, url: null, label: '' }, adsense: { client: null, slots: { history: null, article: null } } }
const filled = {
  url: 'https://example.com/',
  contact: { operator: 'A&B', url: 'https://forms.example.com/x', label: 'フォーム' },
  adsense: { client: 'ca-pub-1234567890123456', slots: { history: '1', article: '2' } },
}
const sources = import.meta.glob<string>('../../pages/*.html', { query: '?raw', import: 'default', eager: true })
const read = (file: string) => sources[`../../pages/${file}`]

describe('読み物のページ', () => {
  it.each(PAGES.map((p) => p.file))('%s：部品が全部入り、置き換え残しがない', (file) => {
    for (const site of [none, filled]) {
      const html = fillSiteParts(read(file), site)
      expect(html).not.toMatch(/<!--site:|__SITE_URL__/)
      expect(html).toContain(`<link rel="canonical" href="https://example.com/pages/${file}" />`)
      for (const p of PAGES) expect(html).toContain(`href="${p.file}"`)
      expect(html).toContain('<a class="doc__back" href="../">← ホームに戻る</a>')
      // アプリから開いたときに横画面のままにする仕組み
      expect(html).toContain(FROM_APP_KEY)
      expect(html).toContain('viewport-fit=cover')
    }
  })

  it('iOS 版：AdSense・計測・ブラウザ向けの案内・ほかの機種の名前（App Store の規約 2.3.10）を出さず、版の印も残さない', () => {
    for (const p of PAGES) {
      const html = fillSiteParts(read(p.file), filled, 'ios')
      expect(html).not.toMatch(/<!--\/?(web|ios)-->|adsense|adsbygoogle|GitHub Pages|利用者数の計測|ホーム画面に追加する|パソコンなど、共有|Android/i)
      expect(fillSiteParts(read(p.file), filled)).not.toMatch(/<!--\/?(web|ios)-->|このアプリの中だけに/)
    }
    expect(fillSiteParts(read('privacy.html'), filled, 'ios')).toContain('このアプリの中だけに保存します')
    expect(fillSiteParts(read('privacy.html'), filled)).toContain('利用者数の計測')
  })

  it('App Store に登録する iPhone アプリ版のプライバシーポリシー：アプリの中のページと同じ文で、題名とアドレスだけが変わる', () => {
    const html = iosPrivacyPage(read('privacy.html'), filled)
    expect(html).toContain('<h1>プライバシーポリシー（iPhone アプリ版）</h1>')
    expect(html).toContain('<link rel="canonical" href="https://example.com/pages/privacy-ios.html" />')
    expect(html).toContain('<a href="privacy.html">ブラウザ版のプライバシーポリシー</a>')
    expect(html).not.toMatch(/<!--site:|__SITE_URL__|adsense|利用者数の計測|Android/i)
    const paragraphs = (s: string) => s.match(/<(p|li|h2)[ >][\s\S]*?<\/\1>/g)!.filter((x) => !x.includes('ブラウザ版のプライバシーポリシー'))
    expect(paragraphs(html)).toEqual(paragraphs(fillSiteParts(read('privacy.html'), filled, 'ios')))
  })

  it('広告の設定が空なら、広告のタグも ads.txt も出さない', () => {
    for (const p of PAGES) expect(fillSiteParts(read(p.file), none)).not.toMatch(/googlesyndication|google-adsense-account|adsbygoogle/)
    expect(siteFiles(none)['ads.txt']).toBeUndefined()
  })

  it('審査の申し込み中（ID だけ）は、所有確認のタグと Cookie の説明だけを出し、広告は読み込まない', () => {
    const applying = { ...filled, adsense: { client: filled.adsense.client, slots: { history: null, article: null } } }
    const privacy = fillSiteParts(read('privacy.html'), applying)
    expect(privacy).toContain('content="ca-pub-1234567890123456"')
    // 広告がまだ出ていないうちに「使っています」と書かない
    expect(privacy).toContain('まだ広告は出していません')
    expect(privacy).toContain('Cookie を使って')
    expect(fillSiteParts(read('privacy.html'), filled)).toContain('Google AdSense を使っています')
    expect(fillSiteParts(read('guide.html'), applying)).not.toContain('googlesyndication')
    expect(siteFiles(applying)['ads.txt']).toBe('google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0\n')
  })

  it('広告は使い方と評価の見方だけに出し、ほかのページでは広告のスクリプトも読まない', () => {
    const withAds = PAGES.map((p) => p.file).filter((f) => fillSiteParts(read(f), filled).includes('googlesyndication'))
    expect(withAds).toEqual(['guide.html', 'evaluation.html'])
  })

  it('問い合わせ先は、決まっていればリンクを、決まっていなければ準備中と出す', () => {
    expect(fillSiteParts(read('about.html'), filled)).toMatch(/href="https:\/\/forms\.example\.com\/x"[^>]*>フォーム<\/a>/)
    expect(fillSiteParts(read('about.html'), none)).toContain('準備中')
  })

  it('知らない部品の名前は、公開前に気づけるようエラーにする', () => {
    expect(() => fillSiteParts('<!--site:typo-->', none)).toThrow('typo')
  })
})
