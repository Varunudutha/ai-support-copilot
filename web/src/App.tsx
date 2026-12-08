import { useState, type ChangeEvent as ReactChangeEvent } from 'react'
import { Navigate, useLocation, useNavigate as useRouterNavigate } from 'react-router-dom'
import { useAuth, type WorkspaceMembership } from './auth/AuthContext'
import { LoginPage, RegisterPage, WorkspaceOnboardingPage } from './components/auth/AuthPages'
import {
  Activity,
  ArrowUpRight,
  Bell,
  BookOpen,
  Bot,
  Building2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Command,
  FileText,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Menu,
  MessageSquareText,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Ticket,
  User,
  Users,
} from 'lucide-react'
import { LiveDashboard } from './components/dashboard/LiveDashboard'
import type { ChartRange } from './data/dashboard'
import { AnalyticsPage } from './components/dashboard/AnalyticsPage'
import { AIAssistantPage } from './components/dashboard/AIAssistantPage'
import { KnowledgeBasePage } from './components/knowledge/KnowledgeBasePage'
import { ConversationsPage } from './components/dashboard/ConversationsPage'
import { AgentInboxPage } from './components/dashboard/AgentInboxPage'
import { WidgetConfigPage } from './components/dashboard/WidgetConfigPage'
import { CustomerPage } from './components/dashboard/CustomerPage'
import { SupportTicketsPage } from './components/dashboard/SupportTicketsPage'
import { TeamMembersPage } from './components/dashboard/TeamMembersPage'
import { WorkspaceSettingsPage } from './components/dashboard/WorkspaceSettingsPage'
import './conversations.css'
import './customers.css'

type NavItem = { label: string; icon: typeof LayoutDashboard; badge?: string }

const pagePaths: Record<string, string> = {
  Overview: '/',
  Conversations: '/conversations',
  'Agent inbox': '/agent-inbox',
  Customers: '/customers',
  'Knowledge base': '/knowledge-base',
  'AI assistant': '/assistant',
  'Support tickets': '/tickets',
  'Team members': '/team',
  Analytics: '/analytics',
  Settings: '/settings',
  Widget: '/widget',
  'Help center': '/help',
}

const pathPages = Object.fromEntries(Object.entries(pagePaths).map(([page, path]) => [path, page])) as Record<string, string>

const primaryNav: NavItem[] = [
  { label: 'Overview', icon: LayoutDashboard },
  { label: 'Conversations', icon: MessageSquareText },
  { label: 'Customers', icon: User },
  { label: 'Agent inbox', icon: ShieldCheck },
  { label: 'Knowledge base', icon: BookOpen },
  { label: 'AI assistant', icon: Bot },
  { label: 'Support tickets', icon: Ticket },
]

const workspaceNav: NavItem[] = [
  { label: 'Team members', icon: Users },
  { label: 'Analytics', icon: Activity },
  { label: 'Widget', icon: LayoutDashboard },
  { label: 'Settings', icon: Settings2 },
]

const pageDescriptions: Record<string, string> = {
  Conversations: 'Review customer conversations, follow up on escalations, and keep every customer moving forward.',
  Customers: 'Manage your customer contacts, view conversation history, and track customer engagement.',
  'Agent inbox': 'Manage assigned conversations, reply to customers, and coordinate with your team.',
  Widget: 'Configure the embeddable chat widget for your website, customize appearance, and manage allowed origins.',
  'Knowledge base': 'Bring your business knowledge together so your AI assistant can answer with confidence and citations.',
  'AI assistant': 'Shape your copilot\'s personality, response rules, and approved support actions.',
  'Support tickets': 'Keep track of requests that need a human touch, from first response to resolution.',
  'Team members': 'Invite teammates and decide who can manage your workspace and customer support.',
  Analytics: 'Understand support volume, customer satisfaction, and how your AI assistant is performing.',
  Settings: 'Manage your workspace profile, preferences, and integrations.',
}

function Sidebar({ activePage, onNavigate, open, onClose, workspaceName, plan, fullName, email, initials, onLogout, memberships, activeWorkspaceId, onWorkspaceChange }: {
  activePage: string
  onNavigate: (page: string) => void
  open: boolean
  onClose: () => void
  workspaceName: string
  plan: string
  fullName: string
  email: string
  initials: string
  onLogout: () => void
  memberships: WorkspaceMembership[]
  activeWorkspaceId: string
  onWorkspaceChange: (id: string) => void
}) {
  const renderNav = (items: NavItem[]) => items.map((item) => {
    const Icon = item.icon
    return (
      <button
        key={item.label}
        className={`nav-item ${activePage === item.label ? 'nav-item-active' : ''}`}
        onClick={() => { onNavigate(item.label); onClose() }}
      >
        <Icon size={18} strokeWidth={1.8} />
        <span>{item.label}</span>
        {item.badge && <span className={`nav-badge ${item.label === 'Conversations' ? 'nav-badge-primary' : ''}`}>{item.badge}</span>}
      </button>
    )
  })

  return (
    <>
      {open && <button className="sidebar-backdrop" aria-label="Close navigation" onClick={onClose} />}
      <aside className={`sidebar ${open ? 'sidebar-open' : ''}`}>
        <div className="brand-row">
          <div className="brand-mark"><Sparkles size={19} strokeWidth={2.1} /></div>
          <div className="brand-name">copilot<span>.</span></div>
          <button className="icon-button sidebar-collapse" aria-label="Close navigation" onClick={onClose}><ChevronLeft size={17} /></button>
        </div>

        <div className="workspace-switcher">
          <span className="workspace-avatar"><Building2 size={17} /></span>
          <span className="workspace-copy"><strong>{workspaceName}</strong><small>{plan.charAt(0).toUpperCase() + plan.slice(1)} workspace</small></span>
          {memberships.length > 1 ? (
            <select className="workspace-select" aria-label="Switch workspace" value={activeWorkspaceId} onChange={(event) => onWorkspaceChange(event.target.value)}>
              {memberships.map((membership) => <option key={membership.workspace.id} value={membership.workspace.id}>{membership.workspace.name}</option>)}
            </select>
          ) : <ChevronDown size={16} className="workspace-chevron" />}
        </div>

        <div className="sidebar-section-label">WORKSPACE</div>
        <nav className="sidebar-nav" aria-label="Main navigation">{renderNav(primaryNav)}</nav>

        <div className="sidebar-section-label workspace-label">MANAGE</div>
        <nav className="sidebar-nav" aria-label="Workspace management">{renderNav(workspaceNav)}</nav>

        <div className="sidebar-bottom">
          <div className="plan-card"><div className="plan-card-heading"><span>{plan.charAt(0).toUpperCase() + plan.slice(1)} plan</span></div><p>Usage limits are not tracked yet.</p><button onClick={() => onNavigate('Settings')}>Settings <ArrowUpRight size={13} /></button></div>
          <button className="help-link" onClick={() => onNavigate('Help center')}><LifeBuoy size={17} /> Help & support <ArrowUpRight size={13} /></button>
          <div className="sidebar-user">
            <div className="user-avatar">{initials}</div>
            <div className="user-copy"><strong>{fullName}</strong><small>{email}</small></div>
            <button className="icon-button user-menu-button" aria-label="Sign out" title="Sign out" onClick={onLogout}><LogOut size={16} /></button>
          </div>
        </div>
      </aside>
    </>
  )
}

function Header({ search, setSearch, onMenu, onNotifications, notificationsOpen, onHelp, activePage, initials, fullName, email, onLogout }: {
  search: string
  setSearch: (value: string) => void
  onMenu: () => void
  onNotifications: () => void
  notificationsOpen: boolean
  onHelp: () => void
  activePage: string
  initials: string
  fullName: string
  email: string
  onLogout: () => void
}) {
  const [accountMenuOpen, setAccountMenuOpen] = useState(false)

  return (
    <header className="topbar">
      <div className="topbar-left">
        <button className="icon-button mobile-menu-button" onClick={onMenu} aria-label="Open navigation"><Menu size={20} /></button>
        <div className="breadcrumbs"><span>Workspace</span><ChevronRight size={14} /><strong>{activePage}</strong></div>
      </div>
      <div className="topbar-right">
        <label className="global-search">
          <Search size={16} />
          <input value={search} onChange={(event: ReactChangeEvent<HTMLInputElement>) => setSearch(event.target.value)} placeholder="Search anything..." aria-label="Search conversations" />
          <kbd><Command size={11} /> K</kbd>
        </label>
        <button className="icon-button topbar-help" aria-label="Help center" onClick={onHelp}><CircleHelp size={18} /></button>
        <div className="notification-wrap">
          <button className={`icon-button notification-button ${notificationsOpen ? 'icon-button-selected' : ''}`} onClick={onNotifications} aria-label="Notifications">
            <Bell size={18} />
          </button>
          {notificationsOpen && (
            <div className="notification-popover">
              <div className="popover-heading"><strong>Notifications</strong></div>
              <p style={{ padding: 16 }}>Notification history is not connected yet.</p>
            </div>
          )}
        </div>
        <div className="account-menu-wrap">
          <button
            type="button"
            className="topbar-avatar"
            aria-label="Open account menu"
            aria-haspopup="menu"
            aria-expanded={accountMenuOpen}
            onClick={() => setAccountMenuOpen((open) => !open)}
          >
            {initials}
          </button>
          {accountMenuOpen && (
            <div className="account-menu" role="menu" aria-label="Account menu">
              <div className="account-menu-identity">
                <strong>{fullName}</strong>
                <span>{email}</span>
              </div>
              <div className="account-menu-divider" />
              <button
                type="button"
                className="account-menu-logout"
                role="menuitem"
                onClick={() => { setAccountMenuOpen(false); onLogout() }}
              >
                <LogOut size={16} />
                Sign out
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}

function ComingSoonPage({ title, onBack }: { title: string; onBack: () => void }) {
  const description = pageDescriptions[title] ?? 'Find product guidance and answers to common questions about your workspace.'
  const Icon = [...primaryNav, ...workspaceNav].find((item) => item.label === title)?.icon ?? FileText
  return (
    <div className="coming-soon-wrap">
      <div className="coming-soon-breadcrumb"><span>Workspace</span><ChevronRight size={14} /><strong>{title}</strong></div>
      <div className="coming-soon-card">
        <div className="coming-soon-icon"><Icon size={25} /></div>
        <span className="coming-soon-tag">ON THE ROADMAP</span>
        <h1>{title}</h1>
        <p>{description}</p>
        <div className="coming-soon-divider" />
        <div className="coming-soon-status"><span><i /> Foundation in progress</span><span>Milestone 01</span></div>
        <button className="button button-primary" onClick={onBack}><ChevronLeft size={16} /> Back to overview</button>
      </div>
    </div>
  )
}

function AppContent() {
  const { user, memberships, activeWorkspace, loading, signOut, setActiveWorkspace } = useAuth()
  const routerNavigate = useRouterNavigate()
  const location = useLocation()
  const activePage = pathPages[location.pathname] ?? 'Help center'
  const [range, setRange] = useState<ChartRange>('30 days')
  const [search, setSearch] = useState('')
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [notificationsOpen, setNotificationsOpen] = useState(false)

  if (loading) {
    return <div className="auth-loading"><span className="brand-mark"><Sparkles size={18} /></span><span>Preparing your workspace…</span></div>
  }

  if (location.pathname === '/login' || location.pathname === '/register') {
    if (user) return <Navigate to={memberships.length ? '/' : '/onboarding'} replace />
    return location.pathname === '/register' ? <RegisterPage /> : <LoginPage />
  }

  if (!user) return <Navigate to="/login" replace />
  if (memberships.length === 0 && location.pathname !== '/onboarding') return <Navigate to="/onboarding" replace />
  if (memberships.length > 0 && location.pathname === '/onboarding') return <Navigate to="/" replace />
  if (location.pathname === '/onboarding') return <WorkspaceOnboardingPage />

  const displayName = user.fullName.trim()
  const firstName = displayName.split(/\s+/)[0] || 'there'
  const initials = displayName.split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('') || 'U'
  const workspaceName = activeWorkspace?.name ?? 'Workspace'
  const workspacePlan = activeWorkspace?.plan ?? 'free'
  const currentWorkspaceId = activeWorkspace?.id ?? ''

  const navigate = (page: string) => {
    routerNavigate(pagePaths[page] ?? '/help')
    setNotificationsOpen(false)
    setSearch('')
  }

  return (
    <div className="app-shell">
      <Sidebar activePage={activePage} onNavigate={navigate} open={sidebarOpen} onClose={() => setSidebarOpen(false)} workspaceName={workspaceName} plan={workspacePlan} fullName={user.fullName} email={user.email} initials={initials} onLogout={() => { void signOut().then(() => routerNavigate('/login', { replace: true })) }} memberships={memberships} activeWorkspaceId={currentWorkspaceId} onWorkspaceChange={setActiveWorkspace} />
      <div className="main-shell">
        <Header search={search} setSearch={setSearch} onMenu={() => setSidebarOpen(true)} onNotifications={() => setNotificationsOpen((value) => !value)} notificationsOpen={notificationsOpen} onHelp={() => navigate('Help center')} activePage={activePage} initials={initials} fullName={user.fullName} email={user.email} onLogout={() => { void signOut().then(() => routerNavigate('/login', { replace: true })) }} />
        <main className="main-content" onClick={() => { if (notificationsOpen) setNotificationsOpen(false) }}>
          {activePage === 'Overview' ? (
            <LiveDashboard key={currentWorkspaceId} range={range} setRange={setRange} search={search} onViewAll={() => navigate('Conversations')} firstName={firstName} />
          ) : activePage === 'Conversations' ? (
            <ConversationsPage />
          ) : activePage === 'Settings' ? (
            <WorkspaceSettingsPage key={currentWorkspaceId} />
          ) : activePage === 'Team members' ? (
            <TeamMembersPage />
          ) : activePage === 'Support tickets' ? (
            <SupportTicketsPage />
          ) : activePage === 'Customers' ? (
            <CustomerPage />
          ) : activePage === 'Agent inbox' ? (
            <AgentInboxPage />
          ) : activePage === 'Widget' ? (
            <WidgetConfigPage />
          ) : activePage === 'Analytics' ? (
            <AnalyticsPage key={currentWorkspaceId} />
          ) : activePage === 'AI assistant' ? (
            <AIAssistantPage key={currentWorkspaceId} />
          ) : activePage === 'Knowledge base' ? (
            <KnowledgeBasePage />
          ) : (
            <ComingSoonPage title={activePage} onBack={() => navigate('Overview')} />
          )}
          <footer className="app-footer"><span>© 2026 Copilot Inc.</span><span><a href="#privacy">Privacy</a><a href="#terms">Terms</a><a href="#status">System status <i /></a></span></footer>
        </main>
      </div>
      <button className="floating-test-button" onClick={() => navigate('AI assistant')}><Sparkles size={16} /> Test assistant</button>
    </div>
  )
}


export default function App() {
  return <AppContent />
}
