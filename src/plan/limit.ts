/**
 * 無料版の回数制限：1日に始められる対局は 3 回まで（無制限版なら制限なし）
 *
 * 「始めた対局」は保存してある対局の開始時刻（startedAt）で数える。途中でやめた対局も1回に数える。
 * 「続きから」で再開するのは新しい対局ではないので数えない。日付の区切りは端末の時計の 0 時。
 * 回数は保存しない。保存してある対局から毎回数え直す。
 */

export const FREE_GAMES_PER_DAY = 3

/**
 * 回数制限をかけるか。今は止めている（2026-12-18：作者が自分で打てなくなったため一時的に）。
 * false の間は、購入コードがなくても無制限版と同じに扱う（usePlan）。戻すときは true にする。
 */
export const FREE_LIMIT_ENABLED = false

/** 2つの時刻が、端末の時刻で同じ日か */
export function sameLocalDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}

/** 今日始めた対局の数 */
export function gamesStartedToday(games: { startedAt: string }[], now: Date): number {
  return games.filter((g) => sameLocalDay(new Date(g.startedAt), now)).length
}

/** 今日あと何回始められるか（無制限版なら null） */
export function remainingToday(games: { startedAt: string }[], now: Date, unlimited: boolean): number | null {
  if (unlimited) return null
  return Math.max(0, FREE_GAMES_PER_DAY - gamesStartedToday(games, now))
}
