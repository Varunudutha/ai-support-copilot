import { describe, expect, it } from 'vitest'
import { summarizeAnalytics } from '../src/services/liveAnalytics.js'
const dates = ['2026-12-07','2026-12-08']
const previous = ['2026-12-05','2026-12-06']

describe('live analytics summaries', () => {
  it('separates the current cohort from the prior period and fills missing days', () => {
    const result = summarizeAnalytics(dates, previous, [
      { _id: { day: dates[1], status: 'pending', channel: 'widget' }, count: 3 },
      { _id: { day: previous[0], status: 'closed', channel: 'dashboard' }, count: 2 },
    ], [])
    expect(result.chart.current).toEqual([0,3])
    expect(result.chart.previous).toEqual([2,0])
    expect(result.total).toBe(3)
    expect(result.previousTotal).toBe(2)
    expect(result.status).toEqual({open:0,pending:3,closed:0})
    expect(result.channels).toEqual({dashboard:0,widget:3})
  })
  it('counts only messages in the selected period and excludes customer/system from reply share', () => {
    const result = summarizeAnalytics(dates, previous, [], [
      { _id: { day: dates[0], sender: 'assistant' }, count: 3 },
      { _id: { day: dates[1], sender: 'agent' }, count: 1 },
      { _id: { day: dates[1], sender: 'customer' }, count: 5 },
      { _id: { day: dates[1], sender: 'system' }, count: 2 },
      { _id: { day: previous[1], sender: 'assistant' }, count: 9 },
    ])
    expect(result.messages).toEqual({customer:5,assistant:3,agent:1,system:2})
    expect(result.aiReplyShare).toBe(75)
    expect(result.daily[0].assistant).toBe(3)
  })
  it('does not represent missing denominators as measured zero percent', () => {
    const result = summarizeAnalytics(dates, previous, [], [])
    expect(result.aiReplyShare).toBeNull()
    expect(result.closedShare).toBeNull()
    expect(result.daily).toHaveLength(2)
  })
  it('calculates current closure share without claiming AI resolution', () => {
    const result = summarizeAnalytics(dates, previous, [
      { _id: { day: dates[0], status: 'closed', channel: 'dashboard' }, count: 2 },
      { _id: { day: dates[0], status: 'open', channel: 'dashboard' }, count: 3 },
    ], [])
    expect(result.closedShare).toBe(40)
  })
})
