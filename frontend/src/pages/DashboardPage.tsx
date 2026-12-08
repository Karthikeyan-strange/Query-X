import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import {
  Activity, AlertTriangle, ArrowDownRight, ArrowRight, ArrowUpRight, Bell,
  Check, CheckCircle2, ChevronDown, ChevronRight, ClipboardList, Clock3, CloudRain,
  Command, Compass, Edit3, FileSearch, FileText, Filter, LogOut, MapPin, Menu, MessageSquareText, MoreHorizontal,
  PackageCheck, Plug, Search, Settings, ShieldCheck, Truck, UserCheck, UserPlus, UserRound, Users, Copy, Send, Sparkles, X,
} from 'lucide-react'
import DeliveryMap from '../components/dashboard/DeliveryMap'
import { ThemeToggle } from '../hooks/useTheme'
import { api, getStoredUser, setAuthToken, setStoredUser } from '../api/client'

function getUserProfile() {
  const stored = getStoredUser()
  const id = stored?.id || ''
  const name = stored?.name || 'Priya Srinivasan'
  const roleRaw = stored?.role || 'SUPPORT'
  const role = roleRaw === 'ADMIN' ? 'System Administrator' : roleRaw === 'SUPERVISOR' ? 'Logistics Supervisor' : 'Support Agent'
  const initials = name
    .split(' ')
    .filter(Boolean)
    .map((n: string) => n[0])
    .slice(0, 2)
    .join('')
    .toUpperCase() || 'PS'
  const firstName = name.split(' ')[0] || 'Priya'
  return { id, name, role, initials, firstName }
}

type View = 'Dashboard' | 'Complaints' | 'Investigations' | 'Escalated Cases' | 'Regional Events' | 'Shipment Tracking' | 'Integrations'
type Complaint = {
  id: string; rawId?: string; customer: string; customerEmail?: string; initials: string; order: string; category: string; location: string;
  priority: 'Critical' | 'High' | 'Medium' | 'Low'; status: 'New' | 'Investigating' | 'AI Review' | 'Escalated' | 'Resolved';
  agent: string; received: string; age: string; summary: string; rawReceivedAt: string
}

type TransitHazard = {
  id: string
  title: string
  description: string
  impact: string
  region: string
}

const SLA_HOURS_BY_PRIORITY: Record<Complaint['priority'], number> = {
  Critical: 2,
  High: 4,
  Medium: 8,
  Low: 24,
}

function getSlaInfo(priority: Complaint['priority'], rawReceivedAt: string, status: Complaint['status']) {
  if (status === 'Resolved') {
    return { label: 'SLA Met', tone: 'sla-normal' }
  }
  const targetMins = (SLA_HOURS_BY_PRIORITY[priority] ?? 8) * 60
  const receivedMs = rawReceivedAt ? new Date(rawReceivedAt).getTime() : Date.now()
  const elapsedMins = Math.max(0, Math.floor((Date.now() - receivedMs) / 60000))
  const remaining = targetMins - elapsedMins

  const formatDuration = (mins: number) => {
    const abs = Math.abs(mins)
    const h = Math.floor(abs / 60)
    const m = abs % 60
    return h > 0 ? `${h}h ${m}m` : `${m}m`
  }

  if (remaining <= 0) {
    return { label: `Breached (+${formatDuration(remaining)})`, tone: 'sla-breached' }
  }
  if (remaining <= 60) {
    return { label: `${formatDuration(remaining)} left`, tone: 'sla-urgent' }
  }
  return { label: `${formatDuration(remaining)} left`, tone: 'sla-normal' }
}

function getLinkedTransitEvent(complaint: Complaint): TransitHazard | null {
  const loc = `${complaint.location} ${complaint.summary}`.toLowerCase()
  if (loc.includes('coimbatore') || loc.includes('salem') || loc.includes('erode')) {
    return {
      id: 'EVT-SLM-544',
      title: 'NH 544 Road Diversion & Culvert Work',
      description: 'Active highway lane closure near Perundurai forcing line-haul trucks onto secondary arterial roads.',
      impact: 'NH 544 Corridor · +4 to 6h transit delay',
      region: 'Salem – Coimbatore Corridor',
    }
  }
  if (loc.includes('madurai')) {
    return {
      id: 'EVT-MDU-209',
      title: 'Mattuthavani Regional Hub Congestion',
      description: 'High inbound parcel volume combined with overnight sorting capacity constraints at Madurai Terminal.',
      impact: 'Madurai Sorting Hub · +8h processing delay',
      region: 'Madurai Distribution Zone',
    }
  }
  if (loc.includes('cuddalore') || loc.includes('nagapattinam')) {
    return {
      id: 'EVT-CUD-312',
      title: 'Coastal Heavy Rain & Wind Advisory',
      description: 'Heavy coastal rain and high-wind watch slowing linehaul dispatch along the Cuddalore–Nagapattinam belt.',
      impact: 'Coastal Corridor · +3h weather buffer',
      region: 'Cuddalore – Nagapattinam Coast',
    }
  }
  if (loc.includes('chennai') || loc.includes('adyar')) {
    return {
      id: 'EVT-CHN-841',
      title: 'Adyar River Basin Flood Watch',
      description: 'Waterlogging across 8 low-lying South Chennai delivery zones slowing hub-to-doorstep transit.',
      impact: 'Chennai Metro Hub · Flood Watch (+6h)',
      region: 'Chennai South Corridor',
    }
  }
  return null
}

function inferLocation(dto: any): string {
  const text = `${dto.emailSubject || ''} ${dto.emailBody || ''}`.toLowerCase()
  if (text.includes('coimbatore')) return 'Coimbatore, TN'
  if (text.includes('salem')) return 'Salem, TN'
  if (text.includes('madurai')) return 'Madurai, TN'
  if (text.includes('erode')) return 'Erode, TN'
  if (text.includes('trichy') || text.includes('tiruchirappalli')) return 'Tiruchirappalli, TN'
  if (text.includes('chennai') || text.includes('adyar')) return 'Chennai, TN'

  const hubs = ['Chennai, TN', 'Coimbatore, TN', 'Madurai, TN', 'Salem, TN', 'Tiruchirappalli, TN']
  const seed = (dto.complaintId || dto.orderNumber || '').split('').reduce((acc: number, ch: string) => acc + ch.charCodeAt(0), 0)
  return hubs[seed % hubs.length]
}

function mapDtoToComplaint(dto: any): Complaint {
  const customer = dto.customerName || (dto.customerEmail ? dto.customerEmail.split('@')[0] : 'Customer')
  const initials = customer.split(' ').filter(Boolean).map((n: string) => n[0]).slice(0, 2).join('').toUpperCase() || 'CU'
  const id = dto.complaintId ? ('CMP-' + dto.complaintId.slice(-5).toUpperCase()) : 'CMP-00000'
  const order = dto.orderNumber || dto.extractedOrderId || 'N/A'
  const categoryRaw = dto.complaintType || 'Delayed delivery'
  const category = categoryRaw.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c: string) => c.toUpperCase())
  const location = inferLocation(dto)
  const priorityRaw = dto.urgency || 'High'
  const priority = priorityRaw.charAt(0).toUpperCase() + priorityRaw.slice(1).toLowerCase()
  const statusRaw = dto.status || 'New'
  const status = statusRaw === 'RECEIVED' ? 'New' : statusRaw === 'INVESTIGATING' ? 'Investigating' : statusRaw === 'AI_REVIEW' ? 'AI Review' : (statusRaw === 'RESOLVED' || statusRaw === 'CLOSED') ? 'Resolved' : statusRaw === 'ESCALATED' ? 'Escalated' : 'New'
  const agent = dto.assignedToName && dto.assignedToName !== 'Unassigned' ? dto.assignedToName : 'Unassigned'

  let received = 'Today, 10:00 AM'
  let age = 'Just now'
  if (dto.receivedAt) {
    try {
      const d = new Date(dto.receivedAt)
      received = 'Today, ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      const diffMins = Math.max(1, Math.floor((Date.now() - d.getTime()) / 60000))
      age = diffMins < 60 ? (diffMins + ' min ago') : (Math.floor(diffMins / 60) + ' hr ago')
    } catch {}
  }

  const summary = dto.emailBody || dto.emailSubject || 'Complaint reported by customer via portal.'

  return {
    id,
    rawId: dto.complaintId,
    customer,
    customerEmail: dto.customerEmail,
    initials,
    order,
    category,
    location,
    priority: (['Critical', 'High', 'Medium', 'Low'].includes(priority) ? priority : 'High') as any,
    status: (['New', 'Investigating', 'AI Review', 'Escalated', 'Resolved'].includes(status) ? status : 'New') as any,
    agent,
    received,
    age,
    summary,
    rawReceivedAt: dto.receivedAt || new Date().toISOString(),
  }
}

const REGIONAL_INCIDENTS = [
  'Chennai flood watch · Adyar River basin · 8 zones at risk',
  'Salem corridor closure · NH 544 · +4 hr transit',
  'Coastal rain band · Cuddalore · 3 hubs monitoring',
]

const navItems: { label: View; icon: typeof Activity }[] = [
  { label: 'Dashboard', icon: Command }, { label: 'Complaints', icon: MessageSquareText },
  { label: 'Investigations', icon: FileSearch }, { label: 'Escalated Cases', icon: AlertTriangle },
  { label: 'Regional Events', icon: CloudRain }, { label: 'Shipment Tracking', icon: Truck },
  { label: 'Integrations', icon: Plug },
]

function navigate(path: string) {
  window.history.pushState({}, '', path)
  window.dispatchEvent(new PopStateEvent('popstate'))
}

function pathFor(view: View) { return view === 'Dashboard' ? '/' : `/${view.toLowerCase().replaceAll(' ', '-')}` }

function Sidebar({ active, counts, onNavigate, mobileOpen, closeMobile }: { active: View; counts: Partial<Record<View, number>>; onNavigate: (view: View) => void; mobileOpen: boolean; closeMobile: () => void }) {
  const user = getUserProfile()
  return <>
    {mobileOpen && <button className="sidebar-scrim" aria-label="Close navigation" onClick={closeMobile} />}
    <aside className={`ops-sidebar${mobileOpen ? ' sidebar-open' : ''}`}>
      <a className="ops-brand" href="/" onClick={(e) => { e.preventDefault(); onNavigate('Dashboard') }}>
        <span className="ops-brand-mark"><PackageCheck size={21} strokeWidth={1.8} /></span>
        <span><b>Logistics Core</b><small>INVESTIGATION PLATFORM</small></span>
      </a>
      <div className="sidebar-workspace"><span className="workspace-label">WORKSPACE</span><button className="workspace-button"><span className="workspace-avatar">S</span><span>South Region<small>Support operations</small></span><ChevronDown size={15} /></button></div>
      <nav className="sidebar-nav" aria-label="Main navigation"><span className="workspace-label">OPERATIONS</span>
        {navItems.map(({ label, icon: Icon }) => {
          const count = counts[label]
          return <a key={label} href={pathFor(label)} onClick={(e) => { e.preventDefault(); onNavigate(label); closeMobile() }} className={`sidebar-link${active === label ? ' active' : ''}`} aria-current={active === label ? 'page' : undefined}>
            <Icon size={17} strokeWidth={1.8} /><span>{label}</span>{count !== undefined && <small>{count}</small>}
          </a>
        })}
      </nav>
      <div className="sidebar-bottom">
        <div className="sidebar-status"><span className="live-indicator" /><span>All systems operational</span><ChevronRight size={14} /></div>
        <a className="sidebar-link" href="/profile" onClick={(e) => { e.preventDefault(); navigate('/profile') }}><UserRound size={17} /><span>My profile</span></a>
        <a className="sidebar-link" href="/settings" onClick={(e) => { e.preventDefault(); navigate('/settings') }}><Settings size={17} /><span>Settings</span></a>
        <button className="sidebar-user" onClick={() => navigate('/profile')}><span className="agent-avatar">{user.initials}</span><span><b>{user.name}</b><small>{user.role}</small></span><MoreHorizontal size={17} /></button>
        <button className="sidebar-logout" onClick={() => { localStorage.clear(); window.location.assign('/') }}><LogOut size={16} /><span>Log out</span></button>
      </div>
    </aside>
  </>
}

function Navbar({ onMenu, onNavigate }: { onMenu: () => void; onNavigate: (view: View) => void }) {
  const user = getUserProfile()
  const [query, setQuery] = useState('')
  const [showNotifications, setShowNotifications] = useState(false)
  function submitSearch(e: FormEvent) { e.preventDefault(); if (query.trim()) { onNavigate('Shipment Tracking'); navigate(`/shipment-tracking?order=${encodeURIComponent(query.trim())}`) } }
  return <header className="ops-navbar">
    <button className="mobile-menu" onClick={onMenu} aria-label="Open navigation"><Menu size={20} /></button>
    <form className="global-search" onSubmit={submitSearch}><Search size={17} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search complaints, orders, or customers..." aria-label="Search complaints, orders or customers" /><kbd>⌘ K</kbd></form>
    <div className="navbar-right"><span className="navbar-date"><Clock3 size={14} /> Thu, 5 Nov</span>
      <ThemeToggle />
      <div className="notification-wrap"><button className={`icon-button notification-button${showNotifications ? ' is-open' : ''}`} onClick={() => setShowNotifications(!showNotifications)} aria-label="Notifications"><Bell size={18} /><i /></button>
        {showNotifications && <div className="notification-popover"><div className="popover-heading"><b>Notifications</b><span>3 new</span></div><p><AlertTriangle size={15} /> Flood alert updated near Chennai</p><p><MessageSquareText size={15} /> 2 new customer complaints</p><p><Clock3 size={15} /> Investigation CMP-28490 needs review</p></div>}
      </div>
      <button className="navbar-profile" onClick={() => navigate('/profile')}><span className="agent-avatar">{user.initials}</span><span><b>{user.name}</b><small>{user.role}</small></span><ChevronDown size={14} /></button>
      <button
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          padding: '6px 12px',
          background: '#b54738',
          color: '#ffffff',
          border: 'none',
          borderRadius: '4px',
          fontWeight: 600,
          fontSize: '11px',
          cursor: 'pointer'
        }}
        onClick={() => {
          localStorage.clear()
          window.location.assign('/')
        }}
      >
        <LogOut size={14} />
        <span>Log out</span>
      </button>
    </div>
  </header>
}

function KpiCard({ title, value, detail, trend, icon, tone, onClick }: { title: string; value: string; detail: string; trend?: string; icon: ReactNode; tone: string; onClick: () => void }) {
  return <button className={`kpi-card kpi-${tone}`} onClick={onClick}><span className="kpi-top"><span className="kpi-icon">{icon}</span><ArrowRight className="kpi-arrow" size={16} /></span><span className="kpi-value-row"><b>{value}</b>{trend && <small className="kpi-trend"><ArrowUpRight size={13} />{trend}</small>}</span><span className="kpi-title">{title}</span><span className="kpi-detail">{detail}</span></button>
}

function StatusBadge({ status }: { status: Complaint['status'] }) { return <span className={`status-badge status-${status.toLowerCase().replace(' ', '-')}`}><i />{status}</span> }
function PriorityBadge({ priority }: { priority: Complaint['priority'] }) { return <span className={`priority-badge priority-${priority.toLowerCase()}`}><i />{priority}</span> }

function ComplaintsTable({ rows, onOpen, onAssignMe, onViewAll, compact = false }: { rows: Complaint[]; onOpen: (complaint: Complaint) => void; onAssignMe: (complaint: Complaint) => void; onViewAll?: () => void; compact?: boolean }) {
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState(() => new URLSearchParams(window.location.search).get('status') ?? 'All status')
  const [priority, setPriority] = useState('All priorities')
  const [category, setCategory] = useState('All categories')
  const [date, setDate] = useState('All dates')

  const priorityCounts = useMemo(() => {
    const counts: Record<string, number> = { All: rows.length, Critical: 0, High: 0, Medium: 0, Low: 0 }
    rows.forEach((r) => {
      if (counts[r.priority] !== undefined) counts[r.priority] += 1
    })
    return counts
  }, [rows])

  const filtered = useMemo(() => rows.filter((c) => {
    const haystack = `${c.id} ${c.customer} ${c.order} ${c.category} ${c.location} ${c.agent}`.toLowerCase()
    const withinDate = date === 'All dates' || date === 'Last 7 days' || (date === 'Today' && c.received.startsWith('Today'))
    return haystack.includes(search.toLowerCase()) && (status === 'All status' || c.status === status) && (priority === 'All priorities' || c.priority === priority) && (category === 'All categories' || c.category === category) && withinDate
  }), [rows, search, status, priority, category, date])

  const pillLevels: Array<{ label: string; value: string; cls: string }> = [
    { label: 'All', value: 'All priorities', cls: '' },
    { label: 'Critical', value: 'Critical', cls: 'pill-critical' },
    { label: 'High', value: 'High', cls: 'pill-high' },
    { label: 'Medium', value: 'Medium', cls: 'pill-medium' },
    { label: 'Low', value: 'Low', cls: 'pill-low' },
  ]

  return <section className={`panel complaint-panel${compact ? ' compact-panel' : ''}`}>
    <div className="panel-heading"><div><span className="section-kicker">REAL-TIME TRIAGE QUEUE</span><h2>{compact ? 'Recent complaints' : 'Customer complaints'} <span className="heading-count">{filtered.length}</span></h2><p>{compact ? 'Newest complaints appear instantly with SLA urgency.' : 'Review, prioritize by SLA countdown, and assign incoming cases in one click.'}</p></div>{onViewAll && <button className="text-action" onClick={onViewAll}>View all complaints <ArrowRight size={15} /></button>}</div>
    <div className="priority-pill-bar" role="group" aria-label="Filter queue by priority">
      {pillLevels.map((pill) => {
        const isActive = priority === pill.value
        const count = priorityCounts[pill.label] ?? 0
        return (
          <button
            key={pill.label}
            type="button"
            className={`priority-filter-pill ${pill.cls}${isActive ? ' active' : ''}`}
            onClick={() => setPriority(pill.value)}
          >
            <span>{pill.label}</span>
            <span className="pill-count">{count}</span>
          </button>
        )
      })}
    </div>
    <div className="table-toolbar"><label className="table-search"><Search size={15} /><input placeholder="Search by ID, customer, or order..." value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search complaints" /><kbd>/</kbd></label>
      {!compact && <div className="filter-controls"><Filter size={15} /><select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter complaint status"><option>All status</option>{['New', 'Investigating', 'AI Review', 'Escalated', 'Resolved'].map((v) => <option key={v}>{v}</option>)}</select><select value={priority} onChange={(e) => setPriority(e.target.value)} aria-label="Filter by priority"><option>All priorities</option>{['Critical', 'High', 'Medium', 'Low'].map((v) => <option key={v}>{v}</option>)}</select><select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Filter by category"><option>All categories</option>{['Delayed delivery', 'Package not received', 'Damaged package', 'Missed delivery', 'Wrong address'].map((v) => <option key={v}>{v}</option>)}</select><select value={date} onChange={(e) => setDate(e.target.value)} aria-label="Filter by date"><option>All dates</option><option>Today</option><option>Last 7 days</option></select></div>}
    </div>
    <div className="table-scroll"><table className="complaints-table"><thead><tr><th>COMPLAINT ID</th><th>CUSTOMER</th><th>ORDER ID</th><th>CATEGORY</th><th>LOCATION</th><th>PRIORITY</th><th>SLA COUNTDOWN</th><th>STATUS</th><th>ASSIGNED AGENT</th><th>RECEIVED</th><th /></tr></thead><tbody>
      {filtered.slice(0, compact ? 5 : undefined).map((c, idx) => {
        const sla = getSlaInfo(c.priority, c.rawReceivedAt, c.status)
        return (
          <tr key={c.rawId || `${c.id}-${idx}`} onClick={() => onOpen(c)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onOpen(c)}>
            <td className="complaint-id">{c.id}</td>
            <td><span className="customer-cell"><span className="customer-avatar">{c.initials}</span><b>{c.customer}</b></span></td>
            <td className="order-id">{c.order}</td>
            <td>{c.category}</td>
            <td><span className="location-cell"><MapPin size={13} />{c.location}</span></td>
            <td><PriorityBadge priority={c.priority} /></td>
            <td className="sla-cell"><span className={`sla-badge ${sla.tone}`}><Clock3 size={11} /> {sla.label}</span></td>
            <td><StatusBadge status={c.status} /></td>
            <td className="agent-cell">
              {c.agent === 'Unassigned' ? (
                <button
                  type="button"
                  className="btn-assign-me"
                  onClick={(e) => { e.stopPropagation(); onAssignMe(c) }}
                  title="Assign case to yourself in one click"
                >
                  <UserPlus size={12} /> Assign to me
                </button>
              ) : (
                <span className="agent-assigned-tag"><UserCheck size={12} /> {c.agent}</span>
              )}
            </td>
            <td className="received-cell">{c.received}</td>
            <td><button className="row-open" aria-label={`View complaint ${c.id}`} onClick={(e) => { e.stopPropagation(); onOpen(c) }}><ChevronRight size={16} /></button></td>
          </tr>
        )
      })}
      {filtered.length === 0 && <tr><td colSpan={11} className="empty-state"><Search size={20} /><b>No complaints match these filters</b><span>Try adjusting your search or filters.</span></td></tr>}
    </tbody></table></div>
    {!compact && <div className="table-footer"><span>Showing <b>{filtered.length}</b> of <b>{rows.length}</b> complaints</span><div><button disabled>Previous</button><button className="pagination-current">1</button><button>2</button><button>3</button><button>Next <ChevronRight size={14} /></button></div></div>}
  </section>
}

function ActivityFeed() {
  const feed = [
    { icon: MessageSquareText, tone: 'gold', title: 'New complaint received', detail: 'CMP-28491 · Delayed delivery in Chennai', time: '10:42 AM', who: 'Customer portal' },
    { icon: Activity, tone: 'teal', title: 'AI investigation initiated', detail: 'Order TN-78420319 · 4 evidence sources linked', time: '10:39 AM', who: 'Investigation engine' },
    { icon: CloudRain, tone: 'red', title: 'Regional disruption detected', detail: 'Flood risk elevated near Adyar River basin', time: '10:26 AM', who: 'Regional monitoring' },
    { icon: Users, tone: 'brown', title: 'Case escalated to investigator', detail: 'CMP-28490 · Delivery confirmation mismatch', time: '10:18 AM', who: 'Karthik R.' },
    { icon: Check, tone: 'teal', title: 'Customer response generated', detail: 'CMP-28487 · Address correction confirmed', time: '9:54 AM', who: 'AI-assisted response' },
  ]
  return <section className="panel activity-panel"><div className="panel-heading"><div><span className="section-kicker">INVESTIGATION LOG</span><h2>Recent activity</h2><p>Latest updates across your region.</p></div><button className="icon-button" aria-label="More activity options"><MoreHorizontal size={18} /></button></div>
    <div className="activity-list">{feed.map(({ icon: Icon, tone, title, detail, time, who }) => <div className="activity-item" key={title}><div className={`activity-icon activity-${tone}`}><Icon size={15} /></div><span className="activity-line" /> <div className="activity-copy"><div><b>{title}</b><time>{time}</time></div><p>{detail}</p><small>{who}</small></div></div>)}</div>
    <button className="activity-link">View activity log <ArrowRight size={15} /></button>
  </section>
}

function QuickActions({ onNavigate }: { onNavigate: (view: View) => void }) {
  const actions: { label: string; description: string; icon: typeof Activity; view: View }[] = [
    { label: 'All complaints', description: 'Review incoming cases', icon: ClipboardList, view: 'Complaints' },
    { label: 'Active investigations', description: 'Track open work', icon: FileSearch, view: 'Investigations' },
    { label: 'Escalated cases', description: 'Needs human review', icon: AlertTriangle, view: 'Escalated Cases' },
    { label: 'Regional events', description: 'Monitor disruptions', icon: Compass, view: 'Regional Events' },
    { label: 'Search shipment', description: 'Look up an order ID', icon: Truck, view: 'Shipment Tracking' },
  ]
  return <section className="quick-actions"><div className="quick-heading"><span className="section-kicker">MOVE WORK FORWARD</span><h2>Quick actions</h2></div><div className="quick-grid">{actions.map(({ label, description, icon: Icon, view }) => <button key={label} className="quick-action" onClick={() => onNavigate(view)}><span className="quick-icon"><Icon size={17} /></span><span><b>{label}</b><small>{description}</small></span><ArrowRight size={15} /></button>)}</div></section>
}

function ComplaintDetail({
  complaint,
  onBack,
  onAssignMe,
  onResolve,
}: {
  complaint: Complaint
  onBack: () => void
  onAssignMe: (c: Complaint) => void
  onResolve: (c: Complaint, replySubject: string, replyBody: string) => void
}) {
  const user = getUserProfile()
  const hazard = useMemo(() => getLinkedTransitEvent(complaint), [complaint])
  const sla = useMemo(() => getSlaInfo(complaint.priority, complaint.rawReceivedAt, complaint.status), [complaint])

  const defaultSubject = hazard
    ? `Delivery Update: Order ${complaint.order} — ${hazard.title}`
    : `Delivery Update: Order ${complaint.order} — Priority Dispatch Status`
  const defaultBody = hazard
    ? `Dear ${complaint.customer},\n\nThank you for reaching out to QueryX Support regarding your order ${complaint.order} (${complaint.category}).\n\nOur investigation linked your shipment to an active regional transit event: ${hazard.title} (${hazard.impact}) affecting the ${hazard.region}.\n\nCurrent Action & Next Steps:\n• ${hazard.description}\n• Our dispatch operations desk has flagged consignment ${complaint.order} for priority rerouting via ${complaint.location}.\n• A local delivery representative will confirm updated doorstep delivery timing shortly.\n\nThank you for your patience and understanding.\n\nWarm regards,\n${user.name}\nQueryX Logistics Support Team`
    : `Dear ${complaint.customer},\n\nThank you for reaching out to QueryX Support regarding your order ${complaint.order} (${complaint.category}).\n\nWe have reviewed your shipment at our ${complaint.location} operations hub. There are no regional weather or road hazards affecting this corridor.\n\nCurrent Action & Next Steps:\n• Our dispatch operations desk has flagged consignment ${complaint.order} for priority processing and hub verification.\n• A local delivery representative will confirm updated doorstep delivery timing shortly.\n\nThank you for your patience and understanding.\n\nWarm regards,\n${user.name}\nQueryX Logistics Support Team`

  const [showModal, setShowModal] = useState(false)
  const [assistantStep, setAssistantStep] = useState<'review' | 'edit' | 'send'>('review')
  const [copied, setCopied] = useState(false)
  const [isSent, setIsSent] = useState(false)
  const [draftSubject, setDraftSubject] = useState(defaultSubject)
  const [draftBody, setDraftBody] = useState(defaultBody)
  const [sentReply, setSentReply] = useState<{ subject: string; body: string; time: string; agent: string } | null>(null)

  useEffect(() => {
    setDraftSubject(defaultSubject)
    setDraftBody(defaultBody)
    setAssistantStep('review')
    setIsSent(false)
    setSentReply(null)
  }, [complaint.id, defaultSubject, defaultBody])

  const handleCopy = () => {
    navigator.clipboard.writeText(`${draftSubject}\n\n${draftBody}`)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const handleSend = () => {
    setAssistantStep('send')
    setIsSent(true)
    setTimeout(() => {
      const sentAt = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      setSentReply({ subject: draftSubject, body: draftBody, time: `Today, ${sentAt}`, agent: user.name })
      onResolve(complaint, draftSubject, draftBody)
      setIsSent(false)
      setShowModal(false)
    }, 650)
  }

  return (
    <div className="detail-page">
      <button className="detail-back" onClick={onBack}><ChevronRight size={15} /> Back to complaints</button>
      <div className="detail-title-row">
        <div><span className="section-kicker">CASE INVESTIGATION · {complaint.id}</span><h1>{complaint.category}</h1><p>{complaint.summary}</p></div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <span className={`sla-badge ${sla.tone}`}><Clock3 size={12} /> {sla.label}</span>
          <PriorityBadge priority={complaint.priority} />
        </div>
      </div>

      <div className="detail-grid">
        <section className="panel detail-main">
          <div className="panel-heading"><div><span className="section-kicker">INVESTIGATION STATUS</span><h2>Case overview</h2></div><StatusBadge status={complaint.status} /></div>
          <div className="detail-timeline">
            <div className="timeline-step done"><i><Check size={13} /></i><span><b>Complaint received</b><small>{complaint.received} · Customer portal</small></span></div>
            <div className="timeline-step done"><i><Check size={13} /></i><span><b>{hazard ? `Transit hazard linked (${hazard.id})` : 'Corridor check completed'}</b><small>{hazard ? `${hazard.title} · ${hazard.impact}` : `No active transit hazard near ${complaint.location}`}</small></span></div>
            <div className={`timeline-step ${complaint.agent !== 'Unassigned' ? 'done' : 'current'}`}><i><Activity size={13} /></i><span><b>Agent review</b><small>{complaint.agent === 'Unassigned' ? 'Unassigned — click Assign to me' : `Assigned to ${complaint.agent}`}</small></span></div>
            <div className={`timeline-step ${sentReply || complaint.status === 'Resolved' ? 'done' : ''}`}><i><MessageSquareText size={13} /></i><span><b>Customer response</b><small>{sentReply || complaint.status === 'Resolved' ? 'Approved & dispatched to customer' : 'AI draft awaiting agent approval'}</small></span></div>
          </div>
          <div className="detail-actions">
            <button className="primary-action" onClick={() => { setAssistantStep('review'); setShowModal(true) }}>
              Open AI response assistant <Sparkles size={14} />
            </button>
            {complaint.agent === 'Unassigned' ? (
              <button className="secondary-action" onClick={() => onAssignMe(complaint)}>
                <UserPlus size={14} /> Assign to me
              </button>
            ) : (
              <button className="secondary-action" onClick={() => onAssignMe(complaint)}>
                <UserCheck size={14} /> Assigned: {complaint.agent}
              </button>
            )}
          </div>
        </section>

        <section className="panel detail-facts">
          <div className="panel-heading"><div><span className="section-kicker">SHIPMENT RECORD</span><h2>Customer & order</h2></div></div>
          <dl>
            <div><dt>Customer</dt><dd>{complaint.customer}</dd></div>
            <div><dt>Order ID</dt><dd>{complaint.order}</dd></div>
            <div><dt>Location</dt><dd>{complaint.location}</dd></div>
            <div><dt>SLA Window</dt><dd>{sla.label}</dd></div>
            <div><dt>Nearby Hazard</dt><dd>{hazard ? `${hazard.id} (${hazard.title})` : 'None nearby'}</dd></div>
            <div><dt>Assigned agent</dt><dd>{complaint.agent}</dd></div>
          </dl>
        </section>
      </div>

      {/* Unified Message Thread: Customer notes, order facts, hazard evidence, AI draft & agent replies in one audit trail */}
      <section className="panel unified-thread-panel">
        <div className="panel-heading">
          <div>
            <span className="section-kicker">UNIFIED MESSAGE THREAD</span>
            <h2>Audit trail · Customer, order & agent timeline</h2>
            <p>Customer notes, live shipment facts, cited regional hazards, and approved agent replies in one unified thread.</p>
          </div>
          <span className="thread-tag"><FileText size={12} /> Single audit trail</span>
        </div>

        <div className="audit-thread-list">
          <div className="audit-item">
            <div className="audit-marker"><MessageSquareText size={15} /></div>
            <div className="audit-body">
              <div className="audit-head">
                <b>Customer Note · {complaint.customer}</b>
                <span className="audit-source">Customer Portal Intake</span>
                <time>{complaint.received}</time>
              </div>
              <p className="audit-summary">"{complaint.summary}"</p>
              <div className="audit-tags">
                <span>Order: {complaint.order}</span>
                <span>Category: {complaint.category}</span>
                <span>Priority: {complaint.priority}</span>
              </div>
            </div>
          </div>

          <div className="audit-item">
            <div className="audit-marker marker-facts"><Truck size={15} /></div>
            <div className="audit-body">
              <div className="audit-head">
                <b>Order & Dispatch Facts</b>
                <span className="audit-source">Logistics Telemetry</span>
                <time>Live sync</time>
              </div>
              <div className="facts-grid">
                <div><small>ORDER NUMBER</small><b>{complaint.order}</b></div>
                <div><small>TRANSIT CORRIDOR</small><b>{complaint.location}</b></div>
                <div><small>SLA TARGET</small><b>{SLA_HOURS_BY_PRIORITY[complaint.priority]}h ({sla.label})</b></div>
                <div><small>CASE OWNER</small><b>{complaint.agent}</b></div>
              </div>
            </div>
          </div>

          {hazard && (
            <div className="audit-item">
              <div className="audit-marker marker-hazard"><AlertTriangle size={15} /></div>
              <div className="audit-body">
                <div className="audit-head">
                  <b>Cited Regional Transit Event · {hazard.title}</b>
                  <span className="audit-source">{hazard.id}</span>
                  <time>Active disruption</time>
                </div>
                <p className="audit-hazard-desc">{hazard.description}</p>
                <div className="hazard-impact-badge"><CloudRain size={12} /> {hazard.impact}</div>
              </div>
            </div>
          )}

          <div className="audit-item">
            <div className="audit-marker marker-ai"><Sparkles size={15} /></div>
            <div className="audit-body">
              <div className="audit-head">
                <b>AI Investigation Summary & Draft Prepared</b>
                <span className="audit-source">QueryX AI Assistant</span>
                <time>Ready for human review</time>
              </div>
              <p className="audit-summary">
                {hazard
                  ? <>Generated evidence-backed customer update citing <b>{hazard.id} ({hazard.title})</b> along the {hazard.region}. Agent review required prior to customer dispatch.</>
                  : <>Generated standard priority dispatch update for <b>{complaint.location}</b> (no active regional hazard near this location). Agent review required prior to customer dispatch.</>}
              </p>
            </div>
          </div>

          <div className="audit-item">
            <div className={`audit-marker ${sentReply || complaint.status === 'Resolved' ? 'marker-agent' : 'marker-pending'}`}>
              {sentReply || complaint.status === 'Resolved' ? <CheckCircle2 size={15} /> : <Clock3 size={15} />}
            </div>
            <div className="audit-body">
              <div className="audit-head">
                <b>{sentReply || complaint.status === 'Resolved' ? `Agent Reply Approved · ${sentReply?.agent || complaint.agent}` : 'Agent Review & Dispatch'}</b>
                <span className={`audit-source ${sentReply || complaint.status === 'Resolved' ? 'agent-badge-sent' : 'pending-badge'}`}>
                  {sentReply || complaint.status === 'Resolved' ? 'Approved & Sent' : 'Pending Approval'}
                </span>
                <time>{sentReply?.time || 'Awaiting one-click send'}</time>
              </div>
              {sentReply ? (
                <>
                  <div className="agent-reply-subject"><b>Subject:</b> {sentReply.subject}</div>
                  <div className="agent-reply-box" style={{ whiteSpace: 'pre-line' }}>{sentReply.body}</div>
                </>
              ) : complaint.status === 'Resolved' ? (
                <div className="agent-reply-box">Response approved and dispatched {hazard ? `referencing ${hazard.id} (${hazard.title})` : `for ${complaint.location}`}. Case marked Resolved.</div>
              ) : (
                <>
                  <p className="audit-summary">Review and edit the AI draft above, then approve and send directly from this audit thread.</p>
                  <button type="button" className="primary-action btn-open-assistant" onClick={() => { setAssistantStep('review'); setShowModal(true) }}>
                    Review, Edit & Send Draft <Sparkles size={14} />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </section>

      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title-row">
                <Sparkles size={16} color="#92582b" />
                <h3>AI Response Assistant</h3>
                <span className="modal-badge">QueryX AI</span>
              </div>
              <button className="modal-close" onClick={() => setShowModal(false)} aria-label="Close modal"><X size={18} /></button>
            </div>
            <div className="modal-body">
              <div className="assistant-stepper" role="tablist" aria-label="AI Draft Workflow Steps">
                <button
                  type="button"
                  className={`step-pill${assistantStep === 'review' ? ' active' : ' done'}`}
                  onClick={() => setAssistantStep('review')}
                >
                  <FileSearch size={12} /> 1. Review
                </button>
                <ChevronRight size={13} color="#a8998e" />
                <button
                  type="button"
                  className={`step-pill${assistantStep === 'edit' ? ' active' : assistantStep === 'send' ? ' done' : ''}`}
                  onClick={() => setAssistantStep('edit')}
                >
                  <Edit3 size={12} /> 2. Edit
                </button>
                <ChevronRight size={13} color="#a8998e" />
                <button
                  type="button"
                  className={`step-pill${assistantStep === 'send' ? ' active' : ''}`}
                  onClick={() => setAssistantStep('send')}
                >
                  <Send size={12} /> 3. Send
                </button>
              </div>

              <div className="modal-evidence-box">
                {hazard ? (
                  <>
                    <b>Cited Transit Event ({hazard.id} · {hazard.title})</b>
                    <span>{hazard.description} ({hazard.impact}) — linked automatically to {complaint.order} ({complaint.location}).</span>
                  </>
                ) : (
                  <>
                    <b>Operational Check ({complaint.location} · No Nearby Hazard)</b>
                    <span>No active regional flood, road closure, or weather disruption detected near {complaint.location}. Priority dispatch update drafted for {complaint.order}.</span>
                  </>
                )}
              </div>

              <div className="modal-field">
                <label>Recipient Email</label>
                <input value={complaint.customerEmail || 'Customer email on file'} readOnly style={{ background: '#f8f5f2', color: '#6b5a50' }} />
              </div>

              <div className="modal-field">
                <label>Email Subject</label>
                <input
                  value={draftSubject}
                  onChange={(e) => {
                    setDraftSubject(e.target.value)
                    if (assistantStep === 'review') setAssistantStep('edit')
                  }}
                />
              </div>
              <div className="modal-field">
                <label>Response Body (Review & Edit before sending)</label>
                <textarea
                  value={draftBody}
                  onChange={(e) => {
                    setDraftBody(e.target.value)
                    if (assistantStep === 'review') setAssistantStep('edit')
                  }}
                  rows={9}
                />
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn-copy" onClick={handleCopy}>
                {copied ? <><Check size={14} color="#15803d" /> Copied!</> : <><Copy size={14} /> Copy Draft</>}
              </button>
              <button className="btn-send" onClick={handleSend} disabled={isSent}>
                {isSent ? <><Check size={14} /> Approved & Dispatched</> : <><Send size={14} /> Approve & Send Response</>}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function IntegrationsPanel({ onSynced, onNotify }: { onSynced: () => void; onNotify: (msg: string) => void }) {
  const [overview, setOverview] = useState<any>(null)
  const [copiedKey, setCopiedKey] = useState(false)
  const [pushing, setPushing] = useState(false)
  const [pushResult, setPushResult] = useState<{ ok: boolean; text: string } | null>(null)
  const [togglingId, setTogglingId] = useState<string | null>(null)
  const [activePartnerFeed, setActivePartnerFeed] = useState<{ partnerId: string; partnerName: string; orders: any[] } | null>(null)
  const [loadingOrdersId, setLoadingOrdersId] = useState<string | null>(null)
  const [importingOrderNum, setImportingOrderNum] = useState<string | null>(null)

  const [partnerName, setPartnerName] = useState('Shiprocket Logistics')
  const [orderNumber, setOrderNumber] = useState(() => `SHP-${Math.floor(10000 + Math.random() * 89999)}`)
  const [customerName, setCustomerName] = useState('Kavya Menon')
  const [customerEmail, setCustomerEmail] = useState('kavya.menon@example.in')
  const [deliveryCity, setDeliveryCity] = useState('Coimbatore')
  const [emailSubject, setEmailSubject] = useState('Package delayed in transit via NH 544')
  const [emailBody, setEmailBody] = useState('My Shiprocket order has not arrived at the Coimbatore hub yet. Please check the delay.')

  const loadOverview = useCallback(() => {
    api.integrations.getOverview()
      .then((data) => setOverview(data))
      .catch(() => {})
  }, [])

  useEffect(() => {
    loadOverview()
  }, [loadOverview])

  const apiKey = overview?.apiKey || 'qx_live_partner_9f8a7b6c5d4e'
  const apiBase = import.meta.env.VITE_API_URL || 'https://queryx-backend-y1xq.onrender.com/api'
  const orderWebhookUrl = `${apiBase}/integrations/webhooks/orders`
  const complaintWebhookUrl = `${apiBase}/integrations/webhooks/complaints`
  const partners: any[] = overview?.partners || [
    { id: 'shiprocket', name: 'Shiprocket Logistics', type: 'Webhook + REST Sync', status: 'Connected', connected: true, authMode: 'X-API-Key', ingestedCount: 0 },
    { id: 'delhivery', name: 'Delhivery Express', type: 'Webhook + Orders Feed', status: 'Connected', connected: true, authMode: 'X-API-Key', ingestedCount: 0 },
    { id: 'custom-app', name: 'Custom Delivery App', type: 'Universal JSON Connector', status: 'Connected', connected: true, authMode: 'X-API-Key', ingestedCount: 0 },
  ]
  const logs: any[] = overview?.recentLogs || []

  async function handleToggleConnection(p: any) {
    const nextState = !(p.connected ?? true)
    setTogglingId(p.id)
    try {
      await api.integrations.setPartnerConnection(p.id, nextState)
      onNotify(`${p.name} ${nextState ? 'connected' : 'disconnected'}`)
      if (!nextState && activePartnerFeed?.partnerId === p.id) {
        setActivePartnerFeed(null)
      }
      loadOverview()
    } catch (err: any) {
      onNotify(err?.message || 'Failed to update partner permission')
    } finally {
      setTogglingId(null)
    }
  }

  async function handleFetchPartnerOrders(p: any) {
    setLoadingOrdersId(p.id)
    try {
      const res = await api.integrations.fetchPartnerOrders(p.id)
      setActivePartnerFeed({
        partnerId: p.id,
        partnerName: res.partnerName || p.name,
        orders: Array.isArray(res.orders) ? res.orders : [],
      })
    } catch (err: any) {
      onNotify(err?.message || 'Permission denied: connect partner first')
    } finally {
      setLoadingOrdersId(null)
    }
  }

  async function handleImportOrder(partnerId: string, orderNum: string) {
    setImportingOrderNum(orderNum)
    try {
      const res = await api.integrations.importPartnerOrder(partnerId, orderNum)
      onNotify(`Imported ${orderNum} (${res?.order?.customerEmail || ''}) — Added to Complaints queue`)
      loadOverview()
      onSynced()
    } catch (err: any) {
      onNotify(err?.message || 'Import failed')
    } finally {
      setImportingOrderNum(null)
    }
  }

  function handleLoadIntoSimulator(partnerDisplayName: string, ord: any) {
    setPartnerName(partnerDisplayName)
    setOrderNumber(ord.orderNumber)
    setCustomerName(ord.customerName)
    setCustomerEmail(ord.customerEmail)
    setDeliveryCity(ord.deliveryCity || 'Chennai')
    setEmailSubject(`Delivery issue reported on ${ord.orderNumber}`)
    setEmailBody(`Customer ${ord.customerName} reported a delay for ${partnerDisplayName} order ${ord.orderNumber} (${ord.deliveryAddress}, ${ord.deliveryCity}).`)
    onNotify(`Loaded ${ord.orderNumber} into Simulator`)
  }

  const samplePayload = JSON.stringify({
    partnerName,
    orderNumber,
    customerName,
    customerEmail,
    deliveryCity,
    deliveryState: 'Tamil Nadu',
    orderStatus: 'SHIPPED',
    emailSubject,
    emailBody,
  }, null, 2)

  function copyApiKey() {
    navigator.clipboard.writeText(apiKey)
    setCopiedKey(true)
    setTimeout(() => setCopiedKey(false), 2000)
  }

  async function handleTestPush(e: FormEvent) {
    e.preventDefault()
    setPushing(true)
    setPushResult(null)
    try {
      const res = await api.integrations.pushComplaintWebhook(apiKey, {
        partnerName,
        orderNumber,
        customerName,
        customerEmail,
        deliveryCity,
        deliveryState: 'Tamil Nadu',
        orderStatus: 'SHIPPED',
        emailSubject,
        emailBody,
        complaintType: 'DELAYED_DELIVERY',
        urgency: 'HIGH',
      })
      const createdId = res?.complaint?.complaintId ? `CMP-${res.complaint.complaintId.slice(-5).toUpperCase()}` : orderNumber
      setPushResult({
        ok: true,
        text: `200 INGESTED from ${partnerName} — Auto-created Customer (${customerEmail}), Order (${orderNumber}), and Complaint (${createdId}).`,
      })
      onNotify(`Webhook ingested ${orderNumber} from ${partnerName}`)
      setOrderNumber(`SHP-${Math.floor(10000 + Math.random() * 89999)}`)
      loadOverview()
      onSynced()
    } catch (err: any) {
      setPushResult({ ok: false, text: err?.message || 'Webhook push failed' })
    } finally {
      setPushing(false)
    }
  }

  return (
    <div className="integrations-stack">
      <section className="panel">
        <div className="panel-heading">
          <div>
            <span className="section-kicker">CONNECTED DELIVERY APPS</span>
            <h2>Partner connectors & inbound webhooks</h2>
            <p>Any external delivery or e-commerce app can push orders, customer emails, and complaints into QueryX via secured webhooks.</p>
          </div>
          <span className="thread-tag"><Plug size={12} /> X-API-Key Secured</span>
        </div>
        <div className="partners-grid" style={{ padding: '0 20px 20px' }}>
          {partners.map((p) => {
            const isConnected = p.connected ?? true
            return (
              <div className="partner-card" key={p.id}>
                <div className="partner-card-head">
                  <b>{p.name}</b>
                  <span className={`partner-status-pill${!isConnected ? ' disconnected' : ''}`}>
                    {isConnected ? 'Connected' : 'Disconnected'}
                  </span>
                </div>
                <div className="partner-meta"><span>{p.type}</span><span>{p.authMode}</span></div>
                <div className="partner-meta">
                  <span>Events ingested: <b>{p.ingestedCount ?? 0}</b></span>
                  <span>{p.lastSyncAt ? new Date(p.lastSyncAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Ready'}</span>
                </div>
                <div className="partner-actions-row">
                  <button
                    type="button"
                    className={`btn-partner-toggle${!isConnected ? ' is-disconnected' : ''}`}
                    disabled={togglingId === p.id}
                    onClick={() => handleToggleConnection(p)}
                  >
                    {togglingId === p.id ? 'Updating...' : isConnected ? 'Disconnect' : 'Connect'}
                  </button>
                  <button
                    type="button"
                    className="btn-partner-orders"
                    disabled={!isConnected || loadingOrdersId === p.id}
                    onClick={() => handleFetchPartnerOrders(p)}
                  >
                    {loadingOrdersId === p.id ? 'Fetching...' : 'Get Orders'}
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      </section>

      {activePartnerFeed && (
        <section className="panel">
          <div className="panel-heading">
            <div>
              <span className="section-kicker">EXTERNAL DELIVERY APP ORDERS</span>
              <h2>{activePartnerFeed.partnerName} · Live Order Feed <span className="heading-count">{activePartnerFeed.orders.length}</span></h2>
              <p>Orders fetched directly from the connected delivery app. Import them into QueryX or push a complaint for testing.</p>
            </div>
            <button type="button" className="btn-copy" onClick={() => setActivePartnerFeed(null)}>Close Feed</button>
          </div>
          <div className="table-scroll">
            <table className="complaints-table">
              <thead>
                <tr><th>ORDER NUMBER</th><th>CUSTOMER</th><th>EMAIL</th><th>ADDRESS</th><th>CITY</th><th>STATUS</th><th>ACTIONS</th></tr>
              </thead>
              <tbody>
                {activePartnerFeed.orders.map((ord) => (
                  <tr key={ord.orderNumber}>
                    <td className="order-id"><b>{ord.orderNumber}</b></td>
                    <td>{ord.customerName}</td>
                    <td>{ord.customerEmail}</td>
                    <td>{ord.deliveryAddress}</td>
                    <td>{ord.deliveryCity}</td>
                    <td><span className="sla-badge sla-normal">{ord.orderStatus}</span></td>
                    <td style={{ display: 'flex', gap: '6px' }}>
                      <button
                        type="button"
                        className="btn-assign-me"
                        disabled={importingOrderNum === ord.orderNumber}
                        onClick={() => handleImportOrder(activePartnerFeed.partnerId, ord.orderNumber)}
                      >
                        {importingOrderNum === ord.orderNumber ? 'Importing...' : 'Import Order'}
                      </button>
                      <button
                        type="button"
                        className="btn-copy"
                        onClick={() => handleLoadIntoSimulator(activePartnerFeed.partnerName, ord)}
                      >
                        Use in Simulator
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <div className="integrations-split">
        <section className="panel" style={{ padding: '20px' }}>
          <span className="section-kicker">INTEGRATION ENDPOINTS</span>
          <h2 style={{ margin: '4px 0 6px' }}>Webhook URLs & API Key</h2>
          <p style={{ fontSize: '12.5px', color: '#6b5a50', margin: 0 }}>Configure your delivery app to POST JSON payloads to either endpoint with the <code>X-API-Key</code> header.</p>
          <div className="webhook-endpoint-list">
            <div className="webhook-endpoint-row">
              <small>POST · SYNC ORDER & CUSTOMER</small>
              <code>{orderWebhookUrl}</code>
            </div>
            <div className="webhook-endpoint-row">
              <small>POST · AUTO-CREATE ORDER + COMPLAINT</small>
              <code>{complaintWebhookUrl}</code>
            </div>
            <div className="webhook-endpoint-row">
              <small>HEADER · X-API-KEY</small>
              <div className="webhook-key-row">
                <code>{apiKey}</code>
                <button type="button" className="btn-copy" onClick={copyApiKey}>
                  {copiedKey ? <><Check size={13} color="#15803d" /> Copied</> : <><Copy size={13} /> Copy Key</>}
                </button>
              </div>
            </div>
          </div>
          <pre className="webhook-code">{samplePayload}</pre>
        </section>

        <section className="panel" style={{ padding: '20px' }}>
          <span className="section-kicker">LIVE DEMO SIMULATOR</span>
          <h2 style={{ margin: '4px 0 6px' }}>Test External App Push</h2>
          <p style={{ fontSize: '12.5px', color: '#6b5a50', margin: 0 }}>Simulate an external delivery app pushing a real customer, order ID, and complaint into QueryX right now.</p>
          <form onSubmit={handleTestPush}>
            <div className="simulator-grid">
              <div className="simulator-field">
                <label>Source Delivery App</label>
                <select value={partnerName} onChange={(e) => setPartnerName(e.target.value)}>
                  <option>Shiprocket Logistics</option>
                  <option>Delhivery Express</option>
                  <option>Custom Delivery App</option>
                </select>
              </div>
              <div className="simulator-field">
                <label>Order Number</label>
                <input value={orderNumber} onChange={(e) => setOrderNumber(e.target.value)} required />
              </div>
              <div className="simulator-field">
                <label>Customer Name</label>
                <input value={customerName} onChange={(e) => setCustomerName(e.target.value)} required />
              </div>
              <div className="simulator-field">
                <label>Customer Email</label>
                <input type="email" value={customerEmail} onChange={(e) => setCustomerEmail(e.target.value)} required />
              </div>
              <div className="simulator-field">
                <label>Delivery City</label>
                <select value={deliveryCity} onChange={(e) => setDeliveryCity(e.target.value)}>
                  <option>Chennai</option>
                  <option>Coimbatore</option>
                  <option>Salem</option>
                  <option>Madurai</option>
                  <option>Tiruchirappalli</option>
                </select>
              </div>
              <div className="simulator-field">
                <label>Complaint Subject</label>
                <input value={emailSubject} onChange={(e) => setEmailSubject(e.target.value)} required />
              </div>
              <div className="simulator-field full">
                <label>Complaint Message</label>
                <textarea rows={3} value={emailBody} onChange={(e) => setEmailBody(e.target.value)} required />
              </div>
            </div>
            <div className="simulator-actions">
              <button type="submit" className="primary-action" disabled={pushing}>
                <Send size={14} /> {pushing ? 'Pushing via Webhook...' : 'Push Order & Complaint via Webhook'}
              </button>
            </div>
          </form>
          {pushResult && (
            <div className={`simulator-result${pushResult.ok ? '' : ' error'}`}>
              <b>{pushResult.ok ? 'Webhook Accepted:' : 'Error:'}</b> {pushResult.text}
            </div>
          )}
        </section>
      </div>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <span className="section-kicker">INGESTION AUDIT LOG</span>
            <h2>Recent webhook deliveries <span className="heading-count">{logs.length}</span></h2>
            <p>Real-time log of orders and complaints pushed from external delivery apps.</p>
          </div>
        </div>
        <div className="table-scroll">
          <table className="complaints-table">
            <thead>
              <tr><th>EVENT ID</th><th>PARTNER APP</th><th>EVENT TYPE</th><th>ORDER ID</th><th>CUSTOMER EMAIL</th><th>CITY</th><th>STATUS</th><th>RECEIVED</th></tr>
            </thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.eventId}>
                  <td className="complaint-id">{l.eventId}</td>
                  <td><b>{l.partnerName}</b></td>
                  <td>{l.eventType}</td>
                  <td className="order-id">{l.orderNumber}</td>
                  <td>{l.customerEmail}</td>
                  <td>{l.deliveryCity}</td>
                  <td><span className="sla-badge sla-normal">{l.status}</span></td>
                  <td className="received-cell">{l.receivedAt ? new Date(l.receivedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : 'Just now'}</td>
                </tr>
              ))}
              {logs.length === 0 && (
                <tr><td colSpan={8} className="empty-state"><Plug size={18} /><b>No webhook pushes yet</b><span>Use "Test External App Push" above or send a POST request to ingest an order/complaint.</span></td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}

export default function DashboardPage() {
  const user = getUserProfile()
  const [complaintList, setComplaintList] = useState<Complaint[]>([])
  const [path, setPath] = useState(window.location.pathname)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [selectedComplaint, setSelectedComplaint] = useState<Complaint | null>(null)
  const [toastMsg, setToastMsg] = useState<string | null>(null)

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg)
    setTimeout(() => setToastMsg((prev) => (prev === msg ? null : prev)), 3500)
  }, [])

  const fetchLiveComplaints = useCallback(async () => {
    let token = localStorage.getItem('queryx_team_token') || localStorage.getItem('queryx_token')
    if (!token) {
      try {
        const auth = await api.auth.teamLogin({
          email: 'priya.support@queryx.in',
          password: 'Support@1234',
        })
        if (auth?.token) {
          setAuthToken(auth.token, 'TEAM')
          setStoredUser(auth)
        }
      } catch (e) {
        console.warn('Auto auth error:', e)
      }
    }

    api.complaints.getAll()
      .then((data: any[]) => {
        if (Array.isArray(data)) {
          const mapped = data.map(mapDtoToComplaint)
          mapped.sort((a, b) => new Date(b.rawReceivedAt || 0).getTime() - new Date(a.rawReceivedAt || 0).getTime())
          setComplaintList(mapped)
        }
      })
      .catch(async (err) => {
        console.warn('Complaints load failed:', err?.message)
        try {
          const auth = await api.auth.teamLogin({
            email: 'priya.support@queryx.in',
            password: 'Support@1234',
          })
          if (auth?.token) {
            setAuthToken(auth.token, 'TEAM')
            setStoredUser(auth)
            const retryData = await api.complaints.getAll()
            if (Array.isArray(retryData)) {
              const mapped = retryData.map(mapDtoToComplaint)
              mapped.sort((a, b) => new Date(b.rawReceivedAt || 0).getTime() - new Date(a.rawReceivedAt || 0).getTime())
              setComplaintList(mapped)
            }
          }
        } catch {}
      })
  }, [])

  useEffect(() => {
    fetchLiveComplaints()
    const timer = setInterval(fetchLiveComplaints, 3000)
    return () => clearInterval(timer)
  }, [fetchLiveComplaints])

  useEffect(() => {
    const listener = () => {
      setPath(window.location.pathname)
      setSelectedComplaint(complaintList.find((c) => `/complaints/${c.id.toLowerCase()}` === window.location.pathname) ?? null)
    }
    window.addEventListener('popstate', listener)
    return () => window.removeEventListener('popstate', listener)
  }, [complaintList])

  const handleAssignMe = useCallback((c: Complaint) => {
    const currentUser = getUserProfile()
    const nextStatus = c.status === 'New' ? 'Investigating' : c.status
    setComplaintList((prev) =>
      prev.map((item) => (item.id === c.id ? { ...item, agent: currentUser.name, status: nextStatus } : item))
    )
    setSelectedComplaint((prev) =>
      prev && prev.id === c.id ? { ...prev, agent: currentUser.name, status: nextStatus } : prev
    )
    showToast(`${c.id} assigned to ${currentUser.name}`)
    if (c.rawId && currentUser.id) {
      api.complaints.assign(c.rawId, currentUser.id).catch((err) => {
        console.warn('Backend assign sync note:', err?.message)
      })
    }
  }, [showToast])

  const handleResolve = useCallback((c: Complaint, replySubject: string, replyBody: string) => {
    const currentUser = getUserProfile()
    setComplaintList((prev) =>
      prev.map((item) => (item.id === c.id ? { ...item, status: 'Resolved' } : item))
    )
    setSelectedComplaint((prev) =>
      prev && prev.id === c.id ? { ...prev, status: 'Resolved' } : prev
    )
    if (c.rawId) {
      api.complaints.sendReply(c.rawId, { subject: replySubject, body: replyBody, agentName: currentUser.name })
        .then((res) => {
          if (res?.emailSent) {
            showToast(`Email sent to ${res.recipientEmail} · ${c.id} marked Resolved`)
          } else {
            showToast(`${c.id} marked Resolved (${res?.mailMessage || 'Email skipped: configure Gmail SMTP'})`)
          }
        })
        .catch((err) => {
          console.warn('Backend send-reply sync note:', err?.message)
          showToast(`${c.id} marked Resolved`)
        })
    } else {
      showToast(`Response approved & sent to ${c.customer} (${c.id} marked Resolved)`)
    }
  }, [showToast])

  const active = (navItems.find(({ label }) => path === pathFor(label))?.label ?? 'Dashboard') as View
  const activeComplaints = complaintList.filter((c) => c.status !== 'Resolved')
  const showResolvedOnly = new URLSearchParams(window.location.search).get('status') === 'Resolved'
  const investigationsList = activeComplaints.filter((c) => c.status === 'Investigating' || c.status === 'AI Review')
  const escalatedList = activeComplaints.filter((c) => c.status === 'Escalated')
  const sidebarCounts: Partial<Record<View, number>> = {
    Complaints: activeComplaints.length,
    Investigations: investigationsList.length,
    'Escalated Cases': escalatedList.length,
    'Regional Events': REGIONAL_INCIDENTS.length,
  }
  const visibleRows = active === 'Investigations' ? investigationsList
    : active === 'Escalated Cases' ? escalatedList
      : active === 'Regional Events' ? activeComplaints.filter((c) => ['Chennai, TN', 'Salem, TN', 'Erode, TN'].includes(c.location))
        : showResolvedOnly ? complaintList.filter((c) => c.status === 'Resolved') : activeComplaints
  function go(view: View, statusFilter?: string) { setSelectedComplaint(null); const target = `${pathFor(view)}${statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : ''}`; setPath(pathFor(view)); window.history.pushState({}, '', target) }
  function openComplaint(c: Complaint) { setSelectedComplaint(c); window.history.pushState({}, '', `/complaints/${c.id.toLowerCase()}`); setPath(`/complaints/${c.id.toLowerCase()}`); window.scrollTo({ top: 0, behavior: 'smooth' }) }
  const isDetail = Boolean(selectedComplaint)
  const title = active === 'Dashboard' ? '' : active
  return <div className="ops-app"><Sidebar active={active} counts={sidebarCounts} onNavigate={go} mobileOpen={mobileOpen} closeMobile={() => setMobileOpen(false)} /><div className="ops-main"><Navbar onMenu={() => setMobileOpen(true)} onNavigate={go} /><main className="dashboard-content">
    {toastMsg && (
      <div style={{
        position: 'fixed',
        bottom: '22px',
        right: '24px',
        zIndex: 9999,
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        background: '#1e293b',
        color: '#ffffff',
        padding: '10px 16px',
        borderRadius: '8px',
        fontSize: '12px',
        fontWeight: 600,
        boxShadow: '0 10px 25px rgba(0,0,0,0.2)',
      }}>
        <CheckCircle2 size={15} color="#34d399" />
        <span>{toastMsg}</span>
      </div>
    )}
    {path === '/profile' || path === '/settings' ? <section className="panel utility-page"><span className="section-kicker">ACCOUNT</span><h1>{path === '/profile' ? 'My profile' : 'Settings'}</h1><p>{path === '/profile' ? 'Your support operations account.' : 'Manage your dashboard preferences.'}</p><div className="utility-profile"><span className="agent-avatar">{user.initials}</span><div><b>{user.name}</b><small>{user.role} · South Region</small></div></div>{path === '/settings' && <label className="settings-toggle"><input type="checkbox" defaultChecked /> Receive regional disruption notifications</label>}</section> : isDetail && selectedComplaint ? <ComplaintDetail complaint={selectedComplaint} onBack={() => go('Complaints')} onAssignMe={handleAssignMe} onResolve={handleResolve} /> : active === 'Dashboard' ? <>
      <div className="welcome-row"><div><span className="section-kicker">THURSDAY, 5 NOVEMBER 2026 <i className="kicker-dot" /> SOUTH REGION OPERATIONS</span><h1>Welcome back, <span>{user.firstName}</span></h1><p>Here's an overview of your logistics investigations and customer complaints.</p></div><button className="date-range"><Clock3 size={15} /> Today <ChevronDown size={14} /></button></div>
      <section className="kpi-grid" aria-label="Operations summary">
        <KpiCard title="Total complaints received" value={String(complaintList.length)} detail="Live cases from Supabase DB" trend="12.8%" icon={<MessageSquareText size={18} />} tone="brown" onClick={() => go('Complaints')} />
        <KpiCard title="Open investigations" value={String(complaintList.filter(c => c.status === 'Investigating').length)} detail="Under active AI analysis" trend="4.2%" icon={<FileSearch size={18} />} tone="gold" onClick={() => go('Investigations')} />
        <KpiCard title="AI-resolved cases" value={String(complaintList.filter(c => c.status === 'Resolved').length)} detail="Automated outcome reached" trend="8.1%" icon={<SparklesIcon />} tone="teal" onClick={() => go('Complaints', 'Resolved')} />
        <KpiCard title="Pending human reviews" value={String(complaintList.filter(c => c.status === 'New' || c.status === 'Escalated').length)} detail="Needs review" icon={<Users size={18} />} tone="slate" onClick={() => go('Escalated Cases')} />
        <KpiCard title="Critical disruptions" value="03" detail="11 delivery zones affected" icon={<AlertTriangle size={18} />} tone="red" onClick={() => go('Regional Events')} />
        <KpiCard title="Resolved complaints" value={String(complaintList.filter(c => c.status === 'Resolved').length)} detail="Closed with outcome" trend="6.4%" icon={<PackageCheck size={18} />} tone="mint" onClick={() => go('Complaints', 'Resolved')} />
      </section>
      <div className="dashboard-grid"><ComplaintsTable rows={activeComplaints} onOpen={openComplaint} onAssignMe={handleAssignMe} onViewAll={() => go('Complaints')} compact /><DeliveryMap complaints={activeComplaints} /></div>
      <div className="lower-grid"><ActivityFeed /><QuickActions onNavigate={go} /></div>
      <div className="dashboard-footnote"><ShieldCheck size={14} /> Customer and shipment data is visible to authorized support personnel only.<span>Last synced 2 minutes ago</span></div>
    </> : <>
      <div className="welcome-row listing-welcome"><div><span className="section-kicker">SOUTH REGION OPERATIONS</span><h1>{title}</h1><p>{active === 'Shipment Tracking' ? 'Search shipment progress and related customer cases.' : active === 'Regional Events' ? 'Monitor weather, road and local incidents affecting delivery operations.' : active === 'Integrations' ? 'Connect external delivery apps to automatically sync orders, customer emails, and complaints.' : `Review and manage ${title.toLowerCase()} across your region.`}</p></div></div>
      {active === 'Shipment Tracking' && <div className="shipment-search panel"><Search size={20} /><div><b>Find a shipment</b><small>Enter an order ID in the search bar above to see its latest events.</small></div><ArrowDownRight size={18} /></div>}
      {active === 'Regional Events' && <DeliveryMap complaints={activeComplaints} />}
      {active === 'Regional Events' && <section className="panel regional-event-list"><div className="panel-heading"><div><span className="section-kicker">ACTIVE INCIDENTS</span><h2>Events affecting delivery</h2></div></div>{REGIONAL_INCIDENTS.map((item) => <div className="regional-event-row" key={item}><AlertTriangle size={17} /><span>{item}</span><span className="event-active">Monitoring</span></div>)}</section>}
      {active === 'Integrations' && <IntegrationsPanel onSynced={fetchLiveComplaints} onNotify={showToast} />}
      {active !== 'Regional Events' && active !== 'Integrations' && <ComplaintsTable rows={visibleRows} onOpen={openComplaint} onAssignMe={handleAssignMe} />}
      {active === 'Shipment Tracking' && <section className="panel tracking-hint"><Truck size={20} /><b>Shipment tracking demo</b><p>Use the order search above to find a shipment. Sample order IDs include TN-78420319 and TN-78419852.</p></section>}
    </>}
  </main></div></div>
}

function SparklesIcon() { return <Activity size={18} /> }
