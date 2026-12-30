import { describe, expect, it } from 'vitest'
import { buildPing, detectOs, MAX_GAMES, mondayOf, type UsageState } from './usage'

const device = { os: 'ios', via: 'home' } as const
const at = (day: string, h = 12) => new Date(`${day}T${String(h).padStart(2, '0')}:00:00`)
const sent = (first: string, last: string): UsageState => ({ first, last, at: at(last).toISOString() })
const game = (startedAt: Date, evaluated = 10) => ({ startedAt: startedAt.toISOString(), summary: { evaluated, averageScore: 80, totalLoss: 0 } })

describe('利用状況の札', () => {
  it('初めての日は、今日を「初めて送った日」にし、昔の対局は数えない', () => {
    expect(buildPing(null, [game(at('2026-12-01'))], at('2027-01-01'), device)).toEqual({
      day: '2027-01-01', first: '2027-01-01', newInWeek: true, newInMonth: true, games: 0, os: 'ios', via: 'home',
    })
  })
  it('同じ日には2回送らない。時計が戻ったときも送らない', () => {
    expect(buildPing(sent('2027-01-01', '2027-01-05'), [], at('2027-01-05', 23), device)).toBeNull()
    expect(buildPing(sent('2027-01-01', '2027-01-05'), [], at('2027-01-04'), device)).toBeNull()
  })
  it('同じ週・同じ月の2日目は「初めて」にしない', () => {
    const p = buildPing(sent('2027-01-04', '2027-01-04'), [], at('2027-01-10'), device)!
    expect([p.first, p.newInWeek, p.newInMonth]).toEqual(['2027-01-04', false, false])
  })
  it('週は月曜、月は1日で区切る', () => {
    const week = buildPing(sent('2027-01-04', '2027-01-10'), [], at('2027-01-11'), device)!
    expect([week.newInWeek, week.newInMonth]).toEqual([true, false])
    // 2027-02-01 は月曜なので、水曜始まりの 2027-09-01 で「月だけ変わる」場合を見る
    const month = buildPing(sent('2027-01-04', '2027-08-31'), [], at('2027-09-01'), device)!
    expect([month.newInWeek, month.newInMonth]).toEqual([false, true])
    expect(mondayOf('2027-01-01')).toBe('2026-12-28')
  })
  it('前に送ってから始めた対局だけを数え、1打も評価していないものは除く', () => {
    const s = sent('2027-01-01', '2027-01-02')
    const games = [game(at('2027-01-02', 10)), game(at('2027-01-02', 13)), game(at('2027-01-03', 9)), game(at('2027-01-03', 10), 0)]
    expect(buildPing(s, games, at('2027-01-03'), device)!.games).toBe(2)
    expect(buildPing(s, Array.from({ length: 500 }, () => game(at('2027-01-03', 9))), at('2027-01-03'), device)!.games).toBe(MAX_GAMES)
  })
  it('端末の種類：iPad は Mac と名乗っても ios', () => {
    expect(detectOs('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 5)).toBe('ios')
    expect(detectOs('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe('ios')
    expect(detectOs('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0)).toBe('pc')
    expect(detectOs('Mozilla/5.0 (Linux; Android 14; Pixel 7)', 5)).toBe('android')
  })
})
