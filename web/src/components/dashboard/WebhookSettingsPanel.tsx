import { useEffect, useState, type FormEvent } from 'react'
import { useAuth } from '../../auth/AuthContext'
import './webhook-settings.css'
const events = ['conversation.created', 'ticket.created', 'ticket.updated'] as const
type Endpoint = { _id: string; name: string; url: string; events: string[]; isActive: boolean; maxDeliveryAttempts: number; retryIntervalMinutes: number; lastDeliveryStatus?: string }
type Delivery = { _id: string; event: string; status: string; attempt: number; responseStatus?: number; error?: string; createdAt: string; nextAttemptAt?: string }
const empty = { name: '', url: '', events: ['ticket.created'] as string[], maxDeliveryAttempts: 3, retryIntervalMinutes: 5 }
const errorText = (e: unknown) => e instanceof Error ? e.message : 'Request failed.'
export function WebhookSettingsPanel() {
  const { activeWorkspace, apiRequest } = useAuth()
  const path = `/workspaces/${activeWorkspace?.id}/settings/webhooks`
  const [list, setList] = useState<Endpoint[]>([])
  const [enabled, setEnabled] = useState(false)
  const [draft, setDraft] = useState(empty)
  const [edit, setEdit] = useState<string | null>(null)
  const [secret, setSecret] = useState('')
  const [selected, setSelected] = useState<string | null>(null)
  const [logs, setLogs] = useState<Delivery[]>([])
  const [rev, setRev] = useState(0)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  useEffect(() => {
    let cancelled = false; setLoading(true)
    void apiRequest<{webhooks: Endpoint[]; deliveryEnabled: boolean}>(path).then(r => { if (!cancelled) { setList(r.webhooks); setEnabled(r.deliveryEnabled) } }).catch(e => { if (!cancelled) setError(errorText(e)) }).finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [apiRequest, path, rev])
  useEffect(() => {
    let cancelled = false; setLogs([])
    if (selected) void apiRequest<{logs: Delivery[]}>(`${path}/${selected}/deliveries?limit=20`).then(r => { if (!cancelled) setLogs(r.logs) }).catch(e => { if (!cancelled) setError(errorText(e)) })
    return () => { cancelled = true }
  }, [apiRequest, path, rev, selected])
  async function action(fn: () => Promise<void>) {
    if (busy) return
    setBusy(true); setError(''); setNotice(''); setSecret('')
    try { await fn(); setRev(v => v + 1) } catch(e) { setError(errorText(e)) } finally { setBusy(false) }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!draft.events.length) { setError('Select at least one event.'); return }
    void action(async () => {
      const r = await apiRequest<{secret?: string}>(edit ? `${path}/${edit}` : path, { method: edit ? 'PATCH' : 'POST', body: JSON.stringify(draft) })
      setSecret(r.secret ?? ''); setDraft(empty); setEdit(null); setNotice(edit ? 'Endpoint updated.' : 'Endpoint created inactive. Save the signing secret, then enable it.')
    })
  }
  return <section className="panel ws-panel wh-panel"><h2>Signed webhooks</h2><p>Deliver minimal event metadata to a public HTTPS endpoint you control. Customer messages and contact details are excluded.</p>
    <p role="status">Outbound delivery: <strong>{enabled ? 'Enabled' : 'Disabled on server'}</strong></p>
    {error && <p className="wh-error" role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
    {secret && <div className="wh-secret"><strong>Signing secret — shown only once</strong><p>Save it securely in your receiving application. Never share it in screenshots or logs.</p><code>{secret}</code><button type="button" className="button button-secondary" onClick={() => setSecret('')}>Hide secret</button></div>}
    <form className="wh-form" onSubmit={submit}><h3>{edit ? 'Edit endpoint' : 'Add endpoint'}</h3><fieldset disabled={busy}>
      <label>Name<input required maxLength={100} value={draft.name} onChange={e => setDraft(d => ({...d,name:e.target.value}))}/></label>
      <label>Receiver HTTPS URL<input type="url" required maxLength={500} placeholder="https://hooks.your-domain.com/receive" value={draft.url} onChange={e => setDraft(d => ({...d,url:e.target.value}))}/></label>
      <p>Event subscriptions</p>{events.map(v => <label className="wh-check" key={v}><input type="checkbox" checked={draft.events.includes(v)} onChange={e => setDraft(d => ({...d,events:e.target.checked ? [...d.events,v] : d.events.filter(x=>x!==v)}))}/>{v}</label>)}
      <label>Maximum attempts<input type="number" min={1} max={5} required value={draft.maxDeliveryAttempts} onChange={e => setDraft(d=>({...d,maxDeliveryAttempts:e.target.valueAsNumber}))}/></label>
      <label>Retry interval (minutes)<input type="number" min={1} max={1440} required value={draft.retryIntervalMinutes} onChange={e=>setDraft(d=>({...d,retryIntervalMinutes:e.target.valueAsNumber}))}/></label>
      <button className="button button-primary" type="submit" disabled={busy}>{edit ? 'Save endpoint' : 'Create endpoint'}</button>{edit && <button type="button" className="button button-secondary" onClick={()=>{setEdit(null);setDraft(empty)}}>Cancel</button>}
    </fieldset></form>
    <div className="wh-actions"><h3>Endpoints</h3><button type="button" className="button button-secondary" disabled={busy||loading} onClick={()=>setRev(v=>v+1)}>Refresh</button></div>
    {loading ? <p>Loading endpoints…</p> : !list.length ? <p>No endpoints configured.</p> : list.map(w=><article className="wh-endpoint" key={w._id}><strong>{w.name}</strong><small>{w.url}</small><small>{w.events.join(', ')} · {w.isActive?'Active':'Inactive'} · Last: {w.lastDeliveryStatus??'none'}</small><div className="wh-actions">
      <button type="button" className="button button-secondary" disabled={busy} onClick={()=>{setEdit(w._id);setDraft({name:w.name,url:w.url,events:w.events.filter(v=>events.some(x=>x===v)),maxDeliveryAttempts:Math.min(5,w.maxDeliveryAttempts??3),retryIntervalMinutes:w.retryIntervalMinutes??5});setSecret('')}}>Edit</button>
      <button type="button" className="button button-secondary" disabled={busy} onClick={()=>void action(async()=>{await apiRequest(`${path}/${w._id}`,{method:'PATCH',body:JSON.stringify({isActive:!w.isActive})});setNotice(w.isActive?'Endpoint disabled.':'Endpoint enabled.')})}>{w.isActive?'Disable':'Enable'}</button>
      <button type="button" className="button button-secondary" disabled={busy||!enabled||!w.isActive} onClick={()=>void action(async()=>{await apiRequest(`${path}/${w._id}/test`,{method:'POST'});setSelected(w._id);setNotice('Test queued. Refresh history to see delivery result.')})}>Send test</button>
      <button type="button" className="button button-secondary" onClick={()=>setSelected(w._id)}>History</button>
      <button type="button" className="button button-secondary" disabled={busy} onClick={()=>{if(window.confirm('Rotate this secret? Update your receiver before further delivery.'))void action(async()=>{const r=await apiRequest<{secret:string}>(`${path}/${w._id}/rotate-secret`,{method:'POST'});setSecret(r.secret);setNotice('Secret rotated.')})}}>Rotate secret</button>
      <button type="button" className="button button-secondary" disabled={busy} onClick={()=>{if(window.confirm('Delete this endpoint?'))void action(async()=>{await apiRequest(`${path}/${w._id}`,{method:'DELETE'});if(selected===w._id)setSelected(null);setNotice('Endpoint deleted.')})}}>Delete</button>
    </div></article>)}
    {selected && <div><h3>Latest 20 delivery records</h3><p>Refresh to see queued or retrying jobs progress. A successful HTTP status does not prove downstream processing.</p>{logs.length?logs.map(l=><article key={l._id} className="wh-endpoint"><strong>{l.event} · {l.status}</strong><small>Attempt {l.attempt} · {new Date(l.createdAt).toLocaleString()} · HTTP {l.responseStatus||'—'}</small>{l.error&&<small>{l.error}</small>}{l.nextAttemptAt&&<small>Next attempt: {new Date(l.nextAttemptAt).toLocaleString()}</small>}</article>):<p>No delivery records loaded.</p>}</div>}
  </section>
}
