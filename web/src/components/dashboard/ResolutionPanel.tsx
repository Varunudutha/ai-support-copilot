export function ResolutionPanel({ status }: { status: { open: number; pending: number; closed: number } }) {
  const total = status.open + status.pending + status.closed
  const percent = (n: number) => total ? 100 * n / total : 0
  const rows = [
    { name: 'Closed', count: status.closed, color: '#5b6cf5' },
    { name: 'Pending', count: status.pending, color: '#f59e0b' },
    { name: 'Open', count: status.open, color: '#94a3b8' },
  ]
  const closedEnd = percent(status.closed)
  const pendingEnd = closedEnd + percent(status.pending)
  const background = total ? `conic-gradient(#5b6cf5 0% ${closedEnd}%, #f59e0b ${closedEnd}% ${pendingEnd}%, #94a3b8 ${pendingEnd}% 100%)` : '#e2e8f0'
  return <section className="panel resolution-panel">
    <div className="panel-heading"><div><h2>Conversation status</h2><p>Current status of conversations created in this period.</p></div></div>
    <div className="resolution-content">
      <div className="donut-chart" style={{ background }} role="img" aria-label={`${status.closed} closed, ${status.pending} pending, ${status.open} open`}>
        <div className="donut-center"><strong>{total}</strong><span>Conversations</span></div>
      </div>
      <div className="resolution-legend">{rows.map(row => <div key={row.name}><i className="legend-dot" style={{ background: row.color }} /><span>{row.name}</span><strong>{row.count}</strong></div>)}</div>
    </div>
    <div className="resolution-footer">{total ? `${percent(status.closed).toFixed(1)}% currently closed` : 'No conversations in this period'}</div>
  </section>
}

export function AgentHealthPanel({ documents, readyDocuments, activeAgents }: { documents: number; readyDocuments: number; activeAgents: number }) {
  return <section className="panel topics-panel">
    <div className="panel-heading"><div><h2>Workspace resources</h2><p>All-time workspace counts.</p></div></div>
    <div className="topic-list">
      <div className="topic-row"><div className="topic-meta"><strong>Knowledge documents ready</strong><span>{readyDocuments} / {documents}</span></div><div className="topic-track"><span className="topic-indigo" style={{width: `${documents ? readyDocuments / documents * 100 : 0}%`}} /></div></div>
      <div className="topic-row"><div className="topic-meta"><strong>Active support members</strong><span>{activeAgents}</span></div></div>
    </div>
  </section>
}
