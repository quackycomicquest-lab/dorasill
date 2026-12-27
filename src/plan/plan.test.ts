import { describe, expect, it } from 'vitest'
import { b64urlEncode, checkLicense, isExpired } from './license'
import { FREE_GAMES_PER_DAY, gamesStartedToday, remainingToday } from './limit'

describe('1日の無料対局', () => {
  const now = new Date(2026, 11, 14, 21, 0)
  const at = (d: number, h: number) => ({ startedAt: new Date(2026, 11, d, h, 0).toISOString() })

  it('端末の時刻で今日始めた対局だけを数える', () => {
    expect(gamesStartedToday([at(14, 0), at(14, 20), at(13, 23)], now)).toBe(2)
  })

  it('残りは3回から引き、0未満にはしない。無制限版なら null', () => {
    expect(FREE_GAMES_PER_DAY).toBe(3)
    expect(remainingToday([at(14, 9)], now, false)).toBe(2)
    expect(remainingToday([at(14, 9), at(14, 10), at(14, 11), at(14, 12)], now, false)).toBe(0)
    expect(remainingToday([at(14, 9), at(14, 10), at(14, 11)], now, true)).toBeNull()
  })
})

describe('購入コード', () => {
  async function makeKey() {
    const pair = (await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify'])) as CryptoKeyPair
    const pub = b64urlEncode(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)))
    const issue = async (expires: string) => {
      const body = b64urlEncode(new TextEncoder().encode(JSON.stringify({ e: expires, n: 'test' })))
      const sig = new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, pair.privateKey, new TextEncoder().encode(body)))
      return `DSL1.${body}.${b64urlEncode(sig)}`
    }
    return { pub, issue }
  }
  const now = new Date(2026, 11, 14, 12, 0)

  it('正しい鍵で署名したコードは通り、期限の日の終わりまで有効', async () => {
    const { pub, issue } = await makeKey()
    const r = await checkLicense(await issue('2026-12-14'), now, pub)
    expect(r).toMatchObject({ ok: true, expired: false, license: { expires: '2026-12-14', id: 'test' } })
    expect(isExpired('2026-12-14', new Date(2026, 11, 14, 23, 59))).toBe(false)
    expect(isExpired('2026-12-14', new Date(2026, 11, 15, 0, 0))).toBe(true)
  })

  it('期限を過ぎたコードは expired', async () => {
    const { pub, issue } = await makeKey()
    expect(await checkLicense(await issue('2026-12-13'), now, pub)).toMatchObject({ ok: true, expired: true })
  })

  it('別の鍵で作ったコードや、期限を書き換えたコードは通らない', async () => {
    const a = await makeKey()
    const b = await makeKey()
    expect((await checkLicense(await b.issue('2027-01-31'), now, a.pub)).ok).toBe(false)
    const [p, , sig] = (await a.issue('2026-12-31')).split('.')
    const forged = `${p}.${b64urlEncode(new TextEncoder().encode(JSON.stringify({ e: '2099-12-31', n: 'test' })))}.${sig}`
    expect((await checkLicense(forged, now, a.pub)).ok).toBe(false)
  })

  it('形が違うものは通らない（前後の空白・改行は無視する）', async () => {
    const { pub, issue } = await makeKey()
    expect((await checkLicense('abc', now, pub)).ok).toBe(false)
    expect((await checkLicense(`  ${await issue('2026-12-31')}\n`, now, pub)).ok).toBe(true)
  })
})

describe('売る準備', () => {
  it('購入ページ・値段・表記の4項目がすべて埋まるまでは売らない', async () => {
    const { readyToSell, DISCLOSE_ON_REQUEST } = await import('./seller')
    const store = { purchaseUrl: 'https://buy.stripe.com/test', cancelUrl: null, monthlyPrice: 500 }
    const seller = { name: DISCLOSE_ON_REQUEST, address: DISCLOSE_ON_REQUEST, phone: DISCLOSE_ON_REQUEST, email: 'shop@example.com' }
    expect(readyToSell(store, seller)).toBe(true)
    expect(readyToSell({ ...store, purchaseUrl: null }, seller)).toBe(false)
    expect(readyToSell({ ...store, monthlyPrice: null }, seller)).toBe(false)
    expect(readyToSell(store, { ...seller, email: null })).toBe(false)
    expect(readyToSell()).toBe(false) // 今の設定はまだ空
  })
})

describe('無制限版の案内を出すか', () => {
  it('回数制限をかけておらず、売ってもいなければ出さない', async () => {
    const { planVisible } = await import('./seller')
    expect(planVisible(false, false)).toBe(false)
    expect(planVisible(true, false)).toBe(true)
    expect(planVisible(false, true)).toBe(true)
  })
})
