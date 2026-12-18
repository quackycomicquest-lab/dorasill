/**
 * 要検証の受け取り口（tools/flags-collector/Code.gs を Google Apps Script で「ウェブアプリ」として公開した URL）。
 * null のあいだは送らない。URL は公開してよい（送ることしかできず、読むには Mac だけが持つ合言葉が要る）。
 */
export const COLLECT_URL: string | null = null
