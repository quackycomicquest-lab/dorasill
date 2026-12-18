import { describe, expect, it } from 'vitest'
import type { FlagRecord } from '../storage/db'
import { markSent, pendingChanges, type SyncItem } from './flagSync'

const flag = (decisionId: number, updatedAt: string): FlagRecord => ({
  gameId: 'g',
  decisionId,
  reasons: [],
  note: '',
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt,
})

describe('要検証の自動送信：送るものの選び方', () => {
  it('まだ送っていない印と、送った後に書き換えた印を送る', () => {
    const flags = [flag(1, 't1'), flag(2, 't2-new'), flag(3, 't3')]
    const { changed, removed } = pendingChanges(flags, { 'g:2': 't2-old', 'g:3': 't3' })
    expect(changed.map((f) => f.decisionId)).toEqual([1, 2])
    expect(removed).toEqual([])
  })

  it('送った後に外した印は「外した」として送る', () => {
    const { changed, removed } = pendingChanges([flag(1, 't1')], { 'g:1': 't1', 'g:9': 't9' })
    expect(changed).toEqual([])
    expect(removed).toEqual(['g:9'])
  })

  it('送れた分だけを「送った」に反映し、外した印は覚えている一覧から消す', () => {
    const items: SyncItem[] = [
      { key: 'g:1', flag: flag(1, 't1'), record: null },
      { key: 'g:9', deleted: true },
    ]
    const sent = markSent({ 'g:9': 't9', 'g:5': 't5' }, items)
    expect(sent).toEqual({ 'g:1': 't1', 'g:5': 't5' })
    // 反映した後は、もう送るものはない
    expect(pendingChanges([flag(1, 't1'), flag(5, 't5')], sent)).toEqual({ changed: [], removed: [] })
  })
})
