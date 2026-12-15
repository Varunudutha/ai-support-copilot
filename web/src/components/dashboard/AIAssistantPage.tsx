import { useEffect, useState, type FormEvent } from 'react'
import { Bot, RefreshCw, Save, Sparkles, ShieldCheck } from 'lucide-react'
import { useAuth } from '../../auth/AuthContext'
import './ai-assistant.css'

type Config = {
  customInstructions: string
  tone: 'professional' | 'friendly' | 'casual' | 'empathetic'
  responseLength: 'short' | 'medium' | 'detailed'
  language: string
  maxSources: number
  maxConversationHistory: number
  fallbackMessage: string
  autoEscalate: boolean
  escalationThreshold: number
  confidenceThreshold: number
}
type Answer = { answer: string; grounded: boolean; model: string; confidence?: number; handoffRecommended?: string | null; citations: { citationId: string; sourceName: string; excerpt: string }[] }
const pick = (c: Config): Config => ({ customInstructions: c.customInstructions, tone: c.tone, responseLength: c.responseLength, language: c.language, maxSources: c.maxSources, maxConversationHistory: c.maxConversationHistory, fallbackMessage: c.fallbackMessage, autoEscalate: c.autoEscalate ?? true, escalationThreshold: c.escalationThreshold ?? 70, confidenceThreshold: c.confidenceThreshold ?? 50 })
const message = (e: unknown) => e instanceof Error ? e.message : 'Request failed. Please retry.'

export function AIAssistantPage() {
  const { activeWorkspace, activeWorkspaceRole, apiRequest } = useAuth()
  const workspaceId = activeWorkspace?.id ?? ''
  const canEdit = activeWorkspaceRole === 'owner' || activeWorkspaceRole === 'admin'
  const [saved, setSaved] = useState<Config | null>(null)
  const [config, setConfig] = useState<Config | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [reload, setReload] = useState(0)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState<Answer | null>(null)
  const [asking, setAsking] = useState(false)
  const [askError, setAskError] = useState('')
  const endpoint = `/workspaces/${workspaceId}/ai-config`
  useEffect(() => {
    if (!workspaceId) { setLoading(false); return }
    let cancelled = false
    setLoading(true); setError(''); setNotice(''); setConfig(null); setSaved(null)
    void apiRequest<Config>(endpoint).then(c => {
      if (!cancelled) { setSaved(pick(c)); setConfig(pick(c)) }
    }).catch(e => { if (!cancelled) setError(message(e)) }).finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [workspaceId, endpoint, apiRequest, reload])
  const dirty = JSON.stringify(config) !== JSON.stringify(saved)
  function change<K extends keyof Config>(key: K, value: Config[K]) {
    setConfig(c => c ? { ...c, [key]: value } : c); setNotice(''); setAnswer(null)
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!config || !canEdit || saving || !dirty) return
    setSaving(true); setError(''); setNotice(''); setAnswer(null)
    try {
      const result = await apiRequest<{config: Config}>(endpoint, { method: 'PATCH', body: JSON.stringify(pick(config)) })
      setSaved(pick(result.config)); setConfig(pick(result.config)); setNotice('AI settings saved successfully.')
    } catch(e) { setError(message(e)) } finally { setSaving(false) }
  }
  async function ask(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!config || dirty || asking || saving || question.trim().length < 3) return
    setAsking(true); setAskError(''); setAnswer(null)
    try {
      setAnswer(await apiRequest<Answer>(`/workspaces/${workspaceId}/knowledge-documents/answer`, { method: 'POST', body: JSON.stringify({ question: question.trim(), limit: config.maxSources }) }))
    } catch(e) { setAskError(message(e)) } finally { setAsking(false) }
  }
  return <section className="ai-settings-page">
    <div className="page-heading-row"><div><div className="eyebrow">AI CONFIGURATION</div><h1>AI assistant</h1><p>Configure how your workspace assistant responds and test it against your knowledge base.</p></div><button className="button button-secondary" disabled={loading || saving || asking} onClick={() => { if (!dirty || window.confirm('Discard unsaved settings?')) setReload(n => n + 1) }}><RefreshCw size={15}/> Refresh</button></div>
    {error && <div className="ai-feedback ai-error" role="alert">{error}</div>}
    {notice && <div className="ai-feedback" role="status">{notice}</div>}
    {!canEdit && <div className="ai-feedback"><ShieldCheck size={16}/> Only workspace owners and admins can change these settings.</div>}
    {loading ? <div className="panel ai-panel">Loading assistant settings…</div> : !config ? <div className="panel ai-panel">Settings unavailable. Try Refresh.</div> : <div className="ai-settings-grid">
      <form className="ai-form" onSubmit={save}>
        <section className="panel ai-panel"><h2><Bot size={18}/> Response behavior</h2><p>These preferences guide the model; source grounding remains required.</p>
          <fieldset disabled={!canEdit || saving || asking}>
          <div className="ai-fields">
            <label>Tone<select value={config.tone} onChange={e => change('tone', e.target.value as Config['tone'])}>{['professional','friendly','casual','empathetic'].map(v => <option key={v} value={v}>{v}</option>)}</select></label>
            <label>Response length<select value={config.responseLength} onChange={e => change('responseLength', e.target.value as Config['responseLength'])}>{['short','medium','detailed'].map(v => <option key={v} value={v}>{v}</option>)}</select></label>
            <label>Language<input value={config.language} maxLength={50} required onChange={e => change('language',e.target.value)} placeholder="auto, English, Telugu…"/><small>Use auto for the customer's language.</small></label>
            <label>Maximum sources<input type="number" min={1} max={10} step={1} required value={Number.isNaN(config.maxSources) ? '' : config.maxSources} onChange={e => change('maxSources', e.target.valueAsNumber)}/></label>
            <label>Conversation history<input type="number" min={0} max={20} step={1} required value={Number.isNaN(config.maxConversationHistory) ? '' : config.maxConversationHistory} onChange={e => change('maxConversationHistory',e.target.valueAsNumber)}/><small>0 disables history; up to 20 messages.</small></label>
          </div>
          <label>Custom instructions<textarea rows={5} maxLength={5000} value={config.customInstructions} onChange={e => change('customInstructions',e.target.value)} placeholder="For example: Keep replies clear and ask for clarification when needed."/><small>{config.customInstructions.length}/5000 characters</small></label>
          <label>Fallback message<textarea rows={3} maxLength={500} required value={config.fallbackMessage} onChange={e => change('fallbackMessage',e.target.value)}/><small>Shown when no verifiable source is found.</small></label>
          </fieldset>
        </section>
        <section className="panel ai-panel"><h2><ShieldCheck size={18}/> Grounding and handoff</h2><p>Evidence scores are retrieval similarity signals, not probabilities of correctness. Dashboard conversations can be routed to the unassigned human support queue.</p>
          <fieldset disabled={!canEdit || saving || asking}>
            <label><span><input style={{width:'auto'}} type="checkbox" checked={config.autoEscalate} onChange={e => change('autoEscalate', e.target.checked)}/> Enable automatic human handoff</span></label>
            <label>Minimum answer evidence score (0–100)<input type="number" min={0} max={100} step={1} required value={Number.isNaN(config.confidenceThreshold) ? '' : config.confidenceThreshold} onChange={e => change('confidenceThreshold', e.target.valueAsNumber)}/><small>Answers below this score are replaced with the fallback, even if handoff is disabled.</small></label>
            <label>Handoff evidence threshold (0–100)<input type="number" min={0} max={100} step={1} required value={Number.isNaN(config.escalationThreshold) ? '' : config.escalationThreshold} onChange={e => change('escalationThreshold', e.target.valueAsNumber)}/><small>When enabled, low evidence, unsupported questions and AI service failures trigger handoff.</small></label>
          </fieldset></section>
        {canEdit && <div className="ai-actions"><button type="button" className="button button-secondary" disabled={!dirty || saving || asking} onClick={() => {setConfig(saved ? {...saved} : null); setError(''); setNotice('')}}>Discard changes</button><button className="button button-primary" disabled={!dirty || saving || asking}><Save size={15}/>{saving ? 'Saving…' : 'Save changes'}</button></div>}
      </form>
      <section className="panel ai-panel ai-preview"><h2><Sparkles size={18}/> Test assistant</h2><p>Ask a real question using saved settings and indexed documents. This does not create a customer conversation.</p>
        <form onSubmit={ask}><label>Customer question<textarea rows={4} maxLength={2000} value={question} onChange={e => setQuestion(e.target.value)} placeholder="What is your return policy?"/></label><button className="button button-primary" disabled={dirty || asking || saving || question.trim().length < 3}>{asking ? 'Generating…' : 'Ask assistant'}</button></form>
        {dirty && <p>Save or discard changes before testing.</p>}
        {askError && <div className="ai-feedback ai-error" role="alert">{askError}</div>}
        {answer && <div className="ai-answer" role="status"><strong>{answer.grounded ? 'Grounded answer' : 'Not found in knowledge base'}</strong><p>{answer.answer}</p><small>Model: {answer.model} · Evidence score: {answer.confidence ?? 'Unavailable'} / 100</small>{answer.handoffRecommended && <p role="status">Would route to human support: {answer.handoffRecommended.replace(/_/g, ' ')}. Preview does not create or change a conversation.</p>}{answer.citations.map(c => <details key={c.citationId}><summary>{c.sourceName} · {c.citationId}</summary><p>{c.excerpt}</p></details>)}</div>}
      </section>
    </div>}
  </section>
}
