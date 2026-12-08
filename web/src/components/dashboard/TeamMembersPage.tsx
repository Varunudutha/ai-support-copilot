import { useEffect, useState, type FormEvent } from 'react'
import { useAuth } from '../../auth/AuthContext'
import './team-members.css'

type Role = 'owner' | 'admin' | 'agent' | 'viewer'
type ManagedRole = Exclude<Role, 'owner'>
type Member = { id: string; userId: string; fullName: string; email: string; role: Role; status: 'active' | 'invited' | 'suspended'; accountStatus: string; joinedAt: string }

export function TeamMembersPage() {
  const { activeWorkspace, activeWorkspaceRole, user, apiRequest } = useAuth()
  if (!activeWorkspace || !user) return null
  if (activeWorkspaceRole !== 'owner' && activeWorkspaceRole !== 'admin') return <section className="panel team-panel"><h1>Team members</h1><p>Only workspace owners and admins can manage memberships.</p></section>
  return <TeamEditor key={`${activeWorkspace.id}:${user.id}:${activeWorkspaceRole}`} workspaceId={activeWorkspace.id} workspaceName={activeWorkspace.name} actorId={user.id} actorRole={activeWorkspaceRole} apiRequest={apiRequest} />
}

function TeamEditor({ workspaceId, workspaceName, actorId, actorRole, apiRequest }: {
  workspaceId: string; workspaceName: string; actorId: string; actorRole: 'owner' | 'admin';
  apiRequest: <T>(path: string, init?: RequestInit) => Promise<T>
}) {
  const path = `/workspaces/${workspaceId}/team`
  const roles: ManagedRole[] = actorRole === 'owner' ? ['admin', 'agent', 'viewer'] : ['agent', 'viewer']
  const [members, setMembers] = useState<Member[]>([])
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<ManagedRole>('agent')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [refresh, setRefresh] = useState(0)
  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError('')
    void apiRequest<{ members: Member[] }>(path).then(result => {
      if (!cancelled) setMembers(result.members)
    }).catch(cause => {
      if (!cancelled) { setMembers([]); setError(cause instanceof Error ? cause.message : 'Unable to load team') }
    }).finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [path, apiRequest, refresh])

  async function mutate(url: string, method: 'POST' | 'PATCH', data: object): Promise<boolean> {
    if (busy || loading) return false
    setBusy(true); setError(''); setNotice('')
    try {
      const result = await apiRequest<{ message: string }>(url, { method, body: JSON.stringify(data) })
      setNotice(result.message); setLoading(true); setRefresh(n => n + 1)
      return true
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to save changes'); return false }
    finally { setBusy(false) }
  }
  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (await mutate(path, 'POST', { email: email.trim(), role })) setEmail('')
  }
  const filtered = members.filter(member => `${member.fullName} ${member.email} ${member.role} ${member.status}`.toLowerCase().includes(search.trim().toLowerCase()))
  const active = members.filter(member => member.status === 'active' && member.accountStatus === 'active')
  return <div className="team-page">
    <div className="page-heading-row"><div><div className="eyebrow">WORKSPACE ADMINISTRATION</div><h1>Team members</h1><p>Manage registered accounts and support access for {workspaceName}.</p></div><button type="button" className="button button-secondary" disabled={busy || loading} onClick={() => setRefresh(n => n + 1)}>Refresh</button></div>
    {error && <p className="team-error" role="alert">{error}</p>}
    {notice && <p className="team-notice" role="status">{notice}</p>}
    <div className="team-summary">{[['Total memberships', members.length], ['Active members', active.length], ['Active support members', active.filter(member => member.role !== 'viewer').length], ['Suspended', members.filter(member => member.status === 'suspended').length]].map(([label, count]) => <section key={label} className="panel team-panel"><p>{label}</p><strong>{loading || error && !members.length ? '—' : count}</strong></section>)}</div>
    <section className="panel team-panel"><h2>Add registered account</h2><p>The person must already have an active Copilot account. Adding grants immediate access; no invitation email is sent.</p>
      <form className="team-add" onSubmit={add}><label>Email<input type="email" required maxLength={254} value={email} onChange={event => setEmail(event.target.value)} placeholder="teammate@example.com" disabled={busy || loading}/></label><label>Role<select value={role} onChange={event => setRole(event.target.value as ManagedRole)} disabled={busy || loading}>{roles.map(value => <option key={value}>{value}</option>)}</select></label><button className="button button-primary" disabled={busy || loading || !email.trim()} type="submit">Add member</button></form>
    </section>
    <section className="panel team-panel"><div className="team-list-heading"><h2>Workspace directory</h2><input aria-label="Search members" placeholder="Search members…" value={search} onChange={event => setSearch(event.target.value)}/></div>
      {loading ? <p role="status">Loading memberships…</p> : <div className="team-table-wrap"><table><thead><tr><th>Member</th><th>Role</th><th>Membership</th><th>Account</th><th>Actions</th></tr></thead><tbody>{filtered.map(member => {
        const protectedMember = member.role === 'owner' || member.userId === actorId || (actorRole === 'admin' && member.role === 'admin') || member.status === 'invited'
        return <tr key={member.id}><td><strong>{member.fullName}{member.userId === actorId ? ' (you)' : ''}</strong><small>{member.email}</small></td><td>{protectedMember ? member.role : <select aria-label={`Role for ${member.fullName}`} value={member.role} disabled={busy || loading} onChange={event => {
          const next = event.target.value as ManagedRole
          if (window.confirm(`Change ${member.fullName}'s role to ${next}?`)) void mutate(`${path}/${member.id}`, 'PATCH', { role: next })
        }}>{roles.map(value => <option key={value}>{value}</option>)}</select>}</td><td><span className={`team-status team-${member.status}`}>{member.status}</span></td><td>{member.accountStatus}</td><td>{protectedMember ? <span>Protected</span> : <button type="button" className="button button-secondary" disabled={busy || loading} onClick={() => {
          const status = member.status === 'active' ? 'suspended' : 'active'
          if (window.confirm(`${status === 'suspended' ? 'Suspend' : 'Reactivate'} ${member.fullName}?`)) void mutate(`${path}/${member.id}`, 'PATCH', { status })
        }}>{member.status === 'active' ? 'Suspend' : 'Reactivate'}</button>}</td></tr>
      })}{!filtered.length && <tr><td colSpan={5}>No matching memberships.</td></tr>}</tbody></table></div>}
    </section>
    <section className="panel team-panel"><h2>Role guide</h2><p><b>Owner:</b> protected workspace owner. <b>Admin:</b> manages agents and viewers. <b>Agent:</b> handles support conversations. <b>Viewer:</b> read access where allowed by existing APIs.</p><p>Membership status is not online presence. Email invitations, ownership transfer and plan limits are not enabled in this release.</p></section>
  </div>
}
