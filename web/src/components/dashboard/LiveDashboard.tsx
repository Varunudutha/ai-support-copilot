import { useEffect, useMemo, useState } from 'react'
import { Activity, MessageSquareText, Plus, RefreshCw, Sparkles, Users } from 'lucide-react'
import { useAuth } from '../../auth/AuthContext'
import type { ChartRange, Conversation } from '../../data/dashboard'
import { ConversationChart } from './ConversationChart'
import { ConversationTable } from './ConversationTable'
import { MetricCard } from './MetricCard'
import { AgentHealthPanel, ResolutionPanel } from './ResolutionPanel'

type DashboardData = {
  days: number; generatedAt: string; total: number; previousTotal: number
  status: { open: number; pending: number; closed: number }
  aiMessages: number; customers: number; documents: number; readyDocuments: number; activeAgents: number
  chart: { dates: string[]; current: number[]; previous: number[] }
  recent: { id: string; customer: string; email: string; subject: string; channel: string; status: string; lastMessageAt: string }[]
}
const dayOptions = { '7 days': 7, '30 days': 30, '90 days': 90 }

export function LiveDashboard({ range, setRange, search, onViewAll, firstName }: {
  range: ChartRange; setRange: (value: ChartRange) => void; search: string; onViewAll: () => void; firstName: string
}) {
  const { activeWorkspace, apiRequest } = useAuth()
  const workspaceId = activeWorkspace?.id ?? ''
  const [data, setData] = useState<DashboardData | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [revision, setRevision] = useState(0)
  const days = dayOptions[range]
  useEffect(() => {
    let cancelled = false
    setData(null)
    setError('')
    setLoading(true)
    if (!workspaceId) { setLoading(false); return }
    void apiRequest<DashboardData>(`/workspaces/${workspaceId}/analytics/dashboard?days=${days}`)
      .then(result => { if (!cancelled) setData(result) })
      .catch(cause => { if (!cancelled) setError(cause instanceof Error ? cause.message : 'Unable to load dashboard.') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [workspaceId, days, revision, apiRequest])

  const recent = useMemo<Conversation[]>(() => (data?.recent ?? []).map((item, i): Conversation => ({
    id: '#' + item.id.slice(-8), customer: item.customer, email: item.email,
    initials: item.customer.split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase() ?? '').join('') || '?',
    subject: item.subject, channel: item.channel === 'widget' ? 'Website chat' : 'Dashboard',
    time: new Date(item.lastMessageAt).toLocaleString(),
    status: item.status === 'closed' ? 'Closed' : item.status === 'pending' ? 'Pending' : 'Open',
    tone: (['violet', 'blue', 'amber', 'green', 'rose'] as const)[i % 5],
  })).filter(item => [item.customer, item.email, item.subject, item.id, item.status].some(value => value.toLowerCase().includes(search.trim().toLowerCase()))), [data, search])
  const fmt = (value: number) => value.toLocaleString()
  const validData = data?.days === days ? data : null
  const change = validData && validData.previousTotal > 0 ? (validData.total - validData.previousTotal) / validData.previousTotal * 100 : null

  function exportReport() {
    if (!validData) return
    const report = [['Metric', 'Value'], ['Days', days], ['Timezone', 'UTC'], ['Conversations created', validData.total], ['Previous period', validData.previousTotal], ['Open', validData.status.open], ['Pending', validData.status.pending], ['Closed', validData.status.closed], ['AI messages', validData.aiMessages], ['Customers (all time)', validData.customers], ['Knowledge ready (all time)', validData.readyDocuments]]
    const csv = report.map(row => row.join(',')).join('\r\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }))
    const link = document.createElement('a'); link.href = url; link.download = `copilot-dashboard-${days}d.csv`; link.click(); URL.revokeObjectURL(url)
  }
  return <>
    <div className="page-heading-row">
      <div><div className="eyebrow page-eyebrow">LIVE WORKSPACE OVERVIEW</div><h1>Welcome, {firstName} <span>✦</span></h1><p>Actual support activity for {activeWorkspace?.name ?? 'your workspace'}.</p></div>
      <div className="page-actions">
        <button className="button button-secondary" onClick={() => setRevision(v => v + 1)} disabled={loading}><RefreshCw size={15} /> Refresh</button>
        <button className="button button-secondary" onClick={exportReport} disabled={!validData}>Export CSV</button>
        <button className="button button-primary" onClick={onViewAll}><Plus size={16} /> View conversations</button>
      </div>
    </div>
    {error ? <section className="panel" role="alert" style={{padding: 24}}><p>{error}</p><button className="button button-secondary" onClick={() => setRevision(v => v + 1)}>Retry</button></section>
      : !validData ? <section className="panel" role="status" style={{padding: 24}}>{loading ? 'Loading workspace statistics…' : 'No workspace selected.'}</section>
      : <>
        <div className="metrics-grid">
          <MetricCard label="Conversations created" value={fmt(validData.total)} change={change === null ? undefined : `${Math.abs(change).toFixed(1)}%`} positive={(change ?? 0) >= 0} comparison={`Last ${range} · previous period: ${validData.previousTotal}`} icon={<MessageSquareText size={18} />} iconTone="metric-icon-indigo" />
          <MetricCard label="Open and pending" value={fmt(validData.status.open + validData.status.pending)} comparison={`Currently unresolved · created in last ${range}`} icon={<Activity size={18} />} iconTone="metric-icon-blue" />
          <MetricCard label="AI replies" value={fmt(validData.aiMessages)} comparison={`Messages sent in last ${range}`} icon={<Sparkles size={18} />} iconTone="metric-icon-violet" />
          <MetricCard label="Total customers" value={fmt(validData.customers)} comparison="All-time workspace contacts" icon={<Users size={18} />} iconTone="metric-icon-green" />
        </div>
        <div className="analytics-grid"><div className="analytics-main"><ConversationChart range={range} setRange={setRange} series={validData.chart} /></div><div className="analytics-side"><ResolutionPanel status={validData.status} /></div></div>
        <div className="lower-grid"><div className="lower-main"><ConversationTable conversations={recent} onViewAll={onViewAll} /></div><div className="lower-side"><AgentHealthPanel documents={validData.documents} readyDocuments={validData.readyDocuments} activeAgents={validData.activeAgents} /></div></div>
        <div className="dashboard-footnote"><span>UTC day boundaries · latest 8 conversations across all dates</span><span>Updated {new Date(validData.generatedAt).toLocaleString()}</span></div>
      </>}
  </>
}
