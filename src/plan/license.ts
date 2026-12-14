/**
 * 無制限版の購入コード（月額：期限つき）
 *
 * コードの形：`DSL1.<中身>.<署名>`（どちらも base64url）
 * - 中身：{"e":"2027-01-14","n":"…"} を JSON にしたもの。e は有効期限の日（その日の終わりまで有効）、n はコードの番号。
 * - 署名：中身の文字列に、販売者だけが持つ秘密の鍵で付けた Ed25519 署名。
 *
 * アプリには「公開鍵」だけを入れておき、署名が合うかをこの端末の中で確かめる（サーバーは使わない）。
 * 秘密の鍵は Mac の local-data/ にだけ置く（git に入れない）。コードは bench/issue-license.ts で作る。
 * 端末の時計を戻すと期限を越えて使えてしまうが、個人の小さなアプリなので許容する（docs/plan.md）。
 */

/** 署名を確かめる公開鍵（Ed25519、32バイトを base64url にしたもの）。bench/issue-license.ts が作った鍵の片割れ */
export const LICENSE_PUBLIC_KEY = 'DhtFWmnmhJPNDHXvgWh-oC0mw_IrogBPlbgr84F0KNc'

const PREFIX = 'DSL1'

export interface License {
  code: string
  /** 有効期限の日（YYYY-MM-DD。その日の終わりまで有効） */
  expires: string
  /** コードの番号 */
  id: string
}

export type LicenseCheck = { ok: true; license: License; expired: boolean } | { ok: false; reason: string }

export function b64urlDecode(s: string): Uint8Array {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)
  const bin = atob(b64)
  return Uint8Array.from(bin, (c) => c.charCodeAt(0))
}

export function b64urlEncode(bytes: Uint8Array): string {
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** 期限の日の終わり（端末の時刻で 23:59:59.999）を過ぎたか */
export function isExpired(expires: string, now: Date): boolean {
  const [y, m, d] = expires.split('-').map(Number)
  return now.getTime() > new Date(y, m - 1, d, 23, 59, 59, 999).getTime()
}

/**
 * 購入コードを確かめる。publicKey はテスト用に差し替えられる。
 * 署名が合わない・形が違うものは ok: false。署名は合うが期限切れなら ok: true, expired: true。
 */
export async function checkLicense(code: string, now: Date, publicKey: string = LICENSE_PUBLIC_KEY): Promise<LicenseCheck> {
  const trimmed = code.replace(/\s+/g, '')
  const parts = trimmed.split('.')
  if (parts.length !== 3 || parts[0] !== PREFIX) return { ok: false, reason: 'コードの形が違います' }
  const [, body, sig] = parts
  let payload: { e?: unknown; n?: unknown }
  try {
    payload = JSON.parse(new TextDecoder().decode(b64urlDecode(body)))
  } catch {
    return { ok: false, reason: 'コードの形が違います' }
  }
  if (typeof payload.e !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(payload.e) || typeof payload.n !== 'string') {
    return { ok: false, reason: 'コードの形が違います' }
  }
  let valid = false
  try {
    const key = await crypto.subtle.importKey('raw', b64urlDecode(publicKey) as BufferSource, { name: 'Ed25519' }, false, ['verify'])
    valid = await crypto.subtle.verify({ name: 'Ed25519' }, key, b64urlDecode(sig) as BufferSource, new TextEncoder().encode(body))
  } catch {
    return { ok: false, reason: 'この端末ではコードを確かめられません（iPhone は iOS 17 以降が必要です）' }
  }
  if (!valid) return { ok: false, reason: 'コードが正しくありません' }
  const license = { code: trimmed, expires: payload.e, id: payload.n }
  return { ok: true, license, expired: isExpired(payload.e, now) }
}
