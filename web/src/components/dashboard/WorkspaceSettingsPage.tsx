import { useEffect, useState, type FormEvent } from 'react'
import { RefreshCw, Save, ShieldCheck, Plus, Trash2 } from 'lucide-react'
import { useAuth } from '../../auth/AuthContext'
import './workspace-settings.css'
import { OperationsPanel } from './OperationsPanel'
import { WebhookSettingsPanel } from './WebhookSettingsPanel'

const generalDefaults = {
  workspaceDescription: '', timezone: 'UTC', language: 'en', dateFormat: 'YYYY-MM-DD', timeFormat: '24h',
  emailFromName: '', emailFromAddress: '', emailReplyToAddress: '', emailSignature: '',
  primaryColor: '#5968e8', secondaryColor: '#4855d5',
}
const workspaceFlags = {
  notifyNewConversation: true, notifyConversationAssigned: true, notifyConversationEscalated: true,
  notifyConversationResolved: true, notifyCustomerSatisfaction: true, notifyAiFeedback: true, notifyTicketActivity: true,
  notifyDailyDigest: false, notifyWeeklyReport: false,
}
const personalFlags = {
  emailNewConversation: true, emailConversationAssigned: true, emailConversationEscalated: true,
  emailConversationResolved: true, emailCustomerSatisfaction: true, emailAiFeedback: true,
  emailDailyDigest: false, emailWeeklyReport: false, inAppNewConversation: true,
  inAppConversationAssigned: true, inAppConversationEscalated: true, inAppConversationResolved: true,
  inAppCustomerSatisfaction: true, inAppAiFeedback: true, inAppTicketActivity: true, pushNewConversation: false,
  pushConversationAssigned: false, pushConversationEscalated: false,
}
type General = typeof generalDefaults & typeof workspaceFlags
type Prefs = typeof personalFlags
type Tab = 'general' | 'email' | 'branding' | 'notifications' | 'templates' | 'integrations' | 'operations'
type Template = { _id: string; name: string; subject: string; textContent?: string; isDefault: boolean; isActive: boolean }
type Inventory = { integrations: { _id: string; name: string; type: string; isActive: boolean }[]; webhooks: { _id: string; name: string; events: string[]; isActive: boolean }[] }
const defaults: General = { ...generalDefaults, ...workspaceFlags }
function pick<T extends Record<string, string | boolean>>(input: unknown, base: T): T {
  const output = {...base}
  const record = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  for (const key of Object.keys(base) as (keyof T)[]) {
    const v = record[String(key)]
    if (typeof v === typeof base[key]) output[key] = v as T[typeof key]
  }
  return output
}
const labelFor = (key: string) => key.replace(/^(notify|email|inApp|push)/, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, s => s.toUpperCase()).replace('Ai ', 'AI ')
const errorText = (e: unknown) => e instanceof Error ? e.message : 'Request failed. Try again.'
const freshTemplate = {name: '', subject: '', textContent: '', isActive: true}

export function WorkspaceSettingsPage() {
  const {activeWorkspace, activeWorkspaceRole, apiRequest} = useAuth()
  const workspaceId = activeWorkspace?.id ?? ''
  const base = `/workspaces/${workspaceId}/settings`
  const admin = activeWorkspaceRole === 'owner' || activeWorkspaceRole === 'admin'
  const [tab,setTab] = useState<Tab>(admin ? 'general' : 'notifications')
  const [config,setConfig] = useState<General|null>(null)
  const [saved,setSaved] = useState<General|null>(null)
  const [prefs,setPrefs] = useState<Prefs|null>(null)
  const [savedPrefs,setSavedPrefs] = useState<Prefs|null>(null)
  const [templates,setTemplates] = useState<Template[]>([])
  const [inventory,setInventory] = useState<Inventory|null>(null)
  const [editing,setEditing] = useState<string|null>(null)
  const [draft,setDraft] = useState({...freshTemplate})
  const [showDraft,setShowDraft] = useState(false)
  const [loading,setLoading] = useState(true)
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const [notice,setNotice] = useState('')
  const [revision,setRevision] = useState(0)
  const dirty = JSON.stringify(config) !== JSON.stringify(saved)
  const prefsDirty = JSON.stringify(prefs) !== JSON.stringify(savedPrefs)
  useEffect(() => {
    let cancelled = false
    setLoading(true); setError(''); setNotice(''); setConfig(null); setSaved(null); setPrefs(null); setSavedPrefs(null); setInventory(null); setTemplates([]); setShowDraft(false)
    if (!workspaceId) { setLoading(false); return }
    const load = async () => {
      try {
        const result = await apiRequest<{preferences: unknown}>(`${base}/notification-preferences`)
        if (!cancelled) { const value = pick(result.preferences, personalFlags); setPrefs(value); setSavedPrefs(value) }
        if (admin) {
          const [settings, list, info] = await Promise.all([
            apiRequest<unknown>(base), apiRequest<{templates: Template[]}>(`${base}/email-templates`), apiRequest<Inventory>(`${base}/inventory`),
          ])
          if (!cancelled) { const value = pick(settings, defaults); setConfig(value); setSaved(value); setTemplates(list.templates ?? []); setInventory(info) }
        }
      } catch(e) { if (!cancelled) setError(errorText(e)) }
      finally { if (!cancelled) setLoading(false) }
    }
    void load()
    return () => {cancelled = true}
  },[workspaceId,base,admin,apiRequest,revision])
  function change<K extends keyof General>(key: K, value: General[K]) {
    setConfig(c=>c ? {...c,[key]:value} : c); setNotice('')
  }
  async function saveWorkspace(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!admin || !config || !saved || !dirty || busy) return
    setBusy(true);setError('');setNotice('')
    try {
      const patch: Record<string,string|boolean|null> = {}
      for (const key of Object.keys(config) as (keyof General)[]) {
        if (config[key] === saved[key]) continue
        const v = config[key]
        patch[key] = (key === 'emailFromAddress' || key === 'emailReplyToAddress') && v === '' ? null : v
      }
      const result = await apiRequest<{settings: unknown}>(base,{method:'PATCH',body:JSON.stringify(patch)})
      const value = pick(result.settings,defaults);setConfig(value);setSaved(value);setNotice('Workspace preferences saved.')
    } catch(e) {setError(errorText(e))} finally {setBusy(false)}
  }
  async function savePersonal(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!prefs || !prefsDirty || busy) return
    setBusy(true);setError('');setNotice('')
    try {
      const result = await apiRequest<{preferences: unknown}>(`${base}/notification-preferences`,{method:'PATCH',body:JSON.stringify(prefs)})
      const value = pick(result.preferences,personalFlags);setPrefs(value);setSavedPrefs(value);setNotice('Personal notification preferences saved.')
    } catch(e) {setError(errorText(e))} finally {setBusy(false)}
  }
  function openTemplate(t?: Template) {
    setEditing(t?._id ?? null);setDraft(t ? {name:t.name,subject:t.subject,textContent:t.textContent ?? '',isActive:t.isActive} : {...freshTemplate});setShowDraft(true);setError('');setNotice('')
  }
  async function saveTemplate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!admin || busy || !draft.name.trim() || !draft.subject.trim()) return
    setBusy(true);setError('');setNotice('')
    try {
      const result = await apiRequest<{template:Template}>(`${base}/email-templates${editing ? '/'+editing : ''}`,{method:editing?'PATCH':'POST',body:JSON.stringify(draft)})
      setTemplates(old=>editing ? old.map(t=>t._id===editing?result.template:t) : [result.template,...old]);setShowDraft(false);setNotice('Template saved.')
    } catch(e) {setError(errorText(e))} finally {setBusy(false)}
  }
  async function deleteTemplate(t:Template) {
    if (!admin || busy || t.isDefault || !window.confirm(`Delete template "${t.name}"?`)) return
    setBusy(true);setError('');setNotice('')
    try {await apiRequest(`${base}/email-templates/${t._id}`,{method:'DELETE'});setTemplates(old=>old.filter(x=>x._id!==t._id));if(editing===t._id)setShowDraft(false);setNotice('Template deleted.')}
    catch(e){setError(errorText(e))}finally{setBusy(false)}
  }
  const tabs: {id:Tab;name:string}[] = admin ? [{id:'general',name:'General'},{id:'email',name:'Email'},{id:'branding',name:'Branding'},{id:'notifications',name:'Notifications'},{id:'templates',name:'Email templates'},{id:'integrations',name:'Integrations'},{id:'operations',name:'Audit & health'}] : [{id:'notifications',name:'Notifications'}]
  function refresh() {if ((dirty || prefsDirty || showDraft) && !window.confirm('Discard unsaved changes?')) return;setRevision(n=>n+1)}
  const workspaceActions = <div className="ws-actions"><button type="button" className="button button-secondary" disabled={!dirty||busy} onClick={()=>{setConfig(saved);setError('');setNotice('')}}>Discard changes</button><button className="button button-primary" disabled={!dirty||busy}><Save size={15}/>{busy?'Saving…':'Save workspace preferences'}</button></div>
  return <section className="ws-settings">
    <div className="page-heading-row"><div><div className="eyebrow">WORKSPACE ADMINISTRATION</div><h1>Settings</h1><p>Manage stored preferences for {activeWorkspace?.name ?? 'your workspace'}.</p></div><button className="button button-secondary" onClick={refresh} disabled={loading||busy}><RefreshCw size={15}/> Refresh</button></div>
    <div className="ws-notice"><ShieldCheck size={17}/> Preferences are stored per workspace. Notification delivery, global branding, regional formatting and email sending are not yet connected.</div>
    {error && <div className="ws-notice ws-error" role="alert">{error}</div>}{notice && <div className="ws-notice" role="status">{notice}</div>}
    <nav className="ws-tabs" aria-label="Settings sections">{tabs.map(t=><button key={t.id} type="button" className={tab===t.id?'ws-tab-active':''} aria-pressed={tab===t.id} disabled={busy} onClick={()=>setTab(t.id)}>{t.name}</button>)}</nav>
    {loading ? <div className="panel ws-panel" role="status">Loading settings…</div> : <>
      {admin && config && (tab==='general'||tab==='email'||tab==='branding'||tab==='notifications') && <form onSubmit={saveWorkspace} className="ws-form">
        <section className="panel ws-panel"><fieldset disabled={busy}>
        {tab==='general' && <><h2>Workspace profile</h2><p>The actual workspace name is managed separately. These regional settings are saved for future display formatting.</p><label>Workspace name<input readOnly value={activeWorkspace?.name ?? ''}/></label><label>Description<textarea rows={3} maxLength={500} value={config.workspaceDescription} onChange={e=>change('workspaceDescription',e.target.value)}/></label><div className="ws-fields"><label>Timezone<input required maxLength={50} value={config.timezone} placeholder="Asia/Kolkata" onChange={e=>change('timezone',e.target.value)}/><small>Use an IANA timezone, such as Asia/Kolkata or UTC.</small></label><label>Language code<input required maxLength={10} value={config.language} onChange={e=>change('language',e.target.value)}/></label><label>Date format<input required maxLength={20} value={config.dateFormat} onChange={e=>change('dateFormat',e.target.value)}/></label><label>Time format<select value={config.timeFormat} onChange={e=>change('timeFormat',e.target.value)}><option value="24h">24-hour</option><option value="12h">12-hour</option></select></label></div></>}
        {tab==='email' && <><h2>Email identity</h2><p>Stored sender preferences only. No mail is sent from this screen.</p><div className="ws-fields"><label>Sender name<input maxLength={100} value={config.emailFromName} onChange={e=>change('emailFromName',e.target.value)}/></label><label>Sender email<input type="email" maxLength={254} value={config.emailFromAddress} onChange={e=>change('emailFromAddress',e.target.value)}/></label><label>Reply-to email<input type="email" maxLength={254} value={config.emailReplyToAddress} onChange={e=>change('emailReplyToAddress',e.target.value)}/></label></div><label>Email signature<textarea rows={5} maxLength={2000} value={config.emailSignature} onChange={e=>change('emailSignature',e.target.value)}/></label></>}
        {tab==='branding' && <><h2>Brand color preferences</h2><p>Preview these colors locally. The dashboard and widget retain their own existing styles.</p><div className="ws-fields"><label>Primary color<input type="color" value={config.primaryColor} onChange={e=>change('primaryColor',e.target.value)}/><small>{config.primaryColor}</small></label><label>Secondary color<input type="color" value={config.secondaryColor} onChange={e=>change('secondaryColor',e.target.value)}/><small>{config.secondaryColor}</small></label></div><div className="ws-brand" style={{background:config.primaryColor}}><strong>{activeWorkspace?.name}</strong><span style={{background:config.secondaryColor}}>Brand preview</span></div></>}
        {tab==='notifications' && <><h2>Workspace notification preferences</h2><p>New conversation, assignment, escalation, resolution and ticket preferences now control in-app delivery. Email, push, satisfaction and feedback delivery are not active yet.</p><div className="ws-checks">{(Object.keys(workspaceFlags) as (keyof typeof workspaceFlags)[]).map(k=><label key={k}><input type="checkbox" checked={config[k]} onChange={e=>change(k,e.target.checked)}/>{labelFor(k)}</label>)}</div></>}
        </fieldset>{workspaceActions}</section></form>}
      {tab==='notifications' && prefs && <form onSubmit={savePersonal} className="ws-form"><section className="panel ws-panel"><h2>Personal notifications</h2><p>These preferences belong to your account in this workspace. Supported in-app events use these preferences; email and push delivery are not active yet.</p><fieldset disabled={busy}>{['email','inApp','push'].map(prefix=><div className="ws-pref-group" key={prefix}><h3>{prefix==='email'?'Email':prefix==='inApp'?'In-app':'Push'}</h3><div className="ws-checks">{(Object.keys(personalFlags) as (keyof Prefs)[]).filter(k=>k.startsWith(prefix)).map(k=><label key={k}><input type="checkbox" checked={prefs[k]} onChange={e=>{setPrefs(p=>p?{...p,[k]:e.target.checked}:p);setNotice('')}}/>{labelFor(k)}</label>)}</div></div>)}</fieldset><div className="ws-actions"><button type="button" className="button button-secondary" disabled={!prefsDirty||busy} onClick={()=>setPrefs(savedPrefs)}>Discard changes</button><button className="button button-primary" disabled={!prefsDirty||busy}><Save size={15}/>Save personal preferences</button></div></section></form>}
      {admin && tab==='templates' && config && <section className="panel ws-panel"><div className="ws-title"><div><h2>Email templates</h2><p>Manage stored plain-text content. Existing HTML and default flags are preserved when editing. No email is sent.</p></div><button className="button button-primary" disabled={busy||showDraft} onClick={()=>openTemplate()}><Plus size={15}/> New template</button></div>{templates.length===0 && <p>No templates yet.</p>}<div className="ws-list">{templates.map(t=><div className="ws-list-row" key={t._id}><div><strong>{t.name}</strong><small>{t.subject} · {t.isDefault?'Default · ':''}{t.isActive?'Active preference':'Inactive preference'}</small></div><button className="button button-secondary" disabled={busy||showDraft} onClick={()=>openTemplate(t)}>Edit</button><button className="button button-secondary" type="button" disabled={busy||t.isDefault} onClick={()=>void deleteTemplate(t)} aria-label={`Delete ${t.name}`}><Trash2 size={15}/></button></div>)}</div>{showDraft && <form className="ws-template-form" onSubmit={saveTemplate}><fieldset disabled={busy}><h3>{editing?'Edit template':'New template'}</h3><label>Name<input required maxLength={100} value={draft.name} onChange={e=>setDraft(d=>({...d,name:e.target.value}))}/></label><label>Subject<input required maxLength={200} value={draft.subject} onChange={e=>setDraft(d=>({...d,subject:e.target.value}))}/></label><label>Plain-text body<textarea rows={7} maxLength={10000} value={draft.textContent} onChange={e=>setDraft(d=>({...d,textContent:e.target.value}))}/></label><label className="ws-check"><input type="checkbox" checked={draft.isActive} onChange={e=>setDraft(d=>({...d,isActive:e.target.checked}))}/>Active preference</label></fieldset><div className="ws-actions"><button type="button" className="button button-secondary" disabled={busy} onClick={()=>setShowDraft(false)}>Cancel</button><button className="button button-primary" disabled={busy||!draft.name.trim()||!draft.subject.trim()}>Save template</button></div></form>}</section>}
      {admin && tab==='integrations' && <WebhookSettingsPanel key={workspaceId}/>}
      {admin && tab==='integrations' && inventory && <section className="panel ws-panel"><h2>Integration inventory</h2><p>Read-only metadata (up to 100 records of each type). Credentials, endpoints and signing secrets are not returned by this inventory API. Active flags do not prove a working connection. Provider-specific integrations are not connected yet. Manage signed webhooks above; inventory refreshes with the page.</p><h3>Integrations</h3>{inventory.integrations.length===0 && <p>No integrations configured.</p>}{inventory.integrations.map(i=><div className="ws-list-row" key={i._id}><strong>{i.name}</strong><span>{i.type} · {i.isActive?'Active flag':'Inactive'}</span></div>)}<h3>Webhooks</h3>{inventory.webhooks.length===0 && <p>No webhooks configured.</p>}{inventory.webhooks.map(w=><div className="ws-list-row" key={w._id}><div><strong>{w.name}</strong><small>{w.events.join(', ')}</small></div><span>{w.isActive?'Active flag':'Inactive'}</span></div>)}</section>}
      {!admin && <div className="ws-notice">Workspace-wide settings are restricted to owners and admins. You can edit your own notification preferences.</div>}
      {admin && !config && <div className="panel ws-panel">Workspace settings unavailable. Use Refresh to retry.</div>}
      {admin && tab==='operations' && <OperationsPanel key={workspaceId}/>}
      {!prefs && tab==='notifications' && <div className="panel ws-panel">Personal preferences unavailable. Use Refresh to retry.</div>}
    </>}
  </section>
}
