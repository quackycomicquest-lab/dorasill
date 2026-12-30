import { describe, expect, it, vi } from 'vitest'
import { keepRecords, shouldSuggestHomeScreen } from './persist'

const storage = (persisted: boolean, granted: boolean) => {
  const persist = vi.fn(async () => granted)
  return { s: { persisted: async () => persisted, persist } as unknown as StorageManager, persist }
}

describe('記録を残す依頼', () => {
  it('まだ認められていなければ頼み、結果を返す', async () => {
    expect(await keepRecords(storage(false, true).s)).toBe(true)
    expect(await keepRecords(storage(false, false).s)).toBe(false)
  })
  it('認められていれば、もう一度は頼まない', async () => {
    const { s, persist } = storage(true, false)
    expect(await keepRecords(s)).toBe(true)
    expect(persist).not.toHaveBeenCalled()
  })
  it('この機能がないブラウザや、途中のエラーでも止まらない', async () => {
    expect(await keepRecords({} as StorageManager)).toBe(false)
    const broken = { persisted: () => Promise.reject(new Error('x')), persist: vi.fn() } as unknown as StorageManager
    expect(await keepRecords(broken)).toBe(false)
  })
})

describe('ホーム画面への追加の案内', () => {
  it('iPhone のブラウザでだけ出す（ホーム画面から開いたとき・ほかの端末では出さない）', () => {
    expect(shouldSuggestHomeScreen({ standalone: false })).toBe(true)
    expect(shouldSuggestHomeScreen({ standalone: true })).toBe(false)
    expect(shouldSuggestHomeScreen({})).toBe(false)
  })
})
