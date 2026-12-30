/** 集計表（daily）から、利用者数と継続率を出す計算 */
export interface Row {
  day: string
  first: string
  os: string
  via: string
  users: number
  week_new: number
  month_new: number
  games: number
}

const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * 86_400_000).toISOString().slice(0, 10)
const sum = (rows: Row[], pick: (r: Row) => number) => rows.reduce((n, r) => n + pick(r), 0)

/** n 日後に開いた割合。まだ n 日後が終わっていない人は、母数に入れない */
export function retention(rows: Row[], n: number, today: string): { base: number; back: number } {
  const ready = rows.filter((r) => addDays(r.first, n) < today)
  return { base: sum(ready.filter((r) => r.day === r.first), (r) => r.users), back: sum(ready.filter((r) => r.day === addDays(r.first, n)), (r) => r.users) }
}

/** key ごとにまとめる（古い順） */
export function groupBy(rows: Row[], key: (r: Row) => string): [string, Row[]][] {
  const m = new Map<string, Row[]>()
  for (const r of rows) m.set(key(r), [...(m.get(key(r)) ?? []), r])
  return [...m].sort(([a], [b]) => (a < b ? -1 : 1))
}

export function report(rows: Row[], today: string): string {
  if (rows.length === 0) return 'まだ記録がありません。'
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%（${b}人中${a}人）` : 'まだ出せません')
  const by = (pick: (r: Row) => string) => groupBy(rows, pick).map(([k, r]) => `${k} ${sum(r, (x) => x.users)}`).join(' / ')
  return [
    '■ 1か月の利用者',
    ...groupBy(rows, (r) => r.day.slice(0, 7)).map(([m, r]) => `${m}  ${sum(r, (x) => x.month_new)}人  対局 ${sum(r, (x) => x.games)}`),
    '',
    '■ 1日の利用者（直近14日）',
    ...groupBy(rows, (r) => r.day).slice(-14).map(([d, r]) => `${d}  ${sum(r, (x) => x.users)}人（新しい人 ${sum(r.filter((x) => x.first === d), (x) => x.users)}）  対局 ${sum(r, (x) => x.games)}`),
    '',
    '■ 続いている割合',
    ...[1, 7, 30].map((n) => {
      const { base, back } = retention(rows, n, today)
      return `${n}日後  ${pct(back, base)}`
    }),
    '',
    `■ 端末（のべ）  ${by((r) => r.os)}`,
    `■ 開き方（のべ）  ${by((r) => r.via)}`,
  ].join('\n')
}
