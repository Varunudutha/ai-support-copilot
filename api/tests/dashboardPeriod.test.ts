import { describe, expect, it } from 'vitest'
import { dashboardPeriod, fillDailyCounts } from '../src/services/dashboardPeriod.js'

describe('dashboard periods', () => {
  it('uses equal adjacent UTC periods including today', () => {
    const p = dashboardPeriod(7, new Date('2026-12-08T14:30:00Z'))
    expect(p.currentDates).toHaveLength(7)
    expect(p.previousDates).toHaveLength(7)
    expect(p.currentDates[0]).toBe('2026-12-02')
    expect(p.currentDates[6]).toBe('2026-12-08')
    expect(p.previousDates[6]).toBe('2026-12-01')
    expect(p.end.toISOString()).toBe('2026-12-09T00:00:00.000Z')
  })
  it('fills empty days with zero instead of sample data', () => {
    expect(fillDailyCounts(['2026-12-01', '2026-12-02'], [{ _id: '2026-12-02', count: 3 }])).toEqual([0, 3])
  })
  it('handles 30 and 90 day periods across months', () => {
    for (const days of [30, 90] as const) {
      const p = dashboardPeriod(days, new Date('2026-01-02T00:00:00Z'))
      expect(p.currentDates).toHaveLength(days)
      expect(p.previousDates).toHaveLength(days)
      expect(p.currentDates[days - 1]).toBe('2026-01-02')
    }
  })
})
