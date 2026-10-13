import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Bell,
  ChevronDown,
  CircleHelp,
  Database,
  FileUp,
  LayoutDashboard,
  Search,
  Settings,
  ShieldCheck,
  Users,
  Wifi,
  Zap,
} from 'lucide-react';
import {
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import './App.css';

type Risk = 'High' | 'Medium' | 'Low';

type Customer = {
  id: string;
  name: string;
  airtime: string;
  data: string;
  probability: number;
  risk: Risk;
};

const riskData = [
  { name: 'High risk', value: 12, color: '#ef6461' },
  { name: 'Medium risk', value: 4, color: '#f4b740' },
  { name: 'Low risk', value: 14, color: '#2fb59a' },
];

const trendData = [
  { date: 'Oct 06', high: 10, medium: 6, low: 14 },
  { date: 'Oct 07', high: 11, medium: 5, low: 14 },
  { date: 'Oct 08', high: 10, medium: 7, low: 13 },
  { date: 'Oct 09', high: 12, medium: 5, low: 13 },
  { date: 'Oct 10', high: 11, medium: 6, low: 13 },
  { date: 'Oct 11', high: 12, medium: 5, low: 13 },
  { date: 'Oct 12', high: 12, medium: 4, low: 14 },
];

const initialCustomers: Customer[] = [
  { id: 'CUS-1001', name: 'Customer 1001', airtime: 'KES 50', data: '120 MB', probability: 0.94, risk: 'High' },
  { id: 'CUS-1002', name: 'Customer 1002', airtime: 'KES 100', data: '280 MB', probability: 0.89, risk: 'High' },
  { id: 'CUS-1003', name: 'Customer 1003', airtime: 'KES 1,200', data: '6.4 GB', probability: 0.61, risk: 'Medium' },
  { id: 'CUS-1004', name: 'Customer 1004', airtime: 'KES 2,500', data: '12.1 GB', probability: 0.12, risk: 'Low' },
  { id: 'CUS-1005', name: 'Customer 1005', airtime: 'KES 0', data: '15 MB', probability: 0.97, risk: 'High' },
];

const navigation = [
  { label: 'Overview', icon: LayoutDashboard },
  { label: 'Customers', icon: Users },
  { label: 'Risk analytics', icon: Activity },
  { label: 'Data imports', icon: FileUp },
];

function formatPercent(value: number) {
  return `${(value * 100).toFixed(1)}%`;
}

function App() {
  const [activePage, setActivePage] = useState('Overview');
  const [search, setSearch] = useState('');
  const [riskFilter, setRiskFilter] = useState('All risks');

  const customers = useMemo(() => {
    return initialCustomers.filter((customer) => {
      const matchesSearch =
        customer.name.toLowerCase().includes(search.toLowerCase()) ||
        customer.id.toLowerCase().includes(search.toLowerCase());
      const matchesRisk = riskFilter === 'All risks' || customer.risk === riskFilter;
      return matchesSearch && matchesRisk;
    });
  }, [search, riskFilter]);

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark"><Wifi size={23} strokeWidth={2.5} /></div>
          <div>
            <div className="brand-name">Churn<span>IQ</span></div>
            <div className="brand-caption">TELECOM INTELLIGENCE</div>
          </div>
        </div>

        <div className="workspace-label">WORKSPACE</div>
        <nav className="side-nav" aria-label="Main navigation">
          {navigation.map(({ label, icon: Icon }) => (
            <button
              className={`nav-item ${activePage === label ? 'active' : ''}`}
              key={label}
              onClick={() => setActivePage(label)}
            >
              <Icon size={18} />
              <span>{label}</span>
              {label === 'Customers' && <span className="nav-count">30</span>}
            </button>
          ))}
        </nav>

        <div className="workspace-label tools-label">MANAGEMENT</div>
        <nav className="side-nav" aria-label="Management navigation">
          <button className="nav-item" onClick={() => setActivePage('Model performance')}>
            <Zap size={18} /><span>Model performance</span>
          </button>
          <button className="nav-item" onClick={() => setActivePage('Settings')}>
            <Settings size={18} /><span>Settings</span>
          </button>
        </nav>

        <div className="sidebar-spacer" />
        <div className="plan-card">
          <div className="plan-icon"><ShieldCheck size={18} /></div>
          <div className="plan-title">Prediction engine</div>
          <div className="plan-status"><span className="status-dot" /> Interface preview</div>
          <div className="plan-note">Live API connection is the next step.</div>
        </div>
        <div className="sidebar-user">
          <div className="avatar">JN</div>
          <div className="user-copy">
            <strong>Platform Admin</strong>
            <span>Churn analytics</span>
          </div>
          <ChevronDown size={16} className="user-chevron" />
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumb"><span>Workspace</span><span className="crumb-slash">/</span><strong>{activePage}</strong></div>
          <div className="topbar-actions">
            <div className="system-status"><span className="status-dot" /> Demo data</div>
            <button className="icon-button" aria-label="Help"><CircleHelp size={19} /></button>
            <button className="icon-button notification-button" aria-label="Notifications"><Bell size={19} /><span /></button>
            <div className="top-avatar">JN</div>
          </div>
        </header>

        <div className="dashboard-content">
          <section className="page-heading">
            <div>
              <div className="eyebrow"><span className="eyebrow-line" /> CUSTOMER INTELLIGENCE</div>
              <h1>{activePage === 'Overview' ? 'Churn overview' : activePage}</h1>
              <p className="page-subtitle">
                Monitor customer behaviour, identify churn risk, and take action before customers leave.
              </p>
            </div>
            <div className="heading-actions">
              <button className="button-secondary" onClick={() => { setSearch(''); setRiskFilter('All risks'); }}>
                Reset filters
              </button>
              <button className="button-primary" onClick={() => setActivePage('Data imports')}>
                <FileUp size={16} /> Import customers
              </button>
            </div>
          </section>

          <section className="demo-banner">
            <div className="demo-banner-icon"><AlertTriangle size={18} /></div>
            <div>
              <strong>Preview mode</strong>
              <span>Figures and customer rows on this screen are sample data. Live figures will appear after we connect the FastAPI backend.</span>
            </div>
          </section>

          <section className="kpi-grid" aria-label="Key metrics">
            <article className="kpi-card">
              <div className="kpi-top"><span>Total customers</span><div className="kpi-icon blue"><Users size={18} /></div></div>
              <div className="kpi-value">30</div>
              <div className="kpi-footer"><span className="neutral-pill">Current dataset</span><span className="kpi-muted">Customers analysed</span></div>
            </article>
            <article className="kpi-card">
              <div className="kpi-top"><span>High-risk customers</span><div className="kpi-icon red"><AlertTriangle size={18} /></div></div>
              <div className="kpi-value">12 <small>customers</small></div>
              <div className="kpi-footer"><span className="trend-pill negative"><ArrowUpRight size={13} /> 40.0%</span><span className="kpi-muted">Of analysed customers</span></div>
            </article>
            <article className="kpi-card">
              <div className="kpi-top"><span>Average churn probability</span><div className="kpi-icon violet"><Activity size={18} /></div></div>
              <div className="kpi-value">43.39<span className="value-unit">%</span></div>
              <div className="kpi-footer"><span className="neutral-pill">Model output</span><span className="kpi-muted">Average predicted probability</span></div>
            </article>
            <article className="kpi-card">
              <div className="kpi-top"><span>Low-risk customers</span><div className="kpi-icon green"><ShieldCheck size={18} /></div></div>
              <div className="kpi-value">14 <small>customers</small></div>
              <div className="kpi-footer"><span className="trend-pill positive"><ArrowDownRight size={13} /> 46.67%</span><span className="kpi-muted">Of analysed customers</span></div>
            </article>
          </section>

          <section className="charts-grid">
            <article className="panel risk-panel">
              <div className="panel-heading">
                <div><h2>Customer risk distribution</h2><p>Breakdown by predicted churn risk</p></div>
                <button className="more-button" aria-label="Risk chart options">···</button>
              </div>
              <div className="risk-chart-layout">
                <div className="donut-wrap">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={riskData} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius="68%" outerRadius="91%" paddingAngle={4} stroke="none">
                        {riskData.map((entry) => <Cell key={entry.name} fill={entry.color} />)}
                      </Pie>
                      <Tooltip formatter={(value) => [`${value} customers`, 'Count']} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="donut-center"><strong>30</strong><span>Customers</span></div>
                </div>
                <div className="risk-legend">
                  {riskData.map((item) => (
                    <div className="legend-item" key={item.name}>
                      <span className="legend-dot" style={{ background: item.color }} />
                      <div className="legend-copy"><span>{item.name}</span><strong>{item.value} <small>({((item.value / 30) * 100).toFixed(1)}%)</small></strong></div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="chart-footnote"><span className="footnote-dot" /> Based on the latest saved predictions in the sample dataset</div>
            </article>

            <article className="panel trend-panel">
              <div className="panel-heading">
                <div><h2>Risk trend</h2><p>Illustrative seven-day risk distribution</p></div>
                <span className="period-pill">7 days <ChevronDown size={13} /></span>
              </div>
              <div className="trend-legend">
                <span><i className="legend-line high-line" /> High risk</span>
                <span><i className="legend-line medium-line" /> Medium risk</span>
                <span><i className="legend-line low-line" /> Low risk</span>
              </div>
              <div className="trend-chart">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={trendData} margin={{ top: 12, right: 8, left: -22, bottom: 0 }}>
                    <CartesianGrid stroke="#edf0f5" strokeDasharray="3 4" vertical={false} />
                    <XAxis dataKey="date" tick={{ fill: '#8992a4', fontSize: 11 }} axisLine={false} tickLine={false} dy={9} />
                    <YAxis tick={{ fill: '#8992a4', fontSize: 11 }} axisLine={false} tickLine={false} allowDecimals={false} />
                    <Tooltip />
                    <Line type="monotone" dataKey="high" name="High risk" stroke="#ef6461" strokeWidth={2.5} dot={false} activeDot={{ r: 4 }} />
                    <Line type="monotone" dataKey="medium" name="Medium risk" stroke="#f4b740" strokeWidth={2.5} dot={false} activeDot={{ r: 4 }} />
                    <Line type="monotone" dataKey="low" name="Low risk" stroke="#2fb59a" strokeWidth={2.5} dot={false} activeDot={{ r: 4 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </article>
          </section>

          <section className="panel customers-panel">
            <div className="panel-heading customers-heading">
              <div><h2>Customer risk register</h2><p>Review customer predictions and prioritise retention activity</p></div>
              <button className="text-action" onClick={() => setActivePage('Customers')}>View customers <ArrowRight size={15} /></button>
            </div>
            <div className="table-toolbar">
              <div className="search-box"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search customer or ID..." aria-label="Search customers" /></div>
              <select value={riskFilter} onChange={(event) => setRiskFilter(event.target.value)} aria-label="Filter by risk">
                <option>All risks</option><option>High</option><option>Medium</option><option>Low</option>
              </select>
            </div>
            <div className="table-scroll">
              <table>
                <thead><tr><th>Customer</th><th>Last airtime</th><th>Data usage</th><th>Churn probability</th><th>Risk category</th><th /></tr></thead>
                <tbody>
                  {customers.map((customer) => (
                    <tr key={customer.id}>
                      <td><div className="customer-cell"><div className={`customer-avatar avatar-${customer.risk.toLowerCase()}`}>{customer.id.slice(-2)}</div><div><strong>{customer.name}</strong><span>{customer.id}</span></div></div></td>
                      <td>{customer.airtime}</td>
                      <td>{customer.data}</td>
                      <td><div className="probability-cell"><div className="probability-track"><span className={`probability-fill fill-${customer.risk.toLowerCase()}`} style={{ width: `${customer.probability * 100}%` }} /></div><strong>{formatPercent(customer.probability)}</strong></div></td>
                      <td><span className={`risk-badge badge-${customer.risk.toLowerCase()}`}><span />{customer.risk} risk</span></td>
                      <td><button className="row-action" aria-label={`View ${customer.name}`} onClick={() => setActivePage('Customers')}><ArrowRight size={16} /></button></td>
                    </tr>
                  ))}
                  {customers.length === 0 && <tr><td colSpan={6} className="empty-state">No customers match your search and risk filter.</td></tr>}
                </tbody>
              </table>
            </div>
            <div className="table-footer"><span>Showing {customers.length} of {initialCustomers.length} sample customers</span><span className="table-footer-note"><Database size={14} /> Demo records only</span></div>
          </section>

          <footer className="page-footer"><span>ChurnIQ <span className="footer-dot">·</span> Telecom Churn Intelligence</span><span><span className="footer-dot">·</span> Frontend preview <span className="footer-dot">·</span> FastAPI integration pending</span></footer>
        </div>
      </main>
    </div>
  );
}

export default App;
