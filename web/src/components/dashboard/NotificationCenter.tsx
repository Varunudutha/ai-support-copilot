import { useCallback, useEffect, useRef, useState } from 'react'
import { Bell, CheckCheck, RefreshCw } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/AuthContext'
import './notification-center.css'
type Item = { _id: string; kind: string; entityId: string; title: string; readAt: string | null; createdAt: string }
type Result = { notifications: Item[]; unread: number; total: number; page: number; pages: number; snapshotAt: string }
export function NotificationCenter({open,onToggle}: {open:boolean;onToggle:()=>void}) {
  const {activeWorkspace,user,apiRequest} = useAuth()
  const workspaceId = activeWorkspace?.id ?? ''
  return <NotificationFeed key={`${workspaceId}:${user?.id ?? ''}`} workspaceId={workspaceId} open={open} onToggle={onToggle} api={apiRequest}/>
}
function NotificationFeed({workspaceId,open,onToggle,api}:{workspaceId:string;open:boolean;onToggle:()=>void;api:ReturnType<typeof useAuth>['apiRequest']}) {
  const base=`/workspaces/${workspaceId}/notifications`
  const [result,setResult]=useState<Result|null>(null)
  const [page,setPage]=useState(1)
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  const [loading,setLoading]=useState(false)
  const sequence=useRef(0)
  const cutoff=useRef('')
  const refresh=useCallback(async()=>{
    if (!workspaceId) return
    const n=++sequence.current
    setLoading(true)
    try {const data=await api<Result>(`${base}?page=${page}&limit=20`);if(n===sequence.current){setResult(data);setError('');cutoff.current=data.snapshotAt}}
    catch(e){if(n===sequence.current)setError(e instanceof Error?e.message:'Notifications unavailable.')}
    finally{if(n===sequence.current)setLoading(false)}
  },[api,base,page,workspaceId])
  useEffect(()=>{void refresh();const timer=window.setInterval(()=>{if(document.visibilityState==='visible')void refresh()},30000);return()=>{window.clearInterval(timer);sequence.current++}},[refresh])
  useEffect(()=>{if(open)void refresh()},[open,refresh])
  async function mark(id?:string){
    if(busy||(!id&&!cutoff.current))return
    setBusy(true);setError('')
    try {await api(id?`${base}/${id}/read`:`${base}/read-all`,{method:'PATCH',...(id?{}:{body:JSON.stringify({before:cutoff.current})})});await refresh()}
    catch(e){setError(e instanceof Error?e.message:'Could not mark notifications as read.')}
    finally{setBusy(false)}
  }
  const unread=result?.unread ?? 0
  return <div className="notification-wrap nc-wrap">
    <button className={`icon-button notification-button ${open?'icon-button-selected':''}`} type="button" aria-label={`Notifications${unread?`, ${unread} unread`:''}`} aria-expanded={open} onClick={onToggle}><Bell size={18}/>{unread>0&&<span className="nc-badge">{unread>99?'99+':unread}</span>}</button>
    {open&&<section className="notification-popover nc-popover" aria-label="Notifications"><div className="nc-header"><div><strong>Notifications</strong><small>{unread} unread · last 30 days</small></div><button type="button" className="icon-button" aria-label="Refresh notifications" disabled={loading} onClick={()=>void refresh()}><RefreshCw size={16}/></button></div>
      <div className="nc-tools"><button type="button" className="button button-secondary" disabled={!unread||busy||!result} onClick={()=>void mark()}><CheckCheck size={15}/> Mark all read</button></div>
      {error&&<p role="alert" className="nc-error">{error}</p>}{loading&&!result&&<p className="nc-empty">Loading notifications…</p>}
      <div className="nc-list">{result?.notifications.map(item=>{const ticket=item.kind.startsWith('ticket.');const href=`/${ticket?'tickets':'conversations'}?workspace=${encodeURIComponent(workspaceId)}&${ticket?'ticket':'conversation'}=${encodeURIComponent(item.entityId)}`;return <article key={item._id} className={`nc-item ${item.readAt?'':'nc-unread'}`}><span className="nc-dot" aria-hidden="true"/><div><strong>{item.title}</strong><small>{new Date(item.createdAt).toLocaleString()}</small><Link to={href} onClick={()=>{if(!item.readAt)void mark(item._id);onToggle()}}>Open {ticket?'ticket':'conversation'}</Link></div>{!item.readAt&&<button type="button" className="icon-button" title="Mark as read" aria-label={`Mark ${item.title} as read`} disabled={busy} onClick={()=>void mark(item._id)}><CheckCheck size={16}/></button>}</article>})}{result&&!result.notifications.length&&<p className="nc-empty">No notifications on this page.</p>}</div>
      <div className="nc-footer"><button type="button" className="button button-secondary" disabled={page<=1||loading} onClick={()=>setPage(p=>p-1)}>Previous</button><small>{page} / {result?.pages??1}</small><button type="button" className="button button-secondary" disabled={!result||page>=result.pages||loading} onClick={()=>setPage(p=>p+1)}>Next</button></div>
    </section>}
  </div>
}
