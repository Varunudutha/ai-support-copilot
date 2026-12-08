import { useMemo, useState } from 'react'
import { ArrowRight, BookOpen, CircleHelp, RefreshCw, Search, ShieldCheck } from 'lucide-react'
import { useAuth } from '../../auth/AuthContext'
import './help-center.css'

type Topic = 'Getting started' | 'Knowledge & AI' | 'Customer support' | 'Administration' | 'Troubleshooting'
type Guide = { id: string; topic: Topic; title: string; summary: string; steps: string[]; page?: string }
const topics: ('All guides' | Topic)[] = ['All guides','Getting started','Knowledge & AI','Customer support','Administration','Troubleshooting']
const guides: Guide[] = [
  {id:'join',topic:'Getting started',title:'Create or join a workspace',summary:'Set up an organization or join your existing support team.',steps:['Register with your name, email and password. Choose Create a workspace only if you need your own business workspace.','If joining a team, select Join an existing workspace and share your registered email with its administrator.','After the administrator adds your account, use Check workspace access. If needed, sign out and sign back in.','Use the workspace selector only when you have access to multiple workspaces.'],page:'Overview'},
  {id:'overview',topic:'Getting started',title:'Understand the workspace overview',summary:'Interpret conversation counts, activity and the date range.',steps:['Open Overview to see records from the active workspace.','Use 7, 30 or 90 days to change the reporting period.','Period counts describe recorded activity; current status counts can describe a different scope. Read the labels.','AI replies are not evidence that a customer issue was resolved.'],page:'Overview'},
  {id:'documents',topic:'Knowledge & AI',title:'Upload and process a knowledge document',summary:'Make business policies and FAQs available to your AI assistant.',steps:['Open Knowledge base and upload a text-based PDF, DOCX or TXT file up to 10 MB.','Select Process on the document and wait for its status to become Ready for AI.','If processing fails, check the error and retry after correcting it.','Ask a question answered by the uploaded file and verify the source excerpt.'],page:'Knowledge base'},
  {id:'assistant',topic:'Knowledge & AI',title:'Configure and test the AI assistant',summary:'Set response behavior and verify grounded answers.',steps:['Owners and admins can open AI assistant and change supported response preferences.','Save custom instructions, tone, response length and other available settings.','Use the live test form with a question supported by a processed document.','Verify the answer and citations. The local model can make mistakes; review important answers.'],page:'AI assistant'},
  {id:'handoff',topic:'Customer support',title:'Take a conversation and reply as an agent',summary:'Switch from automated AI replies to human support.',steps:['Open Conversations and select a customer conversation.','Take or assign the conversation to yourself. Its status should become Pending.','In Agent inbox, open your assigned conversation and send a human reply.','Close the conversation when finished, or reopen it to return to AI handling.'],page:'Agent inbox'},
  {id:'customers',topic:'Customer support',title:'Find and manage customer profiles',summary:'Review customer information and conversation history.',steps:['Open Customers and search for the customer name or email.','Use the existing customer record when the email identifies the same customer.','Review the contact information and linked conversations before editing.','Do not delete a customer with linked support records.'],page:'Customers'},
  {id:'tickets',topic:'Customer support',title:'Create and resolve a support ticket',summary:'Track an issue that needs investigation or follow-up.',steps:['Open Support tickets and choose a registered customer record.','Enter a subject, description and priority; choose an eligible assignee if needed.','Move the ticket from Open to In progress, adding internal investigation notes.','Mark it Resolved or Closed when finished. Reopen if further work is required.'],page:'Support tickets'},
  {id:'reports',topic:'Administration',title:'Review analytics and export a report',summary:'Inspect recorded conversation trends and message activity.',steps:['Open Analytics and select a reporting period.','Review conversation status, channel breakdown and AI and human message counts.','Download the CSV report if you need to share or analyze the data.','Only share customer or support data with authorized recipients.'],page:'Analytics'},
  {id:'members',topic:'Administration',title:'Manage team roles and access',summary:'Add registered colleagues and manage workspace permissions.',steps:['Ask your colleague to register and choose Join an existing workspace.','As an owner or admin, open Team members and add their registered email with an appropriate role.','Use Viewer for read-only access, Agent for support work and Admin for permitted administration.','Reassign active work before suspending a member. Owner membership is protected.'],page:'Team members'},
  {id:'settings',topic:'Administration',title:'Save workspace and personal preferences',summary:'Manage business preferences, email templates and notification choices.',steps:['Open Settings and choose the relevant section.','Owners and admins can edit supported workspace preferences; members can manage their own notification choices.','Save changes and reload the page to verify persistence.','Stored notification, email and branding preferences do not guarantee active delivery or global theming.'],page:'Settings'},
  {id:'widget',topic:'Administration',title:'Configure the website chat widget',summary:'Prepare the widget configuration for a future public deployment.',steps:['Open Widget to manage appearance, greeting and allowed origins.','Save settings and inspect the embed instructions.','The M11 private staging gateway intentionally restricts public widget traffic.','Do not embed this staging URL on a public site. Public widget authentication, origin checks and deployment need separate verification.'],page:'Widget'},
  {id:'rag',topic:'Troubleshooting',title:'Why did the assistant not find an answer?',summary:'Check document readiness, retrieval and the model.',steps:['Verify that the correct workspace is selected and the relevant document is Ready for AI.','Ask a precise question that is explicitly answered in the document.','An unsupported question should produce a fallback instead of invented facts.','If a supported question consistently fails, ask your administrator to inspect the API, embedding service, Atlas vector index and Ollama logs.'],page:'Knowledge base'},
  {id:'access',topic:'Troubleshooting',title:'Why is access denied or a button disabled?',summary:'Understand workspace membership and role restrictions.',steps:['Verify that you selected the intended workspace.','Ask the owner or administrator to check your active membership and role.','Sign out and back in after a role change to refresh the displayed permissions.','Do not try to bypass role restrictions. Contact your administrator if access is still denied.'],page:'Team members'},
  {id:'health',topic:'Troubleshooting',title:'Troubleshoot a slow or unavailable staging service',summary:'Check the API and ask an administrator to inspect the runtime services.',steps:['Use Check API below to test whether the application gateway can reach the API health endpoint.','This is only a basic API check, not a test of MongoDB, the embedding model, Ollama or all system components.','If the API is unreachable, verify that the staging containers are running.','When reporting an issue, include the page, action, time and sanitized error. Never share credentials, tokens or private customer data.']},
]

export function HelpCenterPage({ onNavigate }: { onNavigate: (page: string) => void }) {
  const { activeWorkspace, activeWorkspaceRole } = useAuth()
  const [query,setQuery] = useState('')
  const [topic,setTopic] = useState<(typeof topics)[number]>('All guides')
  const [health,setHealth] = useState<'idle'|'checking'|'ok'|'failed'>('idle')
  const [checkedAt,setCheckedAt] = useState('')
  const visible = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
    return guides.filter(g => (topic === 'All guides' || g.topic === topic) && words.every(word => [g.title,g.summary,g.topic,...g.steps].join(' ').toLowerCase().includes(word)))
  },[query,topic])
  async function checkApi() {
    if (health === 'checking') return
    setHealth('checking')
    try {
      const res = await fetch('/api/health', { cache: 'no-store', signal: AbortSignal.timeout(8000) })
      if (!res.ok) throw new Error('API unreachable')
      const body = await res.json() as { status?: string }
      setHealth(body.status === 'ok' ? 'ok' : 'failed')
    } catch { setHealth('failed') }
    finally { setCheckedAt(new Date().toLocaleTimeString()) }
  }
  return <section className="hc-page">
    <div className="page-heading-row"><div><div className="eyebrow page-eyebrow">PRODUCT GUIDANCE</div><h1>Help center</h1><p>Learn how to use AI Support Copilot and troubleshoot your workspace.</p></div></div>
    <section className="panel hc-hero"><div className="hc-hero-copy"><BookOpen size={25} aria-hidden="true"/><h2>How can we help?</h2><p>Find step-by-step guides for your support workflow.</p></div><label className="hc-search"><Search size={18} aria-hidden="true"/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Try: upload, agent, ticket..." aria-label="Search help guides"/></label></section>
    <div className="hc-tabs" role="group" aria-label="Help categories">{topics.map(t=><button type="button" key={t} aria-pressed={topic===t} className={topic===t?'hc-tab hc-tab-active':'hc-tab'} onClick={()=>setTopic(t)}>{t}</button>)}</div>
    <div className="hc-layout">
      <div className="hc-articles"><div className="hc-results" role="status">{visible.length} {visible.length===1?'guide':'guides'} found</div>
        {visible.length===0 && <section className="panel hc-card"><h2>No matching guides</h2><p>Try a shorter search or choose another category.</p><button type="button" className="button button-secondary" onClick={()=>{setQuery('');setTopic('All guides')}}>Clear filters</button></section>}
        {visible.map(g=><details className="panel hc-guide" key={g.id}><summary><span className="hc-guide-icon"><CircleHelp size={19} aria-hidden="true"/></span><span><small>{g.topic}</small><strong>{g.title}</strong><span className="hc-guide-summary">{g.summary}</span></span></summary><div className="hc-guide-body"><ol>{g.steps.map((step,i)=><li key={i}>{step}</li>)}</ol>{g.page && <button type="button" className="button button-secondary" onClick={()=>onNavigate(g.page!)}>Open {g.page}<ArrowRight size={14}/></button>}</div></details>)}
      </div>
      <aside className="hc-aside">
        <section className="panel hc-card"><ShieldCheck size={22} aria-hidden="true"/><h2>Your workspace</h2><dl><dt>Workspace</dt><dd>{activeWorkspace?.name??'Not selected'}</dd><dt>Your role</dt><dd className="hc-role">{activeWorkspaceRole??'Unavailable'}</dd></dl><p>Available actions depend on your current membership and permissions.</p><button type="button" className="button button-secondary" onClick={()=>onNavigate('Team members')}>Team members <ArrowRight size={14}/></button></section>
        <section className="panel hc-card"><h2>API connectivity</h2><p>Checks the API health endpoint only. This is not a full system health report.</p><div role="status" className={`hc-health hc-health-${health}`}>{({idle:'Not checked',checking:'Checking…',ok:'API responded successfully',failed:'API check failed'})[health]}</div>{checkedAt && <small>Last checked: {checkedAt}</small>}<button type="button" className="button button-secondary" disabled={health==='checking'} onClick={()=>void checkApi()}><RefreshCw size={15}/> {health==='checking'?'Checking…':'Check API'}</button></section>
        <section className="panel hc-card"><h2>Need more help?</h2><p>Contact your workspace administrator. Include the page, action and sanitized error message. Never share passwords, API keys or customer data.</p></section>
      </aside>
    </div>
  </section>
}
