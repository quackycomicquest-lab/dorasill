import { afterEach, describe, expect, it, vi } from 'vitest'
import { canSend } from './send'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 7)'
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'

const image = new File(['x'], 'dorasill-rank.png', { type: 'image/png' })
const records = new File(['x'], 'dorasill-2026-12-31.json.gz', { type: 'application/gzip' })
const plainRecords = new File(['x'], 'dorasill-2026-12-31.json', { type: 'application/json' })

/** ブラウザは「共有できる」と答える端末 */
function device(userAgent: string, touch: boolean) {
  vi.stubGlobal('navigator', { userAgent, canShare: () => true })
  vi.stubGlobal('window', { matchMedia: () => ({ matches: touch }) })
}

afterEach(() => vi.unstubAllGlobals())

describe('共有メニューに渡すか、ファイルとして保存するか', () => {
  it('iPhone は、画像も記録も共有メニューに渡す', () => {
    device(IPHONE, true)
    expect([image, records, plainRecords].map(canSend)).toEqual([true, true, true])
  })

  it('Android は、画像だけを共有メニューに渡し、記録は保存する', () => {
    device(ANDROID, true)
    expect([image, records, plainRecords].map(canSend)).toEqual([true, false, false])
  })

  it('パソコンは、どちらも保存する', () => {
    device(MAC, false)
    expect([image, records, plainRecords].map(canSend)).toEqual([false, false, false])
  })

  it('共有の機能がないブラウザでは、保存する', () => {
    device(IPHONE, true)
    vi.stubGlobal('navigator', { userAgent: IPHONE })
    expect(canSend(image)).toBe(false)
  })
})
