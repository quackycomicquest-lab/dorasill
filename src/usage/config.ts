/**
 * 利用者数の受け口（tools/usage/worker.ts を Cloudflare Workers に置いたもの）。null のあいだは送らない。
 * アドレスは公開してよい（人数を1つ足すことしかできず、読むには運営者の Cloudflare のログインが要る）。
 */
export const USAGE_URL: string | null = 'https://dorasill-usage.plotduck.workers.dev/'
