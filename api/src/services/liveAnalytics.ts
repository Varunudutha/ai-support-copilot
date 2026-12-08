export type ConversationRow = {
  _id: { day: string; status: string; channel: string }
  count: number
}
export type MessageRow = { _id: { day: string; sender: string }; count: number }

export function summarizeAnalytics(dates: string[], previousDates: string[], rows: ConversationRow[], messages: MessageRow[]) {
  const current = new Map(dates.map(d => [d, 0]))
  const previous = new Map(previousDates.map(d => [d, 0]))
  const status = { open: 0, pending: 0, closed: 0 }
  const channels = { dashboard: 0, widget: 0 }
  const daily = new Map(dates.map(date => [date, { date, conversations: 0, customer: 0, assistant: 0, agent: 0, system: 0 }]))
  const totals = { customer: 0, assistant: 0, agent: 0, system: 0 }
  for (const row of rows) {
    const { day, status: state, channel } = row._id
    if (current.has(day)) {
      current.set(day, (current.get(day) ?? 0) + row.count)
      const d = daily.get(day)!
      d.conversations += row.count
      if (state === 'open' || state === 'pending' || state === 'closed') status[state] += row.count
      if (channel === 'dashboard' || channel === 'widget') channels[channel] += row.count
    } else if (previous.has(day)) {
      previous.set(day, (previous.get(day) ?? 0) + row.count)
    }
  }
  for (const row of messages) {
    const d = daily.get(row._id.day)
    const sender = row._id.sender
    if (!d || (sender !== 'customer' && sender !== 'assistant' && sender !== 'agent' && sender !== 'system')) continue
    d[sender] += row.count
    totals[sender] += row.count
  }
  const nowCounts = [...current.values()]
  const prevCounts = [...previous.values()]
  const total = nowCounts.reduce((a,b) => a+b,0)
  const previousTotal = prevCounts.reduce((a,b) => a+b,0)
  const replies = totals.assistant + totals.agent
  return {
    total, previousTotal, status, channels, messages: totals,
    aiReplyShare: replies ? totals.assistant / replies * 100 : null,
    closedShare: total ? status.closed / total * 100 : null,
    chart: { dates, current: nowCounts, previous: prevCounts },
    daily: [...daily.values()],
  }
}
