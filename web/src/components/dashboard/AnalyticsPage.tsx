import { useEffect, useState } from 'react'
import { Activity, Download, Headset, MessageSquareText, RefreshCw, Sparkles } from 'lucide-react'
import { useAuth } from '../../auth/AuthContext'
import type { ChartRange } from '../../data/dashboard'
import { ConversationChart } from './ConversationChart'
import { MetricCard } from './MetricCard'
import { ResolutionPanel } from './ResolutionPanel'
import './live-analytics.css'

type Day = { date: string; conversations: number; customer: number; assistant: number; agent: number; system: number }
type Report = {
  days: number; timezone: string; generatedAt: string; start: string; endExclusive: string;
  total: number; previousTotal: number; status: { open: number; pending: number; closed: number };
  channels: { dashboard: number; widget: number };
  messages: { customer: number; assistant: number; agent: number; system: number };
  aiReplyShare: number | null; closedShare: number | null;
  chart: { dates: string[]; current: number[]; previous: number[] }; daily: Day[];
}
const fmt = (n: number) => n.toLocaleString()
const percent = (n: number | null) => n === null ? 'Not available' : `${n.toFixed(1)}%`

function Breakdown({ title, caption, entries }: {title:string;caption:string;entries:{label:string;value:number;color:string}[]}) {
  const total = entries.reduce((sum, x) => sum+x.value,0)
  return <section className="panel live-report-panel"><h2>{title}</h2><p>{caption}</p>
    {entries.map(x => <div className="live-report-breakdown" key={x.label}><div><strong>{x.label}</strong><span>{fmt(x.value)} {total ? `(${(x.value/total*100).toFixed(1)}%)` : ''}</span></div><div className="live-report-track"><span style={{width:`${total ? x.value/total*100 : 0}%`,background:x.color}} /></div></div>)}
    {!total && <p>No activity recorded for this period.</p>}
  </section>
}

export function AnalyticsPage() {
  const { activeWorkspace, apiRequest } = useAuth()
  const workspaceId = activeWorkspace?.id ?? ''
  const [range,setRange] = useState<ChartRange>('30 days')
  const days = range === '7 days' ? 7 : range === '90 days' ? 90 : 30
  const [revision,setRevision] = useState(0)
  const [data,setData] = useState<Report|null>(null)
  const [error,setError] = useState('')
  const [loading,setLoading] = useState(true)
  useEffect(() => {
    let cancelled = false
    setData(null); setError(''); setLoading(true)
    if (!workspaceId) { setLoading(false); return }
    void apiRequest<Report>(`/workspaces/${workspaceId}/analytics/live-report?days=${days}`)
      .then(result => { if (!cancelled) setData(result) })
      .catch(cause => { if (!cancelled) setError(cause instanceof Error ? cause.message : 'Unable to load analytics.') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  },[workspaceId,apiRequest,days,revision])
  const report = data?.days === days ? data : null
  function exportCsv() {
    if (!report || loading) return
    const rows: (string|number)[][] = [
      ['Metric','Value'], ['Period start UTC',report.start],['Period end exclusive UTC',report.endExclusive],
      ['Conversations created',report.total],['Previous period',report.previousTotal],
      ['Currently open',report.status.open],['Currently pending',report.status.pending],['Currently closed',report.status.closed],
      ['Dashboard conversations',report.channels.dashboard],['Widget conversations',report.channels.widget],
      ['Customer messages',report.messages.customer],['AI replies',report.messages.assistant],['Agent replies',report.messages.agent],['System messages',report.messages.system],
      ['AI share of support replies',percent(report.aiReplyShare)],['Current closure share',percent(report.closedShare)],
      [],['UTC date','Conversations created','Customer messages','AI replies','Agent replies','System messages'],
      ...report.daily.map(d => [d.date,d.conversations,d.customer,d.assistant,d.agent,d.system]),
    ]
    const csv = rows.map(row => row.map(v => `"${String(v).replace(/"/g,'""')}"`).join(',')).join('\r\n')
    const url = URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8;'}))
    const a = document.createElement('a'); a.href=url; a.download=`copilot-analytics-${report.days}d.csv`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url),1000)
  }
  return <section className="live-report">
    <div className="page-heading-row"><div><div className="eyebrow">WORKSPACE REPORTING</div><h1>Analytics</h1><p>Measured support activity for {activeWorkspace?.name ?? 'your workspace'}.</p></div><div className="page-actions"><button className="button button-secondary" disabled={loading} onClick={()=>setRevision(n=>n+1)}><RefreshCw size={15}/> Refresh</button><button className="button button-primary" disabled={!report || loading} onClick={exportCsv}><Download size={15}/> Export CSV</button></div></div>
    <div className="live-report-toolbar"><span>Reporting period · UTC</span><div className="range-switcher" role="group" aria-label="Reporting period">{(['7 days','30 days','90 days'] as const).map(v=><button key={v} type="button" className={range===v?'range-option range-option-active':'range-option'} aria-pressed={range===v} onClick={()=>setRange(v)}>{v}</button>)}</div></div>
    {loading ? <div className="panel live-report-panel" role="status">Loading analytics…</div> : error ? <div className="panel live-report-panel" role="alert"><p>{error}</p><button className="button button-secondary" onClick={()=>setRevision(n=>n+1)}>Retry</button></div> : !report ? <div className="panel live-report-panel">Select a workspace.</div> : <>
      <div className="metrics-grid">
        <MetricCard label="Conversations created" value={fmt(report.total)} comparison={`Previous period: ${fmt(report.previousTotal)}`} icon={<MessageSquareText size={18}/>} iconTone="metric-icon-indigo"/>
        <MetricCard label="AI replies" value={fmt(report.messages.assistant)} comparison="Assistant messages sent in period" icon={<Sparkles size={18}/>} iconTone="metric-icon-violet"/>
        <MetricCard label="Human replies" value={fmt(report.messages.agent)} comparison="Agent messages sent in period" icon={<Headset size={18}/>} iconTone="metric-icon-blue"/>
        <MetricCard label="Currently closed" value={percent(report.closedShare)} comparison="Of conversations created in period" icon={<Activity size={18}/>} iconTone="metric-icon-green"/>
      </div>
      <div className="analytics-grid"><div className="analytics-main"><ConversationChart range={range} setRange={setRange} series={report.chart}/></div><div className="analytics-side"><ResolutionPanel status={report.status}/></div></div>
      <div className="live-report-columns">
        <Breakdown title="Conversation channels" caption="Conversations created in the selected period." entries={[{label:'Dashboard',value:report.channels.dashboard,color:'#6366f1'},{label:'Website widget',value:report.channels.widget,color:'#14b8a6'}]}/>
        <Breakdown title="Message activity" caption={`AI share of support replies: ${percent(report.aiReplyShare)} (not a resolution rate).`} entries={[{label:'Customer',value:report.messages.customer,color:'#64748b'},{label:'AI assistant',value:report.messages.assistant,color:'#6366f1'},{label:'Human agent',value:report.messages.agent,color:'#14b8a6'},{label:'System',value:report.messages.system,color:'#f59e0b'}]}/>
      </div>
      <section className="panel live-report-panel"><h2>Daily activity</h2><p>Messages are grouped by their send date, regardless of when the conversation began.</p><div className="live-report-table"><table className="conversation-table"><thead><tr><th>UTC date</th><th>Conversations</th><th>Customer</th><th>AI</th><th>Agent</th><th>System</th></tr></thead><tbody>{[...report.daily].reverse().map(d=><tr key={d.date}><td>{d.date}</td><td>{fmt(d.conversations)}</td><td>{fmt(d.customer)}</td><td>{fmt(d.assistant)}</td><td>{fmt(d.agent)}</td><td>{fmt(d.system)}</td></tr>)}</tbody></table></div></section>
      <section className="panel live-report-panel"><h2>Measurement coverage</h2><p>Customer satisfaction, first-response latency, agent-level performance and true AI resolution rate are not measured in this report. Historical status transitions are not reconstructed from current statuses. Earlier misclassified messages may affect historical counts.</p></section>
      <div className="dashboard-footnote"><span>UTC calendar days · today is partial</span><span>Updated {new Date(report.generatedAt).toLocaleString()}</span></div>
    </>}
  </section>
}
