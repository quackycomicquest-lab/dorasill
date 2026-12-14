/**
 * 無制限版の購入コードを作る（Mac で実行。docs/plan.md）
 *
 *   npx tsx bench/issue-license.ts                 → 今日から35日後まで有効なコード（月額の1か月分＋届くまでの余裕4日）
 *   npx tsx bench/issue-license.ts --email         → 購入者に送るメールの件名と本文も出す
 *   npx tsx bench/issue-license.ts --days 70       → 期限の日数を変える
 *   npx tsx bench/issue-license.ts --until 2027-02-14
 *   npx tsx bench/issue-license.ts --note "Stripe の請求の番号など"
 *   npx tsx bench/issue-license.ts --init          → 鍵を作るだけ（最初の1回）
 *
 * 秘密の鍵は local-data/license-signing-key.json に置く（git に入れない）。これを失うとコードを作れなくなり、
 * 漏れると誰でもコードを作れてしまうので、別の場所にも控えを取っておく。
 * 作ったコードは local-data/licenses-issued.csv に1行ずつ記録する。
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { webcrypto } from 'node:crypto'
import { b64urlDecode, b64urlEncode, checkLicense } from '../src/plan/license'
import { STORE } from '../src/plan/seller'

const dir = join(import.meta.dirname, '..', 'local-data')
const keyFile = join(dir, 'license-signing-key.json')
const logFile = join(dir, 'licenses-issued.csv')
const subtle = webcrypto.subtle

async function loadOrCreateKey(): Promise<{ privateKey: CryptoKey; publicKey: string }> {
  if (existsSync(keyFile)) {
    const { privateKeyPkcs8, publicKey } = JSON.parse(readFileSync(keyFile, 'utf8'))
    const privateKey = await subtle.importKey('pkcs8', b64urlDecode(privateKeyPkcs8), { name: 'Ed25519' }, false, ['sign'])
    return { privateKey, publicKey }
  }
  const pair = (await subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify'])) as CryptoKeyPair
  const pkcs8 = new Uint8Array(await subtle.exportKey('pkcs8', pair.privateKey))
  const raw = new Uint8Array(await subtle.exportKey('raw', pair.publicKey))
  mkdirSync(dir, { recursive: true })
  const publicKey = b64urlEncode(raw)
  writeFileSync(keyFile, JSON.stringify({ privateKeyPkcs8: b64urlEncode(pkcs8), publicKey, createdAt: new Date().toISOString() }, null, 2) + '\n', {
    mode: 0o600,
  })
  console.error(`鍵を作りました：${keyFile}`)
  console.error(`公開鍵（src/plan/license.ts の LICENSE_PUBLIC_KEY に入れる）：${publicKey}`)
  return { privateKey: pair.privateKey, publicKey }
}

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

async function main() {
  const args = process.argv.slice(2)
  const { privateKey, publicKey } = await loadOrCreateKey()
  if (args.includes('--init')) return
  const arg = (name: string) => {
    const i = args.indexOf(name)
    return i >= 0 ? args[i + 1] : undefined
  }
  const until = arg('--until')
  const days = Number(arg('--days') ?? 35)
  const expires = until ?? ymd(new Date(Date.now() + days * 86_400_000))
  if (!/^\d{4}-\d{2}-\d{2}$/.test(expires)) throw new Error('--until は YYYY-MM-DD で指定してください')
  const id = b64urlEncode(webcrypto.getRandomValues(new Uint8Array(6)))
  const body = b64urlEncode(new TextEncoder().encode(JSON.stringify({ e: expires, n: id })))
  const sig = new Uint8Array(await subtle.sign({ name: 'Ed25519' }, privateKey, new TextEncoder().encode(body)))
  const code = `DSL1.${body}.${b64urlEncode(sig)}`
  // 念のため、アプリと同じ確かめ方で通ることを確認する
  const check = await checkLicense(code, new Date(), publicKey)
  if (!check.ok) throw new Error(`作ったコードが確認を通りません：${check.reason}`)
  if (!existsSync(logFile)) writeFileSync(logFile, 'issuedAt,id,expires,note\n')
  appendFileSync(logFile, `${new Date().toISOString()},${id},${expires},${(arg('--note') ?? '').replace(/,/g, ' ')}\n`)
  if (args.includes('--email')) console.log(emailText(code, expires))
  else console.log(code)
  console.error(`有効期限：${expires} まで（番号 ${id}）`)
}

/** 購入者に送るメール（件名と本文）。そのままメールアプリに貼り付けて送る */
function emailText(code: string, expires: string): string {
  const cancel = STORE.cancelUrl ? `解約は次のページからいつでもできます。\n${STORE.cancelUrl}` : '解約するときは、このメールにご返信ください。'
  return `件名：DORASILL 無制限版の購入コード（${expires} まで）

DORASILL 無制限版をお申し込みいただき、ありがとうございます。
購入コードをお送りします。

${code}

■ 使い方
1. DORASILL を開き、タイトル画面の「⚙ 設定」を押します
2. 「無制限版（月額）」の「購入コード」に上のコードを貼り付けて、「登録」を押します
3. タイトル画面に「無制限版（${expires} まで）」と出れば完了です

■ 有効期限
${expires} まで使えます。毎月の更新（自動の請求）ごとに、新しい購入コードをお送りします。
新しいコードが届いたら、同じ手順で登録し直してください。

■ 解約
${cancel}
解約後も、お送りしたコードは期限まで使えます。

コードが使えないときは、このメールにご返信ください。
`
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e)
  process.exit(1)
})
