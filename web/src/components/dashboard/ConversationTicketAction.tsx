import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/AuthContext'
import './conversation-ticket.css'

type LinkedTicket = { _id: string; subject: string; status: string; priority: string }
type Priority = 'low' | 'medium' | 'high' | 'urgent'
type Props = { conversationId: string; status: string; assignedTo: string | null }

export function ConversationTicketAction({ conversationId, status, assignedTo }: Props) {
  const { activeWorkspace, activeWorkspaceRole, user, apiRequest } = useAuth()
  const workspaceId = activeWorkspace?.id ?? ''
  const path = `/workspaces/${workspaceId}/tickets/from-conversation/${conversationId}`
  const [ticket, setTicket] = useState<LinkedTicket | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [priority, setPriority] = useState<Priority>('medium')
  const lock = useRef(false)
  const canConvert = status === 'pending' && (activeWorkspaceRole === 'owner' || activeWorkspaceRole === 'admin' || (activeWorkspaceRole === 'agent' && (!assignedTo || assignedTo === user?.id)))
  useEffect(() => {
    if (!workspaceId) return
    let cancelled = false
    setLoading(true); setError(''); setTicket(null)
    void apiRequest<{ ticket: LinkedTicket | null }>(path).then(result => { if (!cancelled) setTicket(result.ticket) }).catch(cause => { if (!cancelled) setError(cause instanceof Error ? cause.message : 'Unable to check linked ticket.') }).finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [apiRequest, path, workspaceId, reload])
  async function convert() {
    if (!canConvert || !workspaceId || lock.current || ticket || loading) return
    if (!window.confirm('Create a linked internal support ticket using this conversation and its latest customer message?')) return
    lock.current = true; setBusy(true); setError('')
    try {
      const result = await apiRequest<{ ticket: LinkedTicket; created: boolean }>(path, { method: 'POST', body: JSON.stringify({ priority }) })
      setTicket(result.ticket)
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to convert conversation. Retry or refresh.') }
    finally { lock.current = false; setBusy(false) }
  }
  if (!workspaceId) return null
  return <div className="ct-action">
    {loading ? <span className="ct-muted" role="status">Checking linked ticket…</span> : ticket ? <Link className="button button-secondary" to={`/tickets?workspace=${encodeURIComponent(workspaceId)}&ticket=${encodeURIComponent(ticket._id)}`}>Open linked ticket #{ticket._id.slice(-8)}</Link> : canConvert && !error ? <><label className="ct-priority">Ticket priority<select value={priority} disabled={busy} onChange={e => setPriority(e.target.value as Priority)}>{['low', 'medium', 'high', 'urgent'].map(value => <option key={value} value={value}>{value}</option>)}</select></label><button type="button" className="button button-secondary" disabled={busy} onClick={() => void convert()}>{busy ? 'Creating…' : 'Create ticket'}</button></> : status === 'open' && activeWorkspaceRole !== 'viewer' && !error ? <span className="ct-muted">Escalate to create a ticket.</span> : null}
    {error && <div className="ct-error" role="alert">{error} <button type="button" className="text-button" disabled={busy} onClick={() => setReload(n => n + 1)}>Retry</button></div>}
  </div>
}
