import { describe, expect, it } from 'vitest'
import { report, retention, type Row } from './summary'

const row = (day: string, first: string, users: number, week_new = 0, month_new = 0, games = 0): Row => ({ day, first, os: 'ios', via: 'home', users, week_new, month_new, games })
const rows = [row('2027-01-01', '2027-01-01', 10, 10, 10), row('2027-01-02', '2027-01-01', 4, 0, 0, 6), row('2027-01-08', '2027-01-01', 2, 2, 0, 3), row('2027-01-08', '2027-01-08', 5, 5, 5)]

describe('利用者数の集計', () => {
  it('n日後の割合は、n日後が終わった人だけで出す', () => {
    expect(retention(rows, 1, '2027-01-09')).toEqual({ base: 10, back: 4 }) // 8日に始めた5人は、まだ翌日が終わっていない
    expect(retention(rows, 1, '2027-01-10')).toEqual({ base: 15, back: 4 })
    expect(retention(rows, 7, '2027-01-09')).toEqual({ base: 10, back: 2 })
    expect(retention(rows, 30, '2027-01-09')).toEqual({ base: 0, back: 0 })
  })
  it('同じ人を二重に数えない月の人数と、日ごとの人数を出す', () => {
    const text = report(rows, '2027-01-09')
    expect(text).toContain('2027-01  15人  対局 9')
    expect(text).toContain('2027-01-08  7人（新しい人 5）  対局 3')
    expect(text).toContain('7日後  20%（10人中2人）')
    expect(text).toContain('30日後  まだ出せません')
  })
})
