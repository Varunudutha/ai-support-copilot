export const dashboardRanges = [7, 30, 90] as const
export type DashboardDays = typeof dashboardRanges[number]
const DAY = 86_400_000

export function dashboardPeriod(days: DashboardDays, now = new Date()) {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  const end = today + DAY
  const start = end - days * DAY
  const previousStart = start - days * DAY
  const dates = (from: number) => Array.from({ length: days }, (_, i) =>
    new Date(from + i * DAY).toISOString().slice(0, 10))
  return {
    start: new Date(start), end: new Date(end), previousStart: new Date(previousStart),
    currentDates: dates(start), previousDates: dates(previousStart),
  }
}

export function fillDailyCounts(dates: string[], rows: { _id: string; count: number }[]) {
  const counts = new Map(rows.map(row => [row._id, row.count]))
  return dates.map(date => counts.get(date) ?? 0)
}
