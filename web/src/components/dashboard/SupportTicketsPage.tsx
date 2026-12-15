import { useEffect, useState, type FormEvent } from 'react'
import { useAuth } from '../../auth/AuthContext'
import { Link, useSearchParams } from 'react-router-dom'
import './support-tickets.css'

type Status = 'open' | 'in_progress' | 'resolved' | 'closed'
type Priority = 'low' | 'medium' | 'high' | 'urgent'
type Role = 'owner' | 'admin' | 'agent' | 'viewer'
type Api = ReturnType<typeof useAuth>['apiRequest']
const statuses: Status[] = ['open', 'in_progress', 'resolved', 'closed']
const priorities: Priority[] = ['low', 'medium', 'high', 'urgent']
const label = (v: string) => v.replaceAll('_', ' ').replace(/^./, c => c.toUpperCase())
const date = (v: string) => new Date(v).toLocaleString()
const errorText = (e: unknown) => e instanceof Error ? e.message : 'Request failed. Please retry.'
interface Summary { _id: string; sourceConversationId?: string | null; subject: string; customerId: string; customerName: string; priority: Priority; status: Status; assignedTo: string | null; revision: number; updatedAt: string }
interface Ticket extends Summary { description: string; createdAt: string; resolvedAt: string | null; closedAt: string | null; activity: { actorName: string; at: string; kind: string; message: string }[] }
interface CustomerOption { _id: string; displayName: string; email?: string | null }
interface Assignee { _id: string; fullName: string }
interface Options { customers: CustomerOption[]; assignees: Assignee[]; customerPages: number }
interface ListResult { tickets: Summary[]; total: number; page: number; pages: number; counts: Partial<Record<Status, number>> }

export function SupportTicketsPage() {
  const { activeWorkspace, activeWorkspaceRole, user, apiRequest } = useAuth()
  if (!activeWorkspace || !activeWorkspaceRole || !user) return <p>Select a workspace to manage tickets.</p>
  return <TicketWorkspace key={`${activeWorkspace.id}:${user.id}:${activeWorkspaceRole}`} workspaceId={activeWorkspace.id} workspaceName={activeWorkspace.name} role={activeWorkspaceRole} userId={user.id} api={apiRequest}/>
}

function TicketWorkspace({ workspaceId, workspaceName, role, userId, api }: { workspaceId: string; workspaceName: string; role: Role; userId: string; api: Api }) {
  const path = `/workspaces/${workspaceId}/tickets`
  const [data, setData] = useState<ListResult | null>(null)
  const [options, setOptions] = useState<Options | null>(null)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [priority, setPriority] = useState('')
  const [mine, setMine] = useState(false)
  const [page, setPage] = useState(1)
  const [refresh, setRefresh] = useState(0)
  const [params] = useSearchParams()
  const requested = params.get('ticket')
  const linkedId = params.get('workspace') === workspaceId && requested && /^[a-fA-F0-9]{24}$/.test(requested) ? requested : null
  const [selected, setSelected] = useState<string | null>(linkedId)
  useEffect(() => { if (linkedId) setSelected(linkedId) }, [linkedId])
  const [detail, setDetail] = useState<Ticket | null>(null)
  const [showCreate, setShowCreate] = useState(false)
  const [loading, setLoading] = useState(true)
  const [detailLoading, setDetailLoading] = useState(false)
  const [error, setError] = useState('')
  const [detailError, setDetailError] = useState('')
  const [optionsError, setOptionsError] = useState('')
  const [notice, setNotice] = useState('')
  const canWrite = role !== 'viewer'
  const name = (id: string | null) => id ? options?.assignees.find(a => a._id === id)?.fullName ?? 'Unavailable member' : 'Unassigned'

  useEffect(() => {
    let cancelled = false
    setLoading(true); setError('')
    const query = new URLSearchParams({ page: String(page), limit: '20' })
    if (search.trim()) query.set('search', search.trim())
    if (status) query.set('status', status)
    if (priority) query.set('priority', priority)
    if (mine) query.set('mine', 'true')
    const timer = window.setTimeout(() => {
      void api<ListResult>(`${path}?${query}`).then(result => { if (!cancelled) setData(result) }).catch(e => { if (!cancelled) { setData(null); setError(errorText(e)) } }).finally(() => { if (!cancelled) setLoading(false) })
    }, 180)
    return () => { cancelled = true; window.clearTimeout(timer) }
  }, [api, path, page, search, status, priority, mine, refresh])
  useEffect(() => {
    let cancelled = false
    setOptionsError('')
    void api<Options>(`${path}/options`).then(result => { if (!cancelled) setOptions(result) }).catch(e => { if (!cancelled) { setOptions(null); setOptionsError(errorText(e)) } })
    return () => { cancelled = true }
  }, [api, path, refresh])
  useEffect(() => {
    let cancelled = false
    setDetail(null); setDetailError(''); setDetailLoading(false)
    if (!selected) return
    setDetailLoading(true)
    void api<{ ticket: Ticket }>(`${path}/${selected}`).then(result => { if (!cancelled) setDetail(result.ticket) }).catch(e => { if (!cancelled) setDetailError(errorText(e)) }).finally(() => { if (!cancelled) setDetailLoading(false) })
    return () => { cancelled = true }
  }, [api, path, selected, refresh])
  function changed(ticket: Ticket, message: string) {
    setSelected(ticket._id); setDetail(ticket); setShowCreate(false); setNotice(message); setRefresh(v => v + 1)
  }
  return <div className="st-page">
    <div className="page-heading-row"><div><div className="eyebrow">SUPPORT OPERATIONS</div><h1>Support tickets</h1><p>Track customer requests and coordinate resolutions for {workspaceName}.</p></div><div className="st-actions"><button type="button" className="button button-secondary" onClick={() => setRefresh(v => v + 1)}>Refresh</button>{canWrite && <button type="button" className="button button-primary" onClick={() => { setShowCreate(v => !v); setNotice('') }}>{showCreate ? 'Cancel' : '+ New ticket'}</button>}</div></div>
    {error && <p className="st-error" role="alert">{error}</p>}{optionsError && <p className="st-error" role="alert">Could not load assignment options: {optionsError}</p>}{notice && <p className="st-notice" role="status">{notice}</p>}
    <div className="st-summary">{statuses.map(s => <section className="panel st-panel" key={s}><span>{label(s)}</span><strong>{data && !loading ? data.counts[s] ?? 0 : '—'}</strong><small>Workspace total</small></section>)}</div>
    {showCreate && canWrite && <CreateTicket path={path} api={api} userId={userId} role={role} assignees={options?.assignees ?? []} onCreated={t => changed(t, 'Ticket created.')} />}
    <section className="panel st-panel"><h2>Ticket directory</h2><div className="st-filters"><input aria-label="Search tickets" placeholder="Search subject or customer…" maxLength={100} value={search} onChange={e => {setSearch(e.target.value); setPage(1)}}/><select aria-label="Status filter" value={status} onChange={e => {setStatus(e.target.value); setPage(1)}}><option value="">All statuses</option>{statuses.map(v => <option key={v} value={v}>{label(v)}</option>)}</select><select aria-label="Priority filter" value={priority} onChange={e => {setPriority(e.target.value); setPage(1)}}><option value="">All priorities</option>{priorities.map(v => <option key={v} value={v}>{label(v)}</option>)}</select><label className="st-check"><input type="checkbox" checked={mine} onChange={e => {setMine(e.target.checked); setPage(1)}}/> Assigned to me</label></div>
    {loading ? <p role="status">Loading tickets…</p> : <><div className="st-table"><table><thead><tr><th>Ticket</th><th>Customer</th><th>Priority</th><th>Status</th><th>Assignee</th><th>Updated</th></tr></thead><tbody>{data?.tickets.map(t => <tr key={t._id}><td><button type="button" className="text-button" onClick={() => {setSelected(t._id); setShowCreate(false)}}>{t.subject}</button><small>#{t._id.slice(-8)}</small></td><td>{t.customerName}</td><td><span className={`st-pill st-${t.priority}`}>{label(t.priority)}</span></td><td><span className={`st-pill st-${t.status}`}>{label(t.status)}</span></td><td>{name(t.assignedTo)}</td><td>{date(t.updatedAt)}</td></tr>)}{!data?.tickets.length && <tr><td colSpan={6}>{error ? 'Ticket data unavailable.' : 'No matching tickets.'}</td></tr>}</tbody></table></div><div className="st-actions st-pager"><span>{data?.total ?? 0} matching tickets · Page {page} of {data?.pages ?? 1}</span><button type="button" className="button button-secondary" disabled={page <= 1} onClick={() => setPage(v => v - 1)}>Previous</button><button type="button" className="button button-secondary" disabled={page >= (data?.pages ?? 1)} onClick={() => setPage(v => v + 1)}>Next</button></div></>}
    </section>
    {selected && <section className="panel st-panel"><div className="st-actions st-detail-heading"><h2>Ticket details</h2><button className="button button-secondary" type="button" onClick={() => setSelected(null)}>Close details</button></div>{detailLoading && <p role="status">Loading details…</p>}{detailError && <p className="st-error" role="alert">{detailError}</p>}{detail && detail._id === selected && <TicketEditor key={`${detail._id}:${detail.revision}`} ticket={detail} api={api} path={path} role={role} userId={userId} assignees={options?.assignees ?? []} onSaved={t => changed(t, 'Ticket updated.')} />}</section>}
    <p className="st-muted">Tickets are internal support records. Notes are not sent to customers. History retains the latest 100 entries per ticket.</p>
  </div>
}

function CreateTicket({ path, api, userId, role, assignees, onCreated }: { path: string; api: Api; userId: string; role: Role; assignees: Assignee[]; onCreated: (t: Ticket) => void }) {
  const [customerSearch, setCustomerSearch] = useState('')
  const [customerPage, setCustomerPage] = useState(1)
  const [customerPages, setCustomerPages] = useState(1)
  const [customers, setCustomers] = useState<CustomerOption[]>([])
  const [customerId, setCustomerId] = useState('')
  const [subject, setSubject] = useState('')
  const [description, setDescription] = useState('')
  const [priority, setPriority] = useState<Priority>('medium')
  const [assignedTo, setAssignedTo] = useState('')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [customerError, setCustomerError] = useState('')
  useEffect(() => {
    let cancelled = false
    setLoading(true); setCustomerError(''); setCustomerId('')
    const timer = window.setTimeout(() => {
      const query = new URLSearchParams({ search: customerSearch.trim(), page: String(customerPage) })
      void api<Options>(`${path}/options?${query}`).then(r => {if (!cancelled) {setCustomers(r.customers); setCustomerPages(r.customerPages)}}).catch(e => {if (!cancelled) {setCustomers([]); setCustomerError(errorText(e))}}).finally(() => {if (!cancelled) setLoading(false)})
    }, 180)
    return () => {cancelled = true; window.clearTimeout(timer)}
  }, [api, path, customerSearch, customerPage])
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (busy || loading || !customerId) return
    setBusy(true); setError('')
    try { const result = await api<{ ticket: Ticket }>(path, {method:'POST', body:JSON.stringify({customerId,subject,description,priority,assignedTo:assignedTo || null})}); onCreated(result.ticket) }
    catch(e) {setError(errorText(e))} finally {setBusy(false)}
  }
  return <section className="panel st-panel"><h2>New support ticket</h2>{error && <p className="st-error" role="alert">{error}</p>}{customerError && <p className="st-error" role="alert">{customerError}</p>}<form className="st-form" onSubmit={submit}><fieldset disabled={busy}><label>Find customer<input maxLength={100} value={customerSearch} onChange={e => {setCustomerSearch(e.target.value);setCustomerPage(1)}} placeholder="Name or email"/></label><label>Customer<select required value={customerId} disabled={loading} onChange={e => setCustomerId(e.target.value)}><option value="">{loading ? 'Loading customers…' : 'Choose an existing customer'}</option>{customers.map(c => <option key={c._id} value={c._id}>{c.displayName}{c.email ? ` (${c.email})` : ''}</option>)}</select></label><div className="st-actions"><span>Customer page {customerPage} / {customerPages}</span><button type="button" className="button button-secondary" disabled={loading || customerPage <= 1} onClick={() => setCustomerPage(v => v - 1)}>Previous</button><button type="button" className="button button-secondary" disabled={loading || customerPage >= customerPages} onClick={() => setCustomerPage(v => v + 1)}>Next</button></div><label>Subject<input required minLength={2} maxLength={160} value={subject} onChange={e => setSubject(e.target.value)}/></label><label>Description<textarea required rows={4} maxLength={8000} value={description} onChange={e => setDescription(e.target.value)}/></label><div className="st-fields"><label>Priority<select value={priority} onChange={e => setPriority(e.target.value as Priority)}>{priorities.map(v => <option key={v} value={v}>{label(v)}</option>)}</select></label><label>Assign to<select value={assignedTo} onChange={e => setAssignedTo(e.target.value)}><option value="">Unassigned</option>{assignees.filter(a => role !== 'agent' || a._id === userId).map(a => <option key={a._id} value={a._id}>{a.fullName}{a._id === userId ? ' (me)' : ''}</option>)}</select></label></div><button className="button button-primary" type="submit" disabled={busy || loading || !customerId}>{busy ? 'Creating…' : 'Create ticket'}</button></fieldset></form></section>
}

function TicketEditor({ ticket, path, api, role, userId, assignees, onSaved }: {ticket: Ticket; path: string; api: Api; role: Role; userId: string; assignees: Assignee[]; onSaved:(t: Ticket)=>void}) {
  const [status,setStatus] = useState(ticket.status)
  const [priority,setPriority] = useState(ticket.priority)
  const [assignedTo,setAssignedTo] = useState(ticket.assignedTo ?? '')
  const [note,setNote] = useState('')
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const canEdit = role === 'owner' || role === 'admin' || (role === 'agent' && (!ticket.assignedTo || ticket.assignedTo === userId))
  const validStatuses = ticket.status === 'closed' ? ['closed','open'] : ticket.status === 'resolved' ? ['resolved','open','closed'] : statuses
  const validAssignees = assignees.filter(a => role !== 'agent' || a._id === userId)
  const currentMissing = ticket.assignedTo && !validAssignees.some(a => a._id === ticket.assignedTo)
  const dirty = status !== ticket.status || priority !== ticket.priority || assignedTo !== (ticket.assignedTo ?? '') || !!note.trim()
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (!canEdit || busy || !dirty) return
    setBusy(true); setError('')
    const patch: Record<string, unknown> = {revision:ticket.revision}
    if (status !== ticket.status) patch.status = status
    if (priority !== ticket.priority) patch.priority = priority
    if (assignedTo !== (ticket.assignedTo ?? '')) patch.assignedTo = assignedTo || null
    if (note.trim()) patch.note = note.trim()
    try {const result = await api<{ticket:Ticket}>(`${path}/${ticket._id}`, {method:'PATCH',body:JSON.stringify(patch)}); onSaved(result.ticket)}
    catch(e) {setError(errorText(e))} finally {setBusy(false)}
  }
  return <div className="st-detail"><h3>{ticket.subject}</h3><p className="st-muted">#{ticket._id.slice(-8)} · {ticket.customerName} · Created {date(ticket.createdAt)}</p><p className="st-description">{ticket.description}</p>{ticket.sourceConversationId && <p className="st-muted">Linked conversation: <Link className="ct-source-link" to={`/conversations?workspace=${encodeURIComponent(path.split("/")[2])}&conversation=${encodeURIComponent(ticket.sourceConversationId)}`}>Open conversation #{ticket.sourceConversationId.slice(-8)}</Link></p>}<p className="st-muted">{ticket.resolvedAt ? `Resolved: ${date(ticket.resolvedAt)}. ` : ''}{ticket.closedAt ? `Closed: ${date(ticket.closedAt)}.` : ''}</p>{!canEdit && <p className="st-muted">Read-only: you cannot modify this ticket.</p>}{error && <p className="st-error" role="alert">{error}</p>}<form className="st-form" onSubmit={save}><fieldset disabled={!canEdit || busy}><div className="st-fields"><label>Status<select value={status} onChange={e => setStatus(e.target.value as Status)}>{validStatuses.map(v => <option key={v} value={v}>{label(v)}</option>)}</select></label><label>Priority<select value={priority} onChange={e => setPriority(e.target.value as Priority)}>{priorities.map(v => <option key={v} value={v}>{label(v)}</option>)}</select></label><label>Assignee<select value={assignedTo} onChange={e => setAssignedTo(e.target.value)}><option value="">Unassigned</option>{currentMissing && <option value={ticket.assignedTo ?? ''}>Current member (unavailable)</option>}{validAssignees.map(a => <option key={a._id} value={a._id}>{a.fullName}{a._id === userId ? ' (me)' : ''}</option>)}</select></label></div><label>Internal note<textarea rows={3} maxLength={3000} value={note} onChange={e => setNote(e.target.value)} placeholder="Add troubleshooting or resolution details…"/></label><button className="button button-primary" type="submit" disabled={!dirty || busy || !canEdit}>{busy ? 'Saving…' : 'Save changes'}</button></fieldset></form><h3>Activity history</h3><div className="st-history">{[...ticket.activity].reverse().map((event,i) => <article key={`${event.at}-${i}`}><strong>{event.actorName} · {label(event.kind)}</strong><small>{date(event.at)}</small><p>{event.message}</p></article>)}</div></div>
}
