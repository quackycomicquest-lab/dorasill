/**
 * 公開の設定：アドレス・問い合わせ先・広告。決まったらここに書き込むだけで、アプリ・読み物のページ・ads.txt・sitemap に反映される。
 * null の項目は画面にも HTML にも出ない。手順は docs/release.md
 */

/** 公開先のアドレス（最後の / まで）。独自ドメインにしたら 'https://example.com/' の形に変える */
export const SITE_URL = 'https://quackycomicquest-lab.github.io/dorasill/'

export const CONTACT = {
  /** 運営者として載せる名前（屋号・ハンドルネームでよい） */
  operator: "PLOT DUCK'S PRODUCTS" as string | null,
  /** 問い合わせ先の URL（X・フォームなど）。誰でも見られるので、普段使いのメールアドレスは書かない */
  url: 'https://x.com/plotduck' as string | null,
  /** 問い合わせ先の呼び名（リンクの文字） */
  label: 'X（@plotduck）',
}

export const ADSENSE = {
  /** AdSense のサイト運営者 ID（'ca-pub-' ＋ 数字16桁）。入れると所有確認のタグ・ads.txt・プライバシーポリシーの広告の項が出る */
  client: null as string | null,
  /** 広告ユニットの番号。審査に通ってから入れる。入れた場所にだけ広告が出る */
  slots: {
    /** アプリの対局履歴の一覧の下 */
    history: null as string | null,
    /** 読み物のページの終わり */
    article: null as string | null,
  },
}

/** 読み物のページ（pages/ の HTML）。タイトル画面とページの下のリンクに、この順で並ぶ */
export const PAGES = [
  { file: 'guide.html', label: '使い方' },
  { file: 'evaluation.html', label: '評価の見方' },
  { file: 'author.html', label: '作者について' },
  { file: 'privacy.html', label: 'プライバシーポリシー' },
  { file: 'about.html', label: '運営・問い合わせ' },
] as const

/** アプリを開いたタブに付ける印（sessionStorage）。読み物のページは、これがあるときだけアプリと同じ横画面で出す */
export const FROM_APP_KEY = 'dorasill:from-app'
