import type React from 'react';
import { useEffect, useMemo, useState } from 'react';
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
  FileSpreadsheet,
  Download,
  LayoutDashboard,
  Search,
  Settings,
  ShieldCheck,
  Users,
  Wifi,
  Zap,
  X,
  Phone,
  MessageSquare,
  Send,
  Wallet,
  CalendarClock,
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
import {
  getAnalytics,
  getRiskSummary,
  getRiskCustomers,
  getUsageAnalytics,
  getRiskHistory,
  getRiskMovement,
  askAssistant as askAssistantApi,
  uploadCustomerCsv,
  runBatchPrediction,
  getPredictionDownloadUrl,
  searchSubscribers,
  getSubscriber,
  saveSubscriberProfile,
  type SubscriberDetail,
  type SubscriberListItem,
  type SubscriberProfileUpdate,
  type CsvValidationResult,
  type BatchPredictionResult,
  type AnalyticsOverview,
  type RiskSummary,
  type RiskCustomer,
  type RiskHistory,
  type RiskMovement,
  type UsageByRisk,
} from './api/client';
import './App.css';

type Risk = 'High' | 'Medium' | 'Low';

type CustomerRow = {
  id: string;
  name: string;
  airtime: string;
  data: string;
  probability: number;
  risk: Risk;
};

const RISK_COLORS = {
  High: '#ef6461',
  Medium: '#f4b740',
  Low: '#2fb59a',
};

const navigation = [
  { label: 'Overview', icon: LayoutDashboard },
  { label: 'Customers', icon: Users },
  { label: 'AICHurn Analytics', icon: Activity },
  { label: 'Data imports', icon: FileUp },
];

function formatPercent(value: number) {
  return `${(value * 100).toFixed(1)}%`;
}

function formatNumber(value: number, maximumFractionDigits = 2) {
  return new Intl.NumberFormat('en-KE', {
    maximumFractionDigits,
  }).format(value);
}

function formatDate(value: string) {
  const date = new Date(`${value}T00:00:00`);
  return date.toLocaleDateString('en-KE', {
    month: 'short',
    day: '2-digit',
  });
}

function toRisk(category: RiskCustomer['risk_category']): Risk {
  if (category === 'HIGH_RISK') return 'High';
  if (category === 'MEDIUM_RISK') return 'Medium';
  return 'Low';
}

function App() {
  const [activePage, setActivePage] = useState('Overview');
  const [search, setSearch] = useState('');
  const [riskFilter, setRiskFilter] = useState('All risks');
  const [selectedCustomer, setSelectedCustomer] = useState<RiskCustomer | null>(null);

  const [overview, setOverview] = useState<AnalyticsOverview | null>(null);
  const [riskSummary, setRiskSummary] = useState<RiskSummary | null>(null);
  const [customerRecords, setCustomerRecords] = useState<RiskCustomer[]>([]);
  const [usage, setUsage] = useState<UsageByRisk | null>(null);
  const [history, setHistory] = useState<RiskHistory | null>(null);
  const [movement, setMovement] = useState<RiskMovement | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [validation, setValidation] = useState<CsvValidationResult | null>(null);
  const [batchResult, setBatchResult] = useState<BatchPredictionResult | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const [importError, setImportError] = useState('');
  const [importMessage, setImportMessage] = useState('');

  const [assistantQuestion, setAssistantQuestion] = useState('');
  const [assistantBusy, setAssistantBusy] = useState(false);
  const [assistantError, setAssistantError] = useState('');
  const [assistantMessages, setAssistantMessages] = useState<
    { role: 'user' | 'assistant'; text: string; basis?: string }[]
  >([
    {
      role: 'assistant',
      text: 'Hello! I can analyse your saved churn predictions and customer usage. Ask me about high-risk customers, inactivity, or risk distribution.',
      basis: 'Connected to the AICHurn analytics assistant.',
    },
  ]);


  // Dedicated Subscriber Registry state
  const [subscriberId, setSubscriberId] = useState('');
  const [subscriber, setSubscriber] = useState<SubscriberDetail | null>(null);
  const [subscriberSuggestions, setSubscriberSuggestions] = useState<SubscriberListItem[]>([]);
  const [subscriberBusy, setSubscriberBusy] = useState(false);
  const [subscriberError, setSubscriberError] = useState('');
  const [subscriberMessage, setSubscriberMessage] = useState('');
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileForm, setProfileForm] = useState<SubscriberProfileUpdate>({
    phone_number: null,
    date_of_birth: null,
    tenure_months: null,
    customer_type: null,
    tariff_plan: null,
    region: null,
    subscription_date: null,
  });

  useEffect(() => {
    let cancelled = false;

    async function loadDashboard() {
      setLoading(true);
      setError('');

      try {
        const [
          overviewData,
          riskData,
          customerData,
          usageData,
          historyData,
          movementData,
        ] = await Promise.all([
          getAnalytics(),
          getRiskSummary(),
          getRiskCustomers(100),
          getUsageAnalytics(),
          getRiskHistory(30),
          getRiskMovement(20),
        ]);

        if (cancelled) return;

        setOverview(overviewData);
        setRiskSummary(riskData);
        setCustomerRecords(customerData.customers);
        setUsage(usageData);
        setHistory(historyData);
        setMovement(movementData);
      } catch (err) {
        if (cancelled) return;

        console.error('Failed to load dashboard analytics:', err);
        setError(
          'Could not load live analytics. Check that the FastAPI backend is running at http://127.0.0.1:8000 and try again.',
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadDashboard();

    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  // Search existing imported customers as the ID is typed.
  useEffect(() => {
    const term = subscriberId.trim();

    if (activePage !== 'Customers' || !term) {
      setSubscriberSuggestions([]);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      void searchSubscribers(term, 8, 0)
        .then((result) => {
          if (!cancelled) setSubscriberSuggestions(result.items);
        })
        .catch(() => {
          if (!cancelled) setSubscriberSuggestions([]);
        });
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [subscriberId, activePage, refreshKey]);

  async function findSubscriber(id = subscriberId) {
    const requestedId = id.trim();

    if (!requestedId) {
      setSubscriberError('Enter a Customer ID to search.');
      setSubscriber(null);
      return;
    }

    setSubscriberBusy(true);
    setSubscriberError('');
    setSubscriberMessage('');
    setSubscriber(null);

    try {
      const result = await getSubscriber(requestedId);
      setSubscriber(result);
      setSubscriberId(result.customer_id);
      setSubscriberSuggestions([]);
    } catch (err) {
      const response = err as {
        response?: { status?: number; data?: { detail?: string } };
      };
      setSubscriberError(
        response.response?.data?.detail ||
          (response.response?.status === 404
            ? 'This Customer ID was not found in imported customer data.'
            : 'Could not verify this Customer ID. Check the backend connection and try again.'),
      );
    } finally {
      setSubscriberBusy(false);
    }
  }

  function openProfileEditor() {
    if (!subscriber) return;

    setProfileForm({
      phone_number: subscriber.profile?.phone_number ?? null,
      date_of_birth: subscriber.profile?.date_of_birth ?? null,
      tenure_months: subscriber.profile?.tenure_months ?? null,
      customer_type: subscriber.profile?.customer_type ?? null,
      tariff_plan: subscriber.profile?.tariff_plan ?? null,
      region: subscriber.profile?.region ?? null,
      subscription_date: subscriber.profile?.subscription_date ?? null,
    });
    setSubscriberError('');
    setSubscriberMessage('');
    setProfileModalOpen(true);
  }

  async function saveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!subscriber) return;

    setProfileBusy(true);
    setSubscriberError('');
    setSubscriberMessage('');

    const payload: SubscriberProfileUpdate = {
      phone_number: profileForm.phone_number?.trim() || null,
      date_of_birth: profileForm.date_of_birth || null,
      tenure_months: profileForm.tenure_months,
      customer_type: profileForm.customer_type?.trim() || null,
      tariff_plan: profileForm.tariff_plan?.trim() || null,
      region: profileForm.region?.trim() || null,
      subscription_date: profileForm.subscription_date || null,
    };

    try {
      await saveSubscriberProfile(subscriber.customer_id, payload);
      const refreshed = await getSubscriber(subscriber.customer_id);
      setSubscriber(refreshed);
      setProfileModalOpen(false);
      setSubscriberMessage('Subscriber information saved successfully.');
    } catch (err) {
      const response = err as {
        response?: { data?: { detail?: string } };
      };
      setSubscriberError(
        response.response?.data?.detail ||
          'Could not save subscriber information. Please check the form and backend.',
      );
    } finally {
      setProfileBusy(false);
    }
  }

  async function validateImportFile() {
    if (!importFile) return;

    setImportBusy(true);
    setImportError('');
    setImportMessage('');
    setValidation(null);
    setBatchResult(null);

    try {
      const result = await uploadCustomerCsv(importFile);
      setValidation(result);

      if (result.valid) {
        setImportMessage('CSV structure validated. You can now run batch predictions.');
      } else {
        setImportError(
          result.missing_columns.length
            ? `Missing required columns: ${result.missing_columns.join(', ')}`
            : `Validation found ${result.missing_values ?? 0} missing value(s).`,
        );
      }
    } catch (err) {
      const detail = (err as { response?: { data?: { detail?: string } } })
        .response?.data?.detail;
      setImportError(detail || 'CSV validation failed. Check the file and backend connection.');
    } finally {
      setImportBusy(false);
    }
  }

  async function startBatchPrediction() {
    if (!importFile || !validation?.valid) return;

    setImportBusy(true);
    setImportError('');
    setImportMessage('');

    try {
      const result = await runBatchPrediction(importFile);
      setBatchResult(result);
      setImportMessage(result.message);
      setRefreshKey((value) => value + 1);
    } catch (err) {
      const detail = (err as { response?: { data?: { detail?: string } } })
        .response?.data?.detail;
      setImportError(detail || 'Batch prediction failed. Check the CSV and backend logs.');
    } finally {
      setImportBusy(false);
    }
  }

  const customers = useMemo<CustomerRow[]>(() => {
    return customerRecords.map((customer) => ({
      id: customer.customer_id,
      name: customer.customer_name?.trim() || `Customer ${customer.customer_id}`,
      airtime: `KES ${formatNumber(customer.airtime_spend)}`,
      data: `${formatNumber(customer.data_usage_mb)} MB`,
      probability: customer.churn_probability,
      risk: toRisk(customer.risk_category),
    }));
  }, [customerRecords]);

  const filteredCustomers = useMemo(() => {
    const term = search.trim().toLowerCase();

    return customers.filter((customer) => {
      const matchesSearch =
        customer.name.toLowerCase().includes(term) ||
        customer.id.toLowerCase().includes(term);

      const matchesRisk =
        riskFilter === 'All risks' || customer.risk === riskFilter;

      return matchesSearch && matchesRisk;
    });
  }, [customers, search, riskFilter]);

  const riskData = riskSummary
    ? [
        { name: 'High risk', value: riskSummary.high_risk, color: RISK_COLORS.High },
        { name: 'Medium risk', value: riskSummary.medium_risk, color: RISK_COLORS.Medium },
        { name: 'Low risk', value: riskSummary.low_risk, color: RISK_COLORS.Low },
      ]
    : [];

  const trendData = (history?.history ?? []).map((entry) => ({
    date: formatDate(entry.date),
    high: entry.high_risk,
    medium: entry.medium_risk,
    low: entry.low_risk,
  }));

  const averageProbability = history?.history.length
    ? history.history[history.history.length - 1].average_churn_probability
    : null;

  const usageRows = usage
    ? [
        { label: 'High risk', key: 'high_risk' as const, color: RISK_COLORS.High },
        { label: 'Medium risk', key: 'medium_risk' as const, color: RISK_COLORS.Medium },
        { label: 'Low risk', key: 'low_risk' as const, color: RISK_COLORS.Low },
      ]
    : [];

  const retentionSuggestions = selectedCustomer
    ? [
        ...(selectedCustomer.days_since_last_activity >= 14
          ? [{
              title: 'Re-engagement follow-up',
              detail: `No recorded activity for ${formatNumber(selectedCustomer.days_since_last_activity, 0)} days. Consider a customer check-in or a relevant reactivation offer.`,
              icon: CalendarClock,
            }]
          : []),
        ...(selectedCustomer.airtime_spend < 300
          ? [{
              title: 'Review airtime affordability',
              detail: 'Recorded airtime spend is below KES 300. Consider testing a suitable, affordable airtime offer.',
              icon: Wallet,
            }]
          : []),
        ...(selectedCustomer.data_usage_mb < 1000
          ? [{
              title: 'Review data bundle needs',
              detail: 'Recorded data usage is below 1,000 MB. Check whether a smaller or better-matched bundle would be useful.',
              icon: Wifi,
            }]
          : []),
        ...(selectedCustomer.call_minutes < 20 && selectedCustomer.sms_count < 5
          ? [{
              title: 'Check communication engagement',
              detail: 'Both recorded call minutes and SMS activity are low. Consider a customer check-in before offering a promotion.',
              icon: Phone,
            }]
          : []),
        ...(selectedCustomer.mobile_money_transactions < 5
          ? [{
              title: 'Review mobile-money engagement',
              detail: 'Fewer than five mobile-money transactions are recorded. Check whether this service is relevant to the customer before promoting it.',
              icon: MessageSquare,
            }]
          : []),
      ]
    : [];


  async function submitAssistantQuestion(questionOverride?: string) {
    const question = (questionOverride ?? assistantQuestion).trim();

    if (!question || assistantBusy) return;

    setAssistantMessages((current) => [
      ...current,
      { role: 'user', text: question },
    ]);

    setAssistantQuestion('');
    setAssistantError('');
    setAssistantBusy(true);

    try {
      const result = await askAssistantApi(question);

      setAssistantMessages((current) => [
        ...current,
        {
          role: 'assistant',
          text: result.answer,
          basis: result.data_basis,
        },
      ]);
    } catch (err) {
      const error = err as {
        response?: { data?: { detail?: string } };
        message?: string;
      };

      const detail =
        error.response?.data?.detail ||
        error.message ||
        'Unknown error';

      setAssistantError(
        'Could not get an answer from the assistant API: ' + detail
      );
    } finally {
      setAssistantBusy(false);
    }
  }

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
              {label === 'Customers' && (
                <span className="nav-count">{overview?.total_customers ?? '—'}</span>
              )}
            </button>
          ))}
        </nav>

        <div className="workspace-label tools-label">MANAGEMENT</div>
        <nav className="side-nav" aria-label="Management navigation">
          <button
            className={`nav-item ${activePage === 'Model performance' ? 'active' : ''}`}
            onClick={() => setActivePage('Model performance')}
          >
            <Zap size={18} /><span>Model performance</span>
          </button>
          <button
            className={`nav-item ${activePage === 'Settings' ? 'active' : ''}`}
            onClick={() => setActivePage('Settings')}
          >
            <Settings size={18} /><span>Settings</span>
          </button>
        </nav>

        <div className="sidebar-spacer" />
        <div className="plan-card">
          <div className="plan-icon"><ShieldCheck size={18} /></div>
          <div className="plan-title">Prediction engine</div>
          <div className="plan-status">
            <span className="status-dot" />
            {loading ? 'Connecting…' : error ? 'Connection issue' : 'API connected'}
          </div>
          <div className="plan-note">FastAPI analytics service</div>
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
          <div className="breadcrumb">
            <span>Workspace</span>
            <span className="crumb-slash">/</span>
            <strong>{activePage}</strong>
          </div>
          <div className="topbar-actions">
            <div className="system-status">
              <span className="status-dot" />
              {loading ? 'Connecting to API' : error ? 'API unavailable' : 'Live API data'}
            </div>
            <button className="icon-button" aria-label="Help"><CircleHelp size={19} /></button>
            <button className="icon-button notification-button" aria-label="Notifications">
              <Bell size={19} /><span />
            </button>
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
              <button
                className="button-secondary"
                onClick={() => { setSearch(''); setRiskFilter('All risks'); }}
              >
                Reset filters
              </button>
              <button className="button-primary" onClick={() => setActivePage('Data imports')}>
                <FileUp size={16} /> Import customers
              </button>
            </div>
          </section>

          {activePage === 'Data imports' && (
            <section className="import-workspace">
              <div className="panel import-panel">
                <div className="panel-heading">
                  <div>
                    <h2>Import customer data</h2>
                    <p>Validate a CSV file before generating churn predictions.</p>
                  </div>
                  <FileSpreadsheet size={24} />
                </div>

                <div className="import-dropzone">
                  <FileUp size={32} />
                  <strong>Choose a customer CSV file</strong>
                  <span>Required: customer_id and the six usage features.</span>
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    aria-label="Choose customer CSV file"
                    onChange={(event) => {
                      const file = event.target.files?.[0] ?? null;
                      setImportFile(file);
                      setValidation(null);
                      setBatchResult(null);
                      setImportError('');
                      setImportMessage('');
                    }}
                  />
                  {importFile && <span className="selected-file">{importFile.name}</span>}
                </div>

                <div className="import-actions">
                  <button
                    className="button-secondary"
                    disabled={!importFile || importBusy}
                    onClick={() => void validateImportFile()}
                  >
                    {importBusy ? 'Please wait…' : 'Validate CSV'}
                  </button>
                  <button
                    className="button-primary"
                    disabled={!importFile || !validation?.valid || importBusy}
                    onClick={() => void startBatchPrediction()}
                  >
                    {importBusy ? 'Processing…' : 'Run batch predictions'}
                  </button>
                </div>

                {importError && (
                  <div className="import-alert import-alert-error" role="alert">
                    <AlertTriangle size={18} />
                    <span>{importError}</span>
                  </div>
                )}
                {importMessage && (
                  <div className="import-alert import-alert-success" role="status">
                    <ShieldCheck size={18} />
                    <span>{importMessage}</span>
                  </div>
                )}

                {validation && (
                  <div className="import-results">
                    <h3>CSV validation results</h3>
                    <div className="import-stats">
                      <div><span>Records</span><strong>{formatNumber(validation.records, 0)}</strong></div>
                      <div><span>Columns</span><strong>{formatNumber(validation.columns, 0)}</strong></div>
                      <div><span>Missing values</span><strong>{validation.missing_values ?? '—'}</strong></div>
                    </div>
                    {validation.missing_columns.length > 0 && (
                      <p className="import-detail">
                        Missing columns: {validation.missing_columns.join(', ')}
                      </p>
                    )}
                    <p className="import-detail">
                      Detected columns: {validation.column_names.join(', ')}
                    </p>
                    <span className={`import-status ${validation.valid ? 'is-valid' : 'is-invalid'}`}>
                      {validation.valid ? 'Structure valid' : 'Validation failed'}
                    </span>
                  </div>
                )}

                {batchResult && (
                  <div className="import-results">
                    <h3>Batch prediction summary</h3>
                    <p className="import-detail">
                      Model: {batchResult.model_version} · File: {batchResult.filename}
                    </p>
                    <div className="import-stats">
                      <div><span>Total customers</span><strong>{formatNumber(batchResult.total_customers, 0)}</strong></div>
                      <div><span>Predictions saved</span><strong>{formatNumber(batchResult.predictions_saved, 0)}</strong></div>
                      <div><span>High risk</span><strong className="risk-high">{formatNumber(batchResult.high_risk, 0)}</strong></div>
                      <div><span>Medium risk</span><strong className="risk-medium">{formatNumber(batchResult.medium_risk, 0)}</strong></div>
                      <div><span>Low risk</span><strong className="risk-low">{formatNumber(batchResult.low_risk, 0)}</strong></div>
                    </div>
                    <a
                      className="button-primary import-download"
                      href={getPredictionDownloadUrl(batchResult.output_file)}
                    >
                      <Download size={16} /> Download prediction CSV
                    </a>
                  </div>
                )}
              </div>
            </section>
          )}


          {activePage === 'Customers' && (
            <section className="subscriber-registry">
              <div className="panel subscriber-registry-panel">
                <div className="panel-heading">
                  <div>
                    <h2>Subscriber Registry</h2>
                    <p>Find a subscriber and maintain their customer profile.</p>
                  </div>
                  <Users size={25} />
                </div>

                <form
                  className="subscriber-search"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void findSubscriber();
                  }}
                >
                  <label htmlFor="subscriber-search-input">Customer ID or subscriber search</label>
                  <div className="subscriber-search-row">
                    <div className="subscriber-search-input-wrap">
                      <Search size={18} />
                      <input
                        id="subscriber-search-input"
                        type="text"
                        value={subscriberId}
                        placeholder="Enter a customer ID or name"
                        autoComplete="off"
                        onChange={(event) => {
                          setSubscriberId(event.target.value);
                          setSubscriberError('');
                          setSubscriberMessage('');
                        }}
                      />
                    </div>
                    <button
                      className="button-primary"
                      type="submit"
                      disabled={!subscriberId.trim() || subscriberBusy}
                    >
                      {subscriberBusy ? 'Searching…' : 'Find subscriber'}
                    </button>
                  </div>

                  {subscriberSuggestions.length > 0 && subscriberId.trim().length > 0 && (
                    <div className="subscriber-suggestions">
                      <span className="subscriber-suggestions-label">Matching subscribers</span>
                      {subscriberSuggestions.map((item) => (
                        <button
                          type="button"
                          className="subscriber-suggestion"
                          key={item.customer_id}
                          onClick={() => {
                            setSubscriberId(item.customer_id);
                            setSubscriberSuggestions([]);
                            void findSubscriber(item.customer_id);
                          }}
                        >
                          <span>
                            <strong>{item.customer_name?.trim() || 'Unnamed subscriber'}</strong>
                            <small>ID: {item.customer_id}</small>
                          </span>
                          <span className="subscriber-suggestion-status">
                            {item.profile_completed ? 'Profile complete' : 'Profile incomplete'}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </form>

                {subscriberError && (
                  <div className="import-alert import-alert-error" role="alert">
                    <AlertTriangle size={18} />
                    <span>{subscriberError}</span>
                  </div>
                )}
                {subscriberMessage && (
                  <div className="import-alert import-alert-success" role="status">
                    <ShieldCheck size={18} />
                    <span>{subscriberMessage}</span>
                  </div>
                )}
              </div>

              {subscriber && (
                <>
                  <div className="panel subscriber-identity-panel">
                    <div className="subscriber-identity">
                      <div className="subscriber-avatar">
                        <Users size={25} />
                      </div>
                      <div className="subscriber-identity-text">
                        <span className="eyebrow">SUBSCRIBER RECORD</span>
                        <h2>{subscriber.customer_name?.trim() || `Customer ${subscriber.customer_id}`}</h2>
                        <p>Customer ID: <strong>{subscriber.customer_id}</strong></p>
                      </div>
                      <span className={`subscriber-profile-status ${subscriber.profile ? 'is-complete' : 'is-incomplete'}`}>
                        {subscriber.profile ? 'Profile saved' : 'Profile incomplete'}
                      </span>
                    </div>
                    <button
                      className="button-primary"
                      type="button"
                      onClick={openProfileEditor}
                    >
                      {subscriber.profile ? 'Edit information' : 'Add information'}
                    </button>
                  </div>

                  <div className="panel subscriber-details-panel">
                    <div className="panel-heading">
                      <div>
                        <h2>Subscriber information</h2>
                        <p>Profile details recorded for this customer.</p>
                      </div>
                    </div>
                    <div className="subscriber-detail-grid">
                      <div><span>Phone number</span><strong>{subscriber.profile?.phone_number || 'Not provided'}</strong></div>
                      <div><span>Date of birth</span><strong>{subscriber.profile?.date_of_birth || 'Not provided'}</strong></div>
                      <div><span>Tenure</span><strong>{subscriber.profile?.tenure_months != null ? `${subscriber.profile.tenure_months} months` : 'Not provided'}</strong></div>
                      <div><span>Customer type</span><strong>{subscriber.profile?.customer_type || 'Not provided'}</strong></div>
                      <div><span>Tariff plan</span><strong>{subscriber.profile?.tariff_plan || 'Not provided'}</strong></div>
                      <div><span>Region</span><strong>{subscriber.profile?.region || 'Not provided'}</strong></div>
                      <div><span>Subscription date</span><strong>{subscriber.profile?.subscription_date || 'Not provided'}</strong></div>
                      <div><span>Record created</span><strong>{subscriber.created_at ? new Date(subscriber.created_at).toLocaleDateString() : '—'}</strong></div>
                    </div>
                  </div>

                  <div className="panel subscriber-details-panel">
                    <div className="panel-heading">
                      <div>
                        <h2>Latest usage snapshot</h2>
                        <p>Most recent usage record available for this subscriber.</p>
                      </div>
                    </div>
                    {subscriber.usage ? (
                      <div className="subscriber-detail-grid subscriber-usage-grid">
                        <div><span>Airtime spend</span><strong>{formatNumber(subscriber.usage.airtime_spend)}</strong></div>
                        <div><span>Data usage</span><strong>{formatNumber(subscriber.usage.data_usage_mb)} MB</strong></div>
                        <div><span>Call minutes</span><strong>{formatNumber(subscriber.usage.call_minutes)}</strong></div>
                        <div><span>SMS count</span><strong>{formatNumber(subscriber.usage.sms_count, 0)}</strong></div>
                        <div><span>Mobile money transactions</span><strong>{formatNumber(subscriber.usage.mobile_money_transactions, 0)}</strong></div>
                        <div><span>Days since activity</span><strong>{formatNumber(subscriber.usage.days_since_last_activity, 0)}</strong></div>
                      </div>
                    ) : (
                      <p className="subscriber-empty-detail">No usage record is available for this subscriber yet.</p>
                    )}
                  </div>

                  <div className="panel subscriber-details-panel">
                    <div className="panel-heading">
                      <div>
                        <h2>Latest prediction</h2>
                        <p>Individual model output, when a prediction is available.</p>
                      </div>
                    </div>
                    {subscriber.latest_prediction ? (
                      <div className="subscriber-prediction">
                        <div>
                          <span>Risk category</span>
                          <strong className={`risk-${subscriber.latest_prediction.risk_category === 'HIGH_RISK' ? 'high' : subscriber.latest_prediction.risk_category === 'MEDIUM_RISK' ? 'medium' : 'low'}`}>
                            {subscriber.latest_prediction.risk_category.replace('_', ' ')}
                          </strong>
                        </div>
                        <div>
                          <span>Churn probability</span>
                          <strong>{formatPercent(subscriber.latest_prediction.churn_probability)}</strong>
                        </div>
                        <div>
                          <span>Prediction</span>
                          <strong>{subscriber.latest_prediction.prediction === 1 ? 'Churn predicted' : 'No churn predicted'}</strong>
                        </div>
                        <div>
                          <span>Predicted at</span>
                          <strong>{subscriber.latest_prediction.predicted_at ? new Date(subscriber.latest_prediction.predicted_at).toLocaleString() : '—'}</strong>
                        </div>
                      </div>
                    ) : (
                      <p className="subscriber-empty-detail">No prediction is available for this subscriber yet.</p>
                    )}
                  </div>
                </>
              )}

              {!subscriber && !subscriberBusy && !subscriberError && (
                <div className="panel subscriber-empty-state">
                  <Users size={32} />
                  <h2>Look up a subscriber</h2>
                  <p>Search by customer ID or name. Select a matching record to view or update the subscriber profile.</p>
                </div>
              )}

              {profileModalOpen && subscriber && (
                <div
                  className="customer-modal-backdrop"
                  onClick={(event) => {
                    if (event.target === event.currentTarget && !profileBusy) {
                      setProfileModalOpen(false);
                    }
                  }}
                >
                  <section
                    className="panel customer-profile-modal subscriber-editor-modal"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="subscriber-editor-title"
                  >
                    <div className="profile-header">
                      <div>
                        <div className="eyebrow"><span className="eyebrow-line" /> SUBSCRIBER PROFILE</div>
                        <h2 id="subscriber-editor-title">
                          {subscriber.profile ? 'Edit subscriber information' : 'Add subscriber information'}
                        </h2>
                        <p className="page-subtitle">
                          Customer ID: {subscriber.customer_id}
                        </p>
                      </div>
                      <button
                        className="icon-button profile-close"
                        type="button"
                        aria-label="Close profile editor"
                        disabled={profileBusy}
                        onClick={() => setProfileModalOpen(false)}
                      >
                        <X size={19} />
                      </button>
                    </div>

                    <form
                      className="subscriber-profile-form"
                      onSubmit={saveProfile}
                    >
                      <label>
                        Phone number
                        <input
                          type="tel"
                          autoComplete="tel"
                          inputMode="tel"
                          placeholder="e.g. 0712345678 or +254712345678"
                          value={profileForm.phone_number ?? ''}
                          onChange={(event) => setProfileForm((current) => ({
                            ...current,
                            phone_number: event.target.value || null,
                          }))}
                        />
                      </label>
                      <label>
                        Date of birth
                        <input
                          type="date"
                          value={profileForm.date_of_birth ?? ''}
                          onChange={(event) => setProfileForm((current) => ({
                            ...current, date_of_birth: event.target.value || null,
                          }))}
                        />
                      </label>
                      <label>
                        Tenure (months)
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={profileForm.tenure_months ?? ''}
                          onChange={(event) => setProfileForm((current) => ({
                            ...current,
                            tenure_months: event.target.value === '' ? null : Number(event.target.value),
                          }))}
                        />
                      </label>
                      <label>
                        Customer type
                        <select
                          value={profileForm.customer_type ?? ''}
                          onChange={(event) => setProfileForm((current) => ({
                            ...current, customer_type: event.target.value || null,
                          }))}
                        >
                          <option value="">Select customer type</option>
                          {profileForm.customer_type &&
                            !['Prepaid', 'Postpaid', 'Business/Enterprise'].includes(profileForm.customer_type) && (
                              <option value={profileForm.customer_type}>
                                {profileForm.customer_type} (existing value)
                              </option>
                            )}
                          <option value="Prepaid">Prepaid</option>
                          <option value="Postpaid">Postpaid</option>
                          <option value="Business/Enterprise">Business/Enterprise</option>
                        </select>
                      </label>
                      <label>
                        Tariff plan
                        <select
                          value={profileForm.tariff_plan ?? ''}
                          onChange={(event) => setProfileForm((current) => ({
                            ...current, tariff_plan: event.target.value || null,
                          }))}
                        >
                          <option value="">Select tariff plan</option>
                          {profileForm.tariff_plan &&
                            ![
                              'Smarta 1000',
                              'Smarta 1500',
                              'Amazing 3GB',
                              'Amazing 8GB',
                              'Amazing 25GB',
                              'Amazing 55GB',
                              'UnlimiNET 1000',
                              'Tubonge Monthly',
                              'Tubonge All-Net Monthly',
                            ].includes(profileForm.tariff_plan) && (
                              <option value={profileForm.tariff_plan}>
                                {profileForm.tariff_plan} (existing value)
                              </option>
                            )}
                          <optgroup label="Smarta Monthly Bundles">
                            <option value="Smarta 1000">Smarta 1000 — KES 1,000</option>
                            <option value="Smarta 1500">Smarta 1500 — KES 1,500</option>
                          </optgroup>
                          <optgroup label="Amazing Monthly Data">
                            <option value="Amazing 3GB">Amazing 3GB — KES 250</option>
                            <option value="Amazing 8GB">Amazing 8GB — KES 500</option>
                            <option value="Amazing 25GB">Amazing 25GB — KES 1,000</option>
                            <option value="Amazing 55GB">Amazing 55GB — KES 2,000</option>
                          </optgroup>
                          <optgroup label="UnlimiNET">
                            <option value="UnlimiNET 1000">UnlimiNET 1000 — KES 1,000</option>
                          </optgroup>
                          <optgroup label="Tubonge Voice">
                            <option value="Tubonge Monthly">Tubonge Monthly — KES 150</option>
                            <option value="Tubonge All-Net Monthly">Tubonge All-Net Monthly — KES 250</option>
                          </optgroup>
                        </select>
                      </label>
                      <label>
                        Region (former province)
                        <select
                          value={profileForm.region ?? ''}
                          onChange={(event) => setProfileForm((current) => ({
                            ...current, region: event.target.value || null,
                          }))}
                        >
                          <option value="">Select region</option>
                          {profileForm.region &&
                            ![
                              'Central', 'Coast', 'Eastern', 'Nairobi',
                              'North Eastern', 'Nyanza', 'Rift Valley', 'Western',
                            ].includes(profileForm.region) && (
                              <option value={profileForm.region}>
                                {profileForm.region} (existing value)
                              </option>
                            )}
                          <option value="Central">Central</option>
                          <option value="Coast">Coast</option>
                          <option value="Eastern">Eastern</option>
                          <option value="Nairobi">Nairobi</option>
                          <option value="North Eastern">North Eastern</option>
                          <option value="Nyanza">Nyanza</option>
                          <option value="Rift Valley">Rift Valley</option>
                          <option value="Western">Western</option>
                        </select>
                      </label>
                      <label>
                        Subscription date
                        <input
                          type="date"
                          value={profileForm.subscription_date ?? ''}
                          onChange={(event) => setProfileForm((current) => ({
                            ...current, subscription_date: event.target.value || null,
                          }))}
                        />
                      </label>

                      <div className="subscriber-form-actions">
                        <button
                          className="button-secondary"
                          type="button"
                          disabled={profileBusy}
                          onClick={() => setProfileModalOpen(false)}
                        >
                          Cancel
                        </button>
                        <button className="button-primary" type="submit" disabled={profileBusy}>
                          {profileBusy ? 'Saving…' : 'Save information'}
                        </button>
                      </div>
                    </form>
                  </section>
                </div>
              )}
            </section>
          )}

          {activePage === 'Overview' && (
            <>
          {error && (
            <section className="demo-banner" role="alert">
              <div className="demo-banner-icon"><AlertTriangle size={18} /></div>
              <div>
                <strong>Unable to load live data</strong>
                <span>{error}</span>
                <button className="text-action" onClick={() => window.location.reload()}>
                  Retry connection <ArrowRight size={15} />
                </button>
              </div>
            </section>
          )}

          {loading && (
            <section className="demo-banner" role="status">
              <div className="demo-banner-icon"><Activity size={18} /></div>
              <div>
                <strong>Loading analytics</strong>
                <span>Retrieving customer, risk, usage and history data from FastAPI.</span>
              </div>
            </section>
          )}

          <section className="kpi-grid" aria-label="Key metrics">
            <article className="kpi-card">
              <div className="kpi-top">
                <span>Total customers</span>
                <div className="kpi-icon blue"><Users size={18} /></div>
              </div>
              <div className="kpi-value">{overview ? formatNumber(overview.total_customers, 0) : '—'}</div>
              <div className="kpi-footer">
                <span className="neutral-pill">Current dataset</span>
                <span className="kpi-muted">Customers analysed</span>
              </div>
            </article>

            <article className="kpi-card">
              <div className="kpi-top">
                <span>High-risk customers</span>
                <div className="kpi-icon red"><AlertTriangle size={18} /></div>
              </div>
              <div className="kpi-value">
                {riskSummary ? formatNumber(riskSummary.high_risk, 0) : '—'} <small>customers</small>
              </div>
              <div className="kpi-footer">
                <span className="trend-pill negative">
                  <ArrowUpRight size={13} /> {riskSummary ? `${riskSummary.high_risk_percentage.toFixed(2)}%` : '—'}
                </span>
                <span className="kpi-muted">Of analysed customers</span>
              </div>
            </article>

            <article className="kpi-card">
              <div className="kpi-top">
                <span>Churn rate</span>
                <div className="kpi-icon violet"><Activity size={18} /></div>
              </div>
              <div className="kpi-value">
                {overview ? overview.churn_rate_percent.toFixed(2) : '—'}
                <span className="value-unit">%</span>
              </div>
              <div className="kpi-footer">
                <span className="neutral-pill">Observed churn</span>
                <span className="kpi-muted">
                  {overview ? `${overview.churned_customers} churned` : 'Waiting for data'}
                </span>
              </div>
            </article>

            <article className="kpi-card">
              <div className="kpi-top">
                <span>Low-risk customers</span>
                <div className="kpi-icon green"><ShieldCheck size={18} /></div>
              </div>
              <div className="kpi-value">
                {riskSummary ? formatNumber(riskSummary.low_risk, 0) : '—'} <small>customers</small>
              </div>
              <div className="kpi-footer">
                <span className="trend-pill positive">
                  <ArrowDownRight size={13} /> {riskSummary ? `${riskSummary.low_risk_percentage.toFixed(2)}%` : '—'}
                </span>
                <span className="kpi-muted">Of analysed customers</span>
              </div>
            </article>
          </section>

          <section className="charts-grid">
            <article className="panel risk-panel">
              <div className="panel-heading">
                <div>
                  <h2>Customer risk distribution</h2>
                  <p>Breakdown by predicted churn risk</p>
                </div>
                <span className="period-pill">Latest predictions</span>
              </div>
              <div className="risk-chart-layout">
                <div className="donut-wrap">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={riskData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius="68%"
                        outerRadius="91%"
                        paddingAngle={4}
                        stroke="none"
                      >
                        {riskData.map((entry) => <Cell key={entry.name} fill={entry.color} />)}
                      </Pie>
                      <Tooltip formatter={(value) => [`${value} customers`, 'Count']} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="donut-center">
                    <strong>{riskSummary ? riskSummary.total_customers : '—'}</strong>
                    <span>Customers</span>
                  </div>
                </div>
                <div className="risk-legend">
                  {riskData.map((item) => {
                    const percentage = riskSummary?.total_customers
                      ? (item.value / riskSummary.total_customers) * 100
                      : 0;
                    return (
                      <div className="legend-item" key={item.name}>
                        <span className="legend-dot" style={{ background: item.color }} />
                        <div className="legend-copy">
                          <span>{item.name}</span>
                          <strong>{item.value} <small>({percentage.toFixed(1)}%)</small></strong>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
              <div className="chart-footnote">
                <span className="footnote-dot" /> Based on the latest saved prediction for each customer
              </div>
            </article>

            <article className="panel trend-panel">
              <div className="panel-heading">
                <div>
                  <h2>Risk trend</h2>
                  <p>Saved daily prediction snapshots</p>
                </div>
                <span className="period-pill">Last 30 days</span>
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
                    <Line type="monotone" dataKey="high" name="High risk" stroke={RISK_COLORS.High} strokeWidth={2.5} dot={{ r: 3 }} activeDot={{ r: 5 }} />
                    <Line type="monotone" dataKey="medium" name="Medium risk" stroke={RISK_COLORS.Medium} strokeWidth={2.5} dot={{ r: 3 }} activeDot={{ r: 5 }} />
                    <Line type="monotone" dataKey="low" name="Low risk" stroke={RISK_COLORS.Low} strokeWidth={2.5} dot={{ r: 3 }} activeDot={{ r: 5 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <div className="chart-footnote">
                <span className="footnote-dot" />
                {history
                  ? `${history.days_with_predictions} of ${history.days_requested} requested days have saved predictions.`
                  : 'Historical predictions have not loaded.'}
              </div>
              {averageProbability !== null && (
                <div className="chart-footnote">
                  Latest historical average churn probability: {formatPercent(averageProbability)}
                </div>
              )}
            </article>
          </section>

          <section className="panel customers-panel">
            <div className="panel-heading customers-heading">
              <div>
                <h2>Customer risk register</h2>
                <p>Review live customer predictions and prioritise retention activity</p>
              </div>
              <button className="text-action" onClick={() => setActivePage('Customers')}>
                View customers <ArrowRight size={15} />
              </button>
            </div>
            <div className="table-toolbar">
              <div className="search-box">
                <Search size={16} />
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search customer or ID..."
                  aria-label="Search customers"
                />
              </div>
              <select
                value={riskFilter}
                onChange={(event) => setRiskFilter(event.target.value)}
                aria-label="Filter by risk"
              >
                <option>All risks</option>
                <option>High</option>
                <option>Medium</option>
                <option>Low</option>
              </select>
            </div>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Customer</th>
                    <th>Airtime spend</th>
                    <th>Data usage</th>
                    <th>Churn probability</th>
                    <th>Risk category</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {filteredCustomers.map((customer) => (
                    <tr key={customer.id}>
                      <td>
                        <div className="customer-cell">
                          <div className={`customer-avatar avatar-${customer.risk.toLowerCase()}`}>
                            {customer.id.slice(-2)}
                          </div>
                          <div>
                            <strong>{customer.name}</strong>
                            <span>{customer.id}</span>
                          </div>
                        </div>
                      </td>
                      <td>{customer.airtime}</td>
                      <td>{customer.data}</td>
                      <td>
                        <div className="probability-cell">
                          <div className="probability-track">
                            <span
                              className={`probability-fill fill-${customer.risk.toLowerCase()}`}
                              style={{ width: `${Math.max(0, Math.min(1, customer.probability)) * 100}%` }}
                            />
                          </div>
                          <strong>{formatPercent(customer.probability)}</strong>
                        </div>
                      </td>
                      <td>
                        <span className={`risk-badge badge-${customer.risk.toLowerCase()}`}>
                          <span />{customer.risk} risk
                        </span>
                      </td>
                      <td>
                        <button
                          className="row-action"
                          aria-label={`View ${customer.name}`}
                          onClick={() => {
                            const record = customerRecords.find(
                              (item) => String(item.customer_id) === String(customer.id),
                            );

                            if (record) {
                              setSelectedCustomer(record);
                              document.getElementById('customer-profile-title')?.scrollIntoView({
                                behavior: 'smooth',
                                block: 'start',
                              });
                            } else {
                              window.alert(`Customer record not found for ID: ${customer.id}`);
                            }
                          }}
                        >
                          <ArrowRight size={16} />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {!loading && filteredCustomers.length === 0 && (
                    <tr>
                      <td colSpan={6} className="empty-state">
                        {error ? 'Customer records are unavailable until the API reconnects.' : 'No customers match your search and risk filter.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="table-footer">
              <span>Showing {filteredCustomers.length} of {customers.length} customers</span>
              <span className="table-footer-note"><Database size={14} /> Live API records</span>
            </div>
          </section>

          {selectedCustomer && (
            <div
              className="customer-modal-backdrop"
              onClick={(event) => {
                if (event.target === event.currentTarget) {
                  setSelectedCustomer(null);
                }
              }}
            >
              <section
                className="panel customer-profile customer-profile-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="customer-profile-title"
              >
              <div className="profile-header">
                <div>
                  <div className="eyebrow">
                    <span className="eyebrow-line" /> CUSTOMER DETAIL
                  </div>
                  <h2 id="customer-profile-title">{selectedCustomer.customer_name?.trim() || `Customer ${selectedCustomer.customer_id}`}</h2>
                  <p className="page-subtitle">
                    Individual churn risk and recorded usage behaviour
                  </p>
                </div>
                <button
                  className="icon-button profile-close"
                  aria-label="Close customer profile"
                  onClick={() => setSelectedCustomer(null)}
                >
                  <X size={19} />
                </button>
              </div>

              <div className="profile-summary">
                <div className="profile-risk">
                  <span className={`risk-badge badge-${toRisk(selectedCustomer.risk_category).toLowerCase()}`}>
                    <span /> {toRisk(selectedCustomer.risk_category)} risk
                  </span>
                  <strong>{formatPercent(selectedCustomer.churn_probability)}</strong>
                  <span className="profile-muted">Predicted churn probability</span>
                  <div className="probability-track profile-probability">
                    <span
                      className={`probability-fill fill-${toRisk(selectedCustomer.risk_category).toLowerCase()}`}
                      style={{
                        width: `${Math.max(0, Math.min(1, selectedCustomer.churn_probability)) * 100}%`,
                      }}
                    />
                  </div>
                </div>
                <div className="profile-summary-note">
                  <ShieldCheck size={22} />
                  <div>
                    <strong>Risk assessment</strong>
                    <p>
                      This probability is the model's estimate based on the available input data.
                      It is not a certainty that the customer will churn.
                    </p>
                  </div>
                </div>
              </div>

              <div className="profile-section-heading">
                <h3>Usage profile</h3>
                <span>Values from the latest customer record</span>
              </div>

              <div className="profile-metrics">
                <article className="profile-metric">
                  <Wallet size={19} />
                  <span>Airtime spend</span>
                  <strong>KES {formatNumber(selectedCustomer.airtime_spend)}</strong>
                </article>
                <article className="profile-metric">
                  <Wifi size={19} />
                  <span>Data usage</span>
                  <strong>{formatNumber(selectedCustomer.data_usage_mb)} MB</strong>
                </article>
                <article className="profile-metric">
                  <Phone size={19} />
                  <span>Call minutes</span>
                  <strong>{formatNumber(selectedCustomer.call_minutes)}</strong>
                </article>
                <article className="profile-metric">
                  <MessageSquare size={19} />
                  <span>SMS count</span>
                  <strong>{formatNumber(selectedCustomer.sms_count, 0)}</strong>
                </article>
                <article className="profile-metric">
                  <Activity size={19} />
                  <span>Mobile-money transactions</span>
                  <strong>{formatNumber(selectedCustomer.mobile_money_transactions, 0)}</strong>
                </article>
                <article className="profile-metric">
                  <CalendarClock size={19} />
                  <span>Days since last activity</span>
                  <strong>{formatNumber(selectedCustomer.days_since_last_activity, 0)}</strong>
                </article>
              </div>

              <div className="profile-section-heading">
                <h3>Suggested retention actions</h3>
                <span>Rule-based suggestions; review before contacting the customer</span>
              </div>

              {retentionSuggestions.length > 0 ? (
                <div className="retention-list">
                  {retentionSuggestions.map((suggestion) => {
                    const SuggestionIcon = suggestion.icon;
                    return (
                      <article className="retention-item" key={suggestion.title}>
                        <div className="retention-icon">
                          <SuggestionIcon size={19} />
                        </div>
                        <div>
                          <strong>{suggestion.title}</strong>
                          <p>{suggestion.detail}</p>
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="profile-no-actions">
                  No current usage thresholds were triggered. Review the customer's history and
                  preferences before choosing a retention action.
                </div>
              )}

              <p className="profile-disclaimer">
                Recommendations use fixed thresholds for initial guidance. They do not establish
                why a customer is at risk, and promotional eligibility or customer consent should
                be checked before any outreach.
              </p>
              </section>
            </div>
          )}

          <section className="panel customers-panel">
            <div className="panel-heading">
              <div>
                <h2>Usage analytics by risk</h2>
                <p>Average customer activity across risk categories</p>
              </div>
            </div>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Risk category</th>
                    <th>Customers</th>
                    <th>Avg. airtime (KES)</th>
                    <th>Avg. data (MB)</th>
                    <th>Avg. call minutes</th>
                    <th>Days inactive</th>
                  </tr>
                </thead>
                <tbody>
                  {usageRows.map((row) => {
                    const item = usage?.[row.key];
                    if (!item) return null;
                    return (
                      <tr key={row.key}>
                        <td>
                          <span className={`risk-badge badge-${row.key.replace('_risk', '')}`}>
                            <span />{row.label}
                          </span>
                        </td>
                        <td>{item.customer_count}</td>
                        <td>{formatNumber(item.average_airtime_spend)}</td>
                        <td>{formatNumber(item.average_data_usage_mb)}</td>
                        <td>{formatNumber(item.average_call_minutes)}</td>
                        <td>{formatNumber(item.average_days_since_last_activity)}</td>
                      </tr>
                    );
                  })}
                  {!usage && (
                    <tr><td colSpan={6} className="empty-state">Usage analytics are loading or unavailable.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="panel customers-panel">
            <div className="panel-heading">
              <div>
                <h2>Customer risk movement</h2>
                <p>Comparison between each customer's two latest predictions</p>
              </div>
            </div>
            <div className="kpi-grid">
              <article className="kpi-card">
                <div className="kpi-top"><span>Customers compared</span><div className="kpi-icon blue"><Users size={18} /></div></div>
                <div className="kpi-value">{movement?.customers_compared ?? '—'}</div>
              </article>
              <article className="kpi-card">
                <div className="kpi-top"><span>Increasing risk</span><div className="kpi-icon red"><ArrowUpRight size={18} /></div></div>
                <div className="kpi-value">{movement?.increasing ?? '—'}</div>
              </article>
              <article className="kpi-card">
                <div className="kpi-top"><span>Decreasing risk</span><div className="kpi-icon green"><ArrowDownRight size={18} /></div></div>
                <div className="kpi-value">{movement?.decreasing ?? '—'}</div>
              </article>
              <article className="kpi-card">
                <div className="kpi-top"><span>Unchanged</span><div className="kpi-icon violet"><Activity size={18} /></div></div>
                <div className="kpi-value">{movement?.unchanged ?? '—'}</div>
              </article>
            </div>
            {movement && movement.customers.length > 0 && (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr><th>Customer ID</th><th>Previous risk</th><th>Current risk</th><th>Previous probability</th><th>Current probability</th><th>Change</th></tr>
                  </thead>
                  <tbody>
                    {movement.customers.slice(0, 5).map((customer) => (
                      <tr key={customer.customer_id}>
                        <td>{customer.customer_id}</td>
                        <td>{customer.previous_risk_category.replace('_', ' ')}</td>
                        <td>{customer.current_risk_category.replace('_', ' ')}</td>
                        <td>{formatPercent(customer.previous_probability)}</td>
                        <td>{formatPercent(customer.current_probability)}</td>
                        <td>{customer.probability_change > 0 ? '+' : ''}{formatPercent(customer.probability_change)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

            </>
          )}



          {activePage === 'AICHurn Analytics' && (
            <>
              <section className="kpi-grid">
                <article className="kpi-card">
                  <div className="kpi-top">
                    <span>Total customers</span>
                    <div className="kpi-icon blue"><Users size={18} /></div>
                  </div>
                  <div className="kpi-value">
                    {riskSummary?.total_customers ?? '—'}
                  </div>
                  <p>Customers in the saved risk analysis</p>
                </article>

                <article className="kpi-card">
                  <div className="kpi-top">
                    <span>High risk</span>
                    <div className="kpi-icon red"><Activity size={18} /></div>
                  </div>
                  <div className="kpi-value">
                    {riskSummary?.high_risk ?? '—'}
                  </div>
                  <p>
                    {riskSummary
                      ? `${formatNumber(riskSummary.high_risk_percentage)}% of customers`
                      : 'Risk distribution unavailable'}
                  </p>
                </article>

                <article className="kpi-card">
                  <div className="kpi-top">
                    <span>Medium risk</span>
                    <div className="kpi-icon violet"><Activity size={18} /></div>
                  </div>
                  <div className="kpi-value">
                    {riskSummary?.medium_risk ?? '—'}
                  </div>
                  <p>
                    {riskSummary
                      ? `${formatNumber(riskSummary.medium_risk_percentage)}% of customers`
                      : 'Risk distribution unavailable'}
                  </p>
                </article>

                <article className="kpi-card">
                  <div className="kpi-top">
                    <span>Low risk</span>
                    <div className="kpi-icon green"><ShieldCheck size={18} /></div>
                  </div>
                  <div className="kpi-value">
                    {riskSummary?.low_risk ?? '—'}
                  </div>
                  <p>
                    {riskSummary
                      ? `${formatNumber(riskSummary.low_risk_percentage)}% of customers`
                      : 'Risk distribution unavailable'}
                  </p>
                </article>
              </section>

              <section className="panel customers-panel">
                <div className="panel-heading">
                  <div>
                    <h2>Churn risk distribution</h2>
                    <p>Share of customers in each predicted risk category</p>
                  </div>
                </div>

                <div className="risk-distribution-list">
                  {[
                    {
                      key: 'high',
                      label: 'High risk',
                      count: riskSummary?.high_risk ?? 0,
                      percentage: riskSummary?.high_risk_percentage ?? 0,
                    },
                    {
                      key: 'medium',
                      label: 'Medium risk',
                      count: riskSummary?.medium_risk ?? 0,
                      percentage: riskSummary?.medium_risk_percentage ?? 0,
                    },
                    {
                      key: 'low',
                      label: 'Low risk',
                      count: riskSummary?.low_risk ?? 0,
                      percentage: riskSummary?.low_risk_percentage ?? 0,
                    },
                  ].map((item) => (
                    <div className="risk-distribution-row" key={item.key}>
                      <div className="risk-distribution-label">
                        <span>{item.label}</span>
                        <strong>
                          {item.count} customers · {formatNumber(item.percentage)}%
                        </strong>
                      </div>
                      <div className="risk-distribution-track">
                        <div
                          className={`risk-distribution-fill ${item.key}`}
                          style={{
                            width: `${Math.max(0, Math.min(100, item.percentage))}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section className="panel customers-panel">
                <div className="panel-heading">
                  <div>
                    <h2>Usage analytics by risk</h2>
                    <p>Compare airtime, data consumption, calls and inactivity</p>
                  </div>
                </div>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Risk category</th>
                        <th>Customers</th>
                        <th>Avg. airtime (KES)</th>
                        <th>Avg. data (MB)</th>
                        <th>Avg. call minutes</th>
                        <th>Avg. SMS</th>
                        <th>Avg. mobile-money transactions</th>
                        <th>Days inactive</th>
                      </tr>
                    </thead>
                    <tbody>
                      {usageRows.map((row) => {
                        const item = usage?.[row.key];
                        if (!item) return null;

                        return (
                          <tr key={row.key}>
                            <td>
                              <span className={`risk-badge badge-${row.key.replace('_risk', '')}`}>
                                <span />{row.label}
                              </span>
                            </td>
                            <td>{item.customer_count}</td>
                            <td>{formatNumber(item.average_airtime_spend)}</td>
                            <td>{formatNumber(item.average_data_usage_mb)}</td>
                            <td>{formatNumber(item.average_call_minutes)}</td>
                            <td>{formatNumber(item.average_sms_count)}</td>
                            <td>{formatNumber(item.average_mobile_money_transactions)}</td>
                            <td>{formatNumber(item.average_days_since_last_activity)}</td>
                          </tr>
                        );
                      })}
                      {!usage && (
                        <tr>
                          <td colSpan={8} className="empty-state">
                            Usage analytics are loading or unavailable.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="panel customers-panel">
                <div className="panel-heading">
                  <div>
                    <h2>Customer risk movement</h2>
                    <p>Compare customers' two latest saved predictions</p>
                  </div>
                </div>

                <div className="kpi-grid">
                  <article className="kpi-card">
                    <div className="kpi-top">
                      <span>Customers compared</span>
                      <div className="kpi-icon blue"><Users size={18} /></div>
                    </div>
                    <div className="kpi-value">{movement?.customers_compared ?? '—'}</div>
                  </article>
                  <article className="kpi-card">
                    <div className="kpi-top">
                      <span>Increasing risk</span>
                      <div className="kpi-icon red"><ArrowUpRight size={18} /></div>
                    </div>
                    <div className="kpi-value">{movement?.increasing ?? '—'}</div>
                  </article>
                  <article className="kpi-card">
                    <div className="kpi-top">
                      <span>Decreasing risk</span>
                      <div className="kpi-icon green"><ArrowDownRight size={18} /></div>
                    </div>
                    <div className="kpi-value">{movement?.decreasing ?? '—'}</div>
                  </article>
                  <article className="kpi-card">
                    <div className="kpi-top">
                      <span>Unchanged risk</span>
                      <div className="kpi-icon violet"><Activity size={18} /></div>
                    </div>
                    <div className="kpi-value">{movement?.unchanged ?? '—'}</div>
                  </article>
                </div>

                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Customer ID</th>
                        <th>Previous risk</th>
                        <th>Current risk</th>
                        <th>Previous probability</th>
                        <th>Current probability</th>
                        <th>Change</th>
                      </tr>
                    </thead>
                    <tbody>
                      {movement?.customers.slice(0, 10).map((customer) => (
                        <tr key={customer.customer_id}>
                          <td>{customer.customer_id}</td>
                          <td>{customer.previous_risk_category.replace('_', ' ')}</td>
                          <td>{customer.current_risk_category.replace('_', ' ')}</td>
                          <td>{formatPercent(customer.previous_probability)}</td>
                          <td>{formatPercent(customer.current_probability)}</td>
                          <td>
                            {customer.probability_change > 0 ? '+' : ''}
                            {formatPercent(customer.probability_change)}
                          </td>
                        </tr>
                      ))}
                      {movement && movement.customers.length === 0 && (
                        <tr>
                          <td colSpan={6} className="empty-state">
                            No customer risk movement is available yet.
                          </td>
                        </tr>
                      )}
                      {!movement && (
                        <tr>
                          <td colSpan={6} className="empty-state">
                            Risk movement is loading or unavailable.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="panel customers-panel">
                <div className="panel-heading">
                  <div>
                    <h2>Recent churn risk history</h2>
                    <p>
                      Daily saved prediction totals from the requested history window
                      {history ? ` (${history.days_requested} days)` : ''}
                    </p>
                  </div>
                </div>

                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Total customers</th>
                        <th>High risk</th>
                        <th>Medium risk</th>
                        <th>Low risk</th>
                        <th>Average churn probability</th>
                      </tr>
                    </thead>
                    <tbody>
                      {history?.history.slice(-7).map((day) => (
                        <tr key={day.date}>
                          <td>{day.date}</td>
                          <td>{day.total_customers}</td>
                          <td>{day.high_risk}</td>
                          <td>{day.medium_risk}</td>
                          <td>{day.low_risk}</td>
                          <td>{formatPercent(day.average_churn_probability)}</td>
                        </tr>
                      ))}
                      {history && history.history.length === 0 && (
                        <tr>
                          <td colSpan={6} className="empty-state">
                            No historical prediction data is available yet.
                          </td>
                        </tr>
                      )}
                      {!history && (
                        <tr>
                          <td colSpan={6} className="empty-state">
                            Risk history is loading or unavailable.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                {history?.note && <p className="page-subtitle">{history.note}</p>}
              </section>
            </>
          )}

          {activePage === 'AICHurn Analytics' && (
            <section
              className="panel assistant-panel"
              aria-labelledby="assistant-title"
            >
              <div className="panel-heading assistant-heading">
                <div className="assistant-title-wrap">
                  <div className="assistant-icon">
                    <MessageSquare size={19} />
                  </div>
                  <div>
                    <h2 id="assistant-title">AICHurn Assistant</h2>
                    <p>
                      Ask questions about your churn analytics and
                      customer behaviour
                    </p>
                  </div>
                </div>

                <span className="assistant-status">
                  <span className="assistant-status-dot" />
                  Assistant interface ready
                </span>
              </div>

              <div
                className="assistant-suggestions"
                aria-label="Suggested questions"
              >
                {[
                  'How many customers are at high risk?',
                  'Which customers have been inactive the longest?',
                  'Who has the highest churn risk?',
                  'Could network quality be contributing to churn?',
                ].map((question) => (
                  <button
                    key={question}
                    type="button"
                    className="assistant-suggestion"
                    disabled={assistantBusy}
                    onClick={() => void submitAssistantQuestion(question)}
                  >
                    {question}
                    <ArrowRight size={14} />
                  </button>
                ))}
              </div>

              <div className="assistant-conversation" aria-live="polite">
                {assistantMessages.map((message, index) => (
                  <div
                    className={
                      'assistant-message ' +
                      (message.role === 'user'
                        ? 'assistant-message-user'
                        : 'assistant-message-bot')
                    }
                    key={`${index}-${message.role}`}
                  >
                    <div className="assistant-message-label">
                      {message.role === 'user'
                        ? 'You'
                        : 'AICHurn Assistant'}
                    </div>

                    <div className="assistant-message-text">
                      {message.text}
                    </div>

                    {message.basis && (
                      <div className="assistant-message-basis">
                        Data basis: {message.basis}
                      </div>
                    )}
                  </div>
                ))}

                {assistantBusy && (
                  <div className="assistant-thinking" role="status">
                    <span className="assistant-status-dot" />
                    Analysing your data...
                  </div>
                )}
              </div>

              {assistantError && (
                <div className="assistant-error" role="alert">
                  {assistantError}
                </div>
              )}

              <form
                className="assistant-compose"
                onSubmit={(event) => {
                  event.preventDefault();
                  void submitAssistantQuestion();
                }}
              >
                <input
                  value={assistantQuestion}
                  onChange={(event) =>
                    setAssistantQuestion(event.target.value)
                  }
                  placeholder="Ask about churn risk, inactivity, or a customer ID..."
                  aria-label="Ask AICHurn Assistant a question"
                  maxLength={1000}
                  disabled={assistantBusy}
                />

                <button
                  type="submit"
                  className="button-primary assistant-send"
                  disabled={
                    assistantBusy || !assistantQuestion.trim()
                  }
                >
                  <Send size={16} />
                  Send
                </button>
              </form>

              <p className="assistant-disclaimer">
                Answers depend on available saved predictions and usage
                records. Risk scores are estimates, not proof of why a
                customer may churn.
              </p>
            </section>
          )}

          <footer className="page-footer">
            <span>ChurnIQ <span className="footer-dot">·</span> Telecom Churn Intelligence</span>
            <span>
              <span className="footer-dot">·</span> {loading ? 'Loading live analytics' : error ? 'Backend connection required' : 'Connected to FastAPI'}
            </span>
          </footer>
        </div>
      </main>
    </div>
  );
}

export default App;
