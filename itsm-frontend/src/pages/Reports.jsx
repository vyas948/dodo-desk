import { useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useTranslation } from '../i18n/I18nContext';
import { useToast } from '../contexts/ToastContext';
import { apiFetch } from '../apiFetch';
import { API } from '../api';
import Layout from '../components/Layout';
import { downloadFromApi } from '../exportUtils';
import {
  BarChart, Bar, LineChart, Line, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, RadialBarChart, RadialBar
} from 'recharts';

const COLORS = ['#6366f1','#22c55e','#f59e0b','#ef4444','#8b5cf6','#06b6d4','#ec4899','#14b8a6'];
// DATE_PRESETS moved inside component

function kpiCard(icon, label, value, sub, color = 'indigo') {
  const colors = {
    indigo: 'bg-indigo-50 dark:bg-indigo-900/20 border-indigo-100 dark:border-indigo-800',
    green:  'bg-green-50  dark:bg-green-900/20  border-green-100  dark:border-green-800',
    amber:  'bg-amber-50  dark:bg-amber-900/20  border-amber-100  dark:border-amber-800',
    red:    'bg-red-50    dark:bg-red-900/20    border-red-100    dark:border-red-800',
    blue:   'bg-blue-50   dark:bg-blue-900/20   border-blue-100   dark:border-blue-800',
    teal:   'bg-teal-50   dark:bg-teal-900/20   border-teal-100   dark:border-teal-800',
  };
  const textColors = {
    indigo: 'text-indigo-600 dark:text-indigo-400',
    green:  'text-green-600  dark:text-green-400',
    amber:  'text-amber-600  dark:text-amber-400',
    red:    'text-red-600    dark:text-red-400',
    blue:   'text-blue-600   dark:text-blue-400',
    teal:   'text-teal-600   dark:text-teal-400',
  };
  return (
    <div className={`rounded-xl border p-5 ${colors[color]}`}>
      <p className="text-2xl mb-1">{icon}</p>
      <p className={`text-3xl font-bold ${textColors[color]}`}>{value ?? '—'}</p>
      <p className="text-sm font-medium text-gray-700 dark:text-gray-300 mt-1">{label}</p>
      {sub && <p className="text-xs text-gray-400 mt-0.5">{sub}</p>}
    </div>
  );
}

const SectionTitle = ({ children }) => (
  <h3 className="text-sm font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-3">{children}</h3>
);

const ChartCard = ({ title, children, height = 260 }) => (
  <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-100 dark:border-gray-700 p-5">
    <h4 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-4">{title}</h4>
    <div style={{ height }}>{children}</div>
  </div>
);

export default function Reports() {
  const { token } = useAuth();
  const { t } = useTranslation();
  const { toast } = useToast();
  const DATE_PRESETS = [
    { label: t('report.today'),   days: 0,  key: 'Today' },
    { label: t('report.last7d'),  days: 7,  key: 'Last 7d' },
    { label: t('report.last30d'), days: 30, key: 'Last 30d' },
    { label: t('report.last90d'), days: 90, key: 'Last 90d' },
    { label: t('report.custom'),  days: -1, key: 'Custom' },
  ];

  // MSP client selector
  const { user } = useAuth();
  const [clients, setClients]         = useState([]);
  const [searchParams] = useSearchParams();
  const [clientTenantId, setClientTenantId] = useState(() => searchParams.get('client_tenant_id') || '');
  const isMSP = ['super_admin','platform_admin'].includes(user?.role);

  // Load client list for MSP users
  useEffect(() => {
    if (!isMSP || !token) return;
    apiFetch('/reports/my-clients', token)
      .then(d => setClients(Array.isArray(d) ? d : []))
      .catch(() => {});
  }, [token, isMSP]);

  // Filters
  const [preset, setPreset]           = useState('Last 30d');
  const [ticketType, setTicketType]   = useState('');
  const [startDate, setStartDate]     = useState('');
  const [endDate, setEndDate]         = useState('');
  const [activeTab, setActiveTab]     = useState('tickets');

  // Data
  const [summary, setSummary]         = useState(null);
  const [byPriority, setByPriority]   = useState([]);
  const [byStatus, setByStatus]       = useState([]);
  const [byCategory, setByCategory]   = useState([]);
  const [daily, setDaily]             = useState([]);
  const [agentWorkload, setAgentWorkload] = useState([]);
  const [slaCompliance, setSlaCompliance] = useState(null);
  const [csat, setCsat]               = useState(null);
  const [csatTrend, setCsatTrend]     = useState([]);
  const [resTrend, setResTrend]       = useState([]);
  const [frtTrend, setFrtTrend]       = useState([]);
  const [aging, setAging]             = useState([]);
  const [changesSummary, setChangesSummary] = useState(null);
  const [kbAnalytics, setKbAnalytics] = useState(null);
  const [assetSummary, setAssetSummary] = useState(null);
  const [drivers, setDrivers]       = useState(null);
  const [deflection, setDeflection]   = useState(null);
  const [loading, setLoading]         = useState(false);
  const [tabLoading, setTabLoading]   = useState({});       // per-tab loading flags
  const [loadedTabs, setLoadedTabs]   = useState(new Set()); // tabs already fetched for current filters

  const getDateRange = useCallback(() => {
    const activePreset = DATE_PRESETS.find(p => p.label === preset || p.key === preset); if (activePreset?.days === -1) return { start: startDate, end: endDate };
    if (activePreset?.days === 0) {
      const today = new Date().toISOString().slice(0, 10);
      return { start: today, end: today };
    }
    const days = activePreset?.days || 30;
    const end = new Date().toISOString().slice(0, 10);
    const start = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
    return { start, end };
  }, [preset, startDate, endDate]);

  const buildParams = useCallback(() => {
    const { start, end } = getDateRange();
    const params = new URLSearchParams();
    if (ticketType) params.append('ticket_type', ticketType);
    if (start) params.append('start_date', start);
    if (end) params.append('end_date', end);
    if (clientTenantId) params.append('client_tenant_id', clientTenantId);
    return params.toString();
  }, [getDateRange, ticketType, clientTenantId]);

  // Fetch only the data needed for a given tab — called once per tab per filter change.
  const fetchTab = useCallback(async (tab) => {
    setTabLoading(prev => ({ ...prev, [tab]: true }));
    const q = buildParams();
    const cq = (() => { const p = new URLSearchParams(); const { start, end } = getDateRange(); if (start) p.append('start_date', start); if (end) p.append('end_date', end); if (clientTenantId) p.append('client_tenant_id', clientTenantId); return p.toString(); })();
    try {
      if (tab === 'tickets') {
        const [sum, pri, sta, cat, day, age] = await Promise.allSettled([
          apiFetch(`/reports/summary?${q}`, token),
          apiFetch(`/reports/tickets-by-priority?${q}`, token),
          apiFetch(`/reports/tickets-by-status?${q}`, token),
          apiFetch(`/reports/tickets-by-category?${q}`, token),
          apiFetch(`/reports/tickets-created-daily?${q}`, token),
          apiFetch(`/reports/tickets-aging`, token),
        ]);
        const get = r => r.status === 'fulfilled' ? r.value : null;
        setSummary(get(sum));
        setByPriority(get(pri) || []);
        setByStatus(get(sta) || []);
        setByCategory(get(cat) || []);
        setDaily(get(day) || []);
        setAging(get(age) || []);
      } else if (tab === 'agents') {
        const [agents, resTr, frtTr] = await Promise.allSettled([
          apiFetch(`/reports/agent-workload?${q}`, token),
          apiFetch(`/reports/resolution-time-trend?${q}`, token),
          apiFetch(`/reports/first-response-trend?${q}`, token),
        ]);
        const get = r => r.status === 'fulfilled' ? r.value : null;
        setAgentWorkload(get(agents) || []);
        setResTrend(get(resTr) || []);
        setFrtTrend(get(frtTr) || []);
      } else if (tab === 'sla') {
        const sla = await apiFetch(`/reports/sla-compliance?${q}`, token).catch(() => null);
        setSlaCompliance(sla);
      } else if (tab === 'csat') {
        const [csatData, csatTr] = await Promise.allSettled([
          apiFetch(`/reports/csat?${cq}`, token),
          apiFetch(`/reports/csat-trend?${cq}`, token),
        ]);
        const get = r => r.status === 'fulfilled' ? r.value : null;
        setCsat(get(csatData));
        setCsatTrend(get(csatTr) || []);
      } else if (tab === 'changes') {
        const changes = await apiFetch(`/reports/changes-summary?${cq}`, token).catch(() => null);
        setChangesSummary(changes);
      } else if (tab === 'kb') {
        const kb = await apiFetch(`/reports/kb-analytics${clientTenantId ? '?client_tenant_id='+clientTenantId : ''}`, token).catch(() => null);
        setKbAnalytics(kb);
      } else if (tab === 'reduction') {
        const [drv, defl] = await Promise.allSettled([
          apiFetch(`/reports/ticket-drivers?${q}`, token),
          apiFetch(`/reports/deflection?${cq}`, token),
        ]);
        setDrivers(drv.status === 'fulfilled' ? drv.value : null);
        setDeflection(defl.status === 'fulfilled' ? defl.value : null);
      } else if (tab === 'assets') {
        const assets = await apiFetch(`/reports/asset-summary${clientTenantId ? '?client_tenant_id='+clientTenantId : ''}`, token).catch(() => null);
        setAssetSummary(assets);
      }
    } catch(e) { toast.error(e.message); }
    finally {
      setTabLoading(prev => ({ ...prev, [tab]: false }));
      setLoadedTabs(prev => new Set(prev).add(tab));
    }
  }, [buildParams, getDateRange, token]);

  // Re-fetch the active tab whenever filters change; reset the loaded-tabs cache
  // so switching tabs after a filter change re-fetches fresh data.
  useEffect(() => {
    setLoadedTabs(new Set());
  }, [preset, ticketType, startDate, endDate]);

  useEffect(() => {
    if (!loadedTabs.has(activeTab)) fetchTab(activeTab);
  }, [activeTab, loadedTabs, fetchTab]);

  const handleExportCSV = async () => {
    try {
      await downloadFromApi(`${API}/reports/export/csv?${buildParams()}`, token, 'tickets_report.csv');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const [reportMonth, setReportMonth] = useState(() => {
    const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });

  const handleMonthlyPdf = async () => {
    try {
      const q = new URLSearchParams({ month: reportMonth });
      if (clientTenantId) q.append('client_tenant_id', clientTenantId);
      await downloadFromApi(`${API}/reports/monthly-pdf?${q.toString()}`, token, `service_report_${reportMonth}.pdf`);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleExportBillable = async () => {
    try {
      await downloadFromApi(`${API}/reports/billable-time/export/csv?${buildParams()}`, token, 'billable_time.csv');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleExportExcel = async () => {
    try {
      await downloadFromApi(`${API}/reports/export/excel?${buildParams()}`, token, 'tickets_report.xlsx');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const tabs = [
    { key: 'tickets',  label: t('report.tabTickets') },
    { key: 'agents',   label: t('report.tabAgents') },
    { key: 'sla',      label: t('report.tabSla') },
    { key: 'csat',     label: t('report.tabCsat') },
    { key: 'changes',  label: t('report.tabChanges') },
    { key: 'kb',       label: t('report.tabKb') },
    { key: 'assets',   label: t('report.tabAssets') },
    { key: 'reduction', label: t('ticketReduction.tab') },
  ];

  const inp = "border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 focus:outline-none focus:ring-2 focus:ring-indigo-500";

  return (
    <Layout>
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between flex-wrap gap-3">
          <h2 className="text-2xl font-bold text-gray-800 dark:text-white">📊 {t('common.reports')}</h2>
          <div className="flex gap-2 flex-wrap">
            <button onClick={handleExportCSV} className={inp + " hover:bg-gray-50 dark:hover:bg-gray-700 transition cursor-pointer"}>
              {t('report.exportCsv')}
            </button>
            <span className="flex items-center gap-1">
              <input type="month" value={reportMonth} onChange={e => setReportMonth(e.target.value)} className={inp} />
              <button onClick={handleMonthlyPdf} className={inp + " hover:bg-gray-50 dark:hover:bg-gray-700 transition cursor-pointer"}>
                {t('billing.monthlyReport')}
              </button>
            </span>
            <button onClick={handleExportBillable} className={inp + " hover:bg-gray-50 dark:hover:bg-gray-700 transition cursor-pointer"}>
              {t('billing.export')}
            </button>
            <button onClick={handleExportExcel} className={inp + " hover:bg-gray-50 dark:hover:bg-gray-700 transition cursor-pointer"}>
              {t('report.exportExcel')}
            </button>
          </div>
        </div>

        {/* MSP Client Selector */}
        {isMSP && clients.length > 0 && (
          <div className="flex items-center gap-3 mb-3 p-3 bg-indigo-50 dark:bg-indigo-900/20 rounded-xl border border-indigo-100 dark:border-indigo-800">
            <span className="text-sm font-medium text-indigo-700 dark:text-indigo-300 whitespace-nowrap">🏢 Client:</span>
            <select
              value={clientTenantId}
              onChange={e => { setClientTenantId(e.target.value); setLoadedTabs(new Set()); }}
              className="flex-1 border border-indigo-200 dark:border-indigo-700 rounded-lg px-3 py-1.5 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="">{t('report.myOrg')}</option>
              {clients.map(c => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            {clientTenantId && (
              <button onClick={() => { setClientTenantId(''); setLoadedTabs(new Set()); }}
                className="text-xs text-indigo-500 hover:text-indigo-700 whitespace-nowrap">
                {t('report.clearFilter')}
              </button>
            )}
          </div>
        )}
        {/* Filters */}
        <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-100 dark:border-gray-700 p-4 flex items-center gap-3 flex-wrap">
          {/* Date presets */}
          <div className="flex gap-1 flex-wrap">
            {DATE_PRESETS.map(p => (
              <button key={p.label} onClick={() => setPreset(p.label)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${preset === p.label ? 'bg-indigo-600 text-white' : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-600'}`}>
                {p.label}
              </button>
            ))}
          </div>
          {(DATE_PRESETS.find(p => p.label === preset || p.key === preset)?.days === -1) && (
            <div className="flex items-center gap-2">
              <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} className={inp} />
              <span className="text-gray-400 text-sm">to</span>
              <input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} className={inp} />
            </div>
          )}
          {/* Ticket type filter */}
          <select value={ticketType} onChange={e => setTicketType(e.target.value)} className={inp}>
            <option value="">{t('report.allTypes')}</option>
            <option value="incident">{t('report.incidents')}</option>
            <option value="service_request">{t('report.serviceRequests')}</option>
            <option value="change">{t('report.changes')}</option>
          </select>
          {tabLoading[activeTab] && <span className="text-xs text-indigo-500 animate-pulse">Loading...</span>}
        </div>

        {/* KPI row */}
        {summary && (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
            {kpiCard('🎫', t('report.totalTickets'), summary.total, null, 'indigo')}
            {kpiCard('🔓', t('report.open'), summary.open, null, 'blue')}
            {kpiCard('⚠️', t('report.overdue'), summary.overdue, null, 'red')}
            {kpiCard('✅', t('report.resolvedToday'), summary.resolved_today, null, 'green')}
            {kpiCard('⏱️', t('report.avgResolution'), summary.avg_resolution_hours ? `${summary.avg_resolution_hours}h` : '—', t('report.timeToResolve'), 'teal')}
            {kpiCard('⚡', t('report.avgFirstReply'), summary.avg_first_response_hours ? `${summary.avg_first_response_hours}h` : '—', t('report.firstResponseTime'), 'amber')}
          </div>
        )}

        {/* Tab nav */}
        <div className="flex gap-1 border-b border-gray-200 dark:border-gray-700 overflow-x-auto">
          {tabs.map(tab => (
            <button key={tab.key} onClick={() => setActiveTab(tab.key)}
                    className={`px-4 py-2.5 text-sm font-medium whitespace-nowrap transition rounded-t-lg ${activeTab === tab.key ? 'bg-white dark:bg-gray-800 border border-b-white dark:border-b-gray-800 border-gray-200 dark:border-gray-700 text-indigo-600 dark:text-indigo-400' : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'}`}>
              {tab.label}
            </button>
          ))}
        </div>

        {/* ── TICKETS TAB ── */}
        {activeTab === 'tickets' && (
          <div className="space-y-5">
            {/* Daily trend + Category */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <ChartCard title={t('report.chartTicketsDaily')} height={260}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={daily}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={d => d.slice(5)} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Line type="monotone" dataKey="count" stroke="#6366f1" strokeWidth={2} dot={false} name={t('report.ticketsLabel')} />
                  </LineChart>
                </ResponsiveContainer>
              </ChartCard>
              <ChartCard title={t('report.chartCategoryFocus')} height={320}>
                {byCategory.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-sm text-gray-400">{t('report.noCategoryData')}</div>
                ) : (
                  <div className="h-full overflow-y-auto">
                    {byCategory[0] && (
                      <div className="mb-3 p-2.5 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg">
                        <p className="text-xs font-semibold text-red-700 dark:text-red-400">
                          {t('report.needsMostFocus')} <span className="font-bold">{byCategory[0].category}</span>
                        </p>
                        <p className="text-xs text-red-500 dark:text-red-400 mt-0.5">
                          {byCategory[0].count} {t('report.colTotal').toLowerCase()} · {byCategory[0].overdue} {t('report.overdue')} · {byCategory[0].critical} {t('report.critical')}
                          {byCategory[0].avg_resolution_hours != null && ` · avg ${byCategory[0].avg_resolution_hours}h ${t('report.avgToResolve')}`}
                        </p>
                      </div>
                    )}
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="text-left text-gray-400 border-b border-gray-100 dark:border-gray-700">
                          <th className="pb-1.5 font-medium">{t('report.colCategory')}</th>
                          <th className="pb-1.5 font-medium text-right">{t('report.colTotal')}</th>
                          <th className="pb-1.5 font-medium text-right">{t('report.colOpen')}</th>
                          <th className="pb-1.5 font-medium text-right">{t('report.colOverdue')}</th>
                          <th className="pb-1.5 font-medium text-right">{t('report.colAvgRes')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {byCategory.slice(0, 10).map((c, i) => (
                          <tr key={c.category} className={`border-b border-gray-50 dark:border-gray-700/50 ${i===0 ? 'bg-red-50/50 dark:bg-red-900/10' : ''}`}>
                            <td className="py-1.5 text-gray-700 dark:text-gray-300 font-medium">{t(`report.cat${(c.category||'').replace(/[^a-zA-Z]/g,'')}`) || c.category}</td>
                            <td className="py-1.5 text-right text-gray-600 dark:text-gray-300">{c.count}</td>
                            <td className="py-1.5 text-right text-blue-600 dark:text-blue-400">{c.open}</td>
                            <td className={`py-1.5 text-right font-medium ${c.overdue > 0 ? 'text-red-600 dark:text-red-400' : 'text-gray-400'}`}>{c.overdue}</td>
                            <td className="py-1.5 text-right text-gray-500 dark:text-gray-400">{c.avg_resolution_hours != null ? `${c.avg_resolution_hours}h` : '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </ChartCard>
            </div>

            {/* Priority + Status */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <ChartCard title={t('report.chartByPriority')} height={220}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={byPriority}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis dataKey="priority" tickFormatter={p => t(`report.priority${p.charAt(0).toUpperCase()+p.slice(1)}`) || p} tick={{ fontSize: 12 }} />
                    <YAxis tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Bar dataKey="count" radius={[4,4,0,0]} name={t('report.ticketsLabel')}>
                      {byPriority.map((_, i) => <Cell key={i} fill={['#22c55e','#f59e0b','#ef4444','#7c3aed'][i] || '#6366f1'} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
              <ChartCard title={t('report.chartByStatus')} height={220}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={byStatus} dataKey="count" nameKey="status" outerRadius={80} label={({ status, percent }) => `${t(`report.status${(status||"").split("_").map(w=>w.charAt(0).toUpperCase()+w.slice(1)).join("")}`) || status} ${(percent*100).toFixed(0)}%`}>
                      {byStatus.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </ChartCard>
            </div>

            {/* Aging */}
            <ChartCard title={t('report.chartAgingTitle')} height={220}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={aging}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis dataKey="bucket" tickFormatter={b => { const bucketMap = {'<1 day':t('report.bucketLt1'),'1-3 days':t('report.bucket13'),'3-7 days':t('report.bucket37'),'7-30 days':t('report.bucket730'),'>30 days':t('report.bucketGt30')}; return bucketMap[b] || b; }} tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="count" radius={[4,4,0,0]} name={t('report.openTicketsLabel')}>
                    {aging.map((_, i) => <Cell key={i} fill={['#22c55e','#6366f1','#f59e0b','#f97316','#ef4444'][i] || '#6366f1'} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>
          </div>
        )}

        {/* ── AGENTS TAB ── */}
        {activeTab === 'agents' && (
          <div className="space-y-5">
            {/* Resolution + FRT trends */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <ChartCard title={t('report.chartResolution')} height={260}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={resTrend}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={d => d.slice(5)} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Line type="monotone" dataKey="avg_hours" stroke="#22c55e" strokeWidth={2} dot={false} name={t('report.avgHours')} />
                  </LineChart>
                </ResponsiveContainer>
              </ChartCard>
              <ChartCard title={t('report.chartFirstResponseTrend')} height={260}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={frtTrend}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={d => d.slice(5)} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Line type="monotone" dataKey="avg_hours" stroke="#f59e0b" strokeWidth={2} dot={false} name={t('report.avgHours')} />
                  </LineChart>
                </ResponsiveContainer>
              </ChartCard>
            </div>

            {/* Agent workload table */}
            <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-100 dark:border-gray-700 overflow-hidden">
              <div className="p-5 border-b border-gray-100 dark:border-gray-700">
                <h4 className="text-sm font-semibold text-gray-700 dark:text-gray-300">{t('report.agentWorkload')}</h4>
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
                  <thead className="bg-gray-50 dark:bg-gray-700">
                    <tr>
                      {[t('report.colAgent'),t('report.colAssigned'),t('report.colResolved'),t('report.colResRate'),t('report.colHoursLogged')].map(h => (
                        <th key={h} className="px-5 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
                    {agentWorkload.length === 0 && (
                      <tr><td colSpan={5} className="px-5 py-8 text-center text-gray-400 text-sm">No agent data</td></tr>
                    )}
                    {agentWorkload.map((a, i) => {
                      const rate = a.assigned > 0 ? Math.round((a.resolved / a.assigned) * 100) : 0;
                      return (
                        <tr key={i} className="hover:bg-gray-50 dark:hover:bg-gray-700">
                          <td className="px-5 py-4 text-sm font-medium text-gray-800 dark:text-white">{a.agent_name}</td>
                          <td className="px-5 py-4 text-sm text-gray-600 dark:text-gray-300">{a.assigned}</td>
                          <td className="px-5 py-4 text-sm text-gray-600 dark:text-gray-300">{a.resolved}</td>
                          <td className="px-5 py-4">
                            <div className="flex items-center gap-2">
                              <div className="flex-1 bg-gray-200 dark:bg-gray-600 rounded-full h-1.5">
                                <div className="bg-indigo-500 h-1.5 rounded-full" style={{width: `${rate}%`}} />
                              </div>
                              <span className="text-xs text-gray-500">{rate}%</span>
                            </div>
                          </td>
                          <td className="px-5 py-4 text-sm text-gray-600 dark:text-gray-300">{a.total_hours}h</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ── SLA TAB ── */}
        {activeTab === 'sla' && slaCompliance && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {kpiCard('✅', t('report.slaCompliance'), `${slaCompliance.compliance_percent}%`, `${slaCompliance.on_time} / ${slaCompliance.total_resolved} ${t('report.resolvedWithinSla')}`, slaCompliance.compliance_percent >= 90 ? 'green' : slaCompliance.compliance_percent >= 70 ? 'amber' : 'red')}
              {kpiCard('📋', t('report.slaTotal'), slaCompliance.total_resolved, t('report.inSelectedPeriod'), 'indigo')}
              {kpiCard('⏰', t('report.slaOnTime'), slaCompliance.on_time, t('report.resolvedWithinSla'), 'teal')}
            </div>
            <ChartCard title={t('report.chartSlaGauge')} height={220}>
              <ResponsiveContainer width="100%" height="100%">
                <RadialBarChart innerRadius="60%" outerRadius="80%" data={[{ name: 'Compliance', value: slaCompliance.compliance_percent, fill: slaCompliance.compliance_percent >= 90 ? '#22c55e' : slaCompliance.compliance_percent >= 70 ? '#f59e0b' : '#ef4444' }]} startAngle={180} endAngle={0}>
                  <RadialBar dataKey="value" cornerRadius={10} background />
                  <text x="50%" y="55%" textAnchor="middle" dominantBaseline="middle" className="text-3xl font-bold" fill={slaCompliance.compliance_percent >= 90 ? '#22c55e' : '#ef4444'} fontSize={36}>
                    {slaCompliance.compliance_percent}%
                  </text>
                  <text x="50%" y="68%" textAnchor="middle" fill="#9ca3af" fontSize={14}>{t('report.slaCompliance')}</text>
                </RadialBarChart>
              </ResponsiveContainer>
            </ChartCard>
          </div>
        )}

        {/* ── CSAT TAB ── */}
        {activeTab === 'csat' && (
          <div className="space-y-5">
            {csat && (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {kpiCard('⭐', t('report.avgCsat'), csat.avg_rating ? `${csat.avg_rating}/5` : '—', `${csat.total_responses} ${t('report.responses')}`, 'amber')}
                {kpiCard('😊', t('report.satisfactionRate'), csat.satisfaction_rate ? `${csat.satisfaction_rate}%` : '—', t('report.rated4or5'), 'green')}
                {kpiCard('📋', t('report.totalResponses'), csat.total_responses, null, 'indigo')}
                {kpiCard('😞', t('report.negativeRatings'), csat.negative_count || 0, t('report.rated1or2'), 'red')}
              </div>
            )}
            {csatTrend.length > 0 && (
              <ChartCard title={t('report.csatScoreTrend')} height={260}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={csatTrend}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={d => d.slice(5)} />
                    <YAxis domain={[0, 5]} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Line type="monotone" dataKey="avg_rating" stroke="#f59e0b" strokeWidth={2} dot={{ r: 3 }} name={t('report.avgRating')} />
                  </LineChart>
                </ResponsiveContainer>
              </ChartCard>
            )}
            {(!csat || csat.total_responses === 0) && (
              <div className="bg-white dark:bg-gray-800 rounded-xl p-12 text-center border border-gray-100 dark:border-gray-700">
                <p className="text-4xl mb-3">⭐</p>
                <p className="text-gray-400">{t('report.noCsatYet')}</p>
              </div>
            )}
          </div>
        )}

        {/* ── CHANGES TAB ── */}
        {activeTab === 'changes' && changesSummary && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {kpiCard('🔄', t('report.totalChanges'), changesSummary.total, null, 'indigo')}
              {kpiCard('⏳', t('report.openChanges'), changesSummary.open, t('report.pendingOrApproved'), 'amber')}
              {kpiCard('✅', t('report.implemented'), changesSummary.implemented, null, 'green')}
              {kpiCard('❌', t('report.rejected'), changesSummary.rejected, null, 'red')}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <ChartCard title={t('report.chartByStatus2')} height={220}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={Object.entries(changesSummary.by_status || {}).map(([k,v]) => ({name:k,value:v}))} dataKey="value" nameKey="name" outerRadius={80} label={({name,percent})=>`${t(`report.changeStatus${name.split('_').map(w=>w.charAt(0).toUpperCase()+w.slice(1)).join('')}`) || t(`report.status${name.charAt(0).toUpperCase()+name.replace(/_/g,'').slice(1)}`) || name} ${(percent*100).toFixed(0)}%`}>
                      {Object.keys(changesSummary.by_status || {}).map((_,i) => <Cell key={i} fill={COLORS[i%COLORS.length]} />)}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </ChartCard>
              <ChartCard title={t('report.chartByRisk')} height={220}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={Object.entries(changesSummary.by_risk || {}).map(([k,v]) => ({risk:k,count:v}))}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis dataKey="risk" tickFormatter={r => t(`report.changeRisk${r.charAt(0).toUpperCase()+r.slice(1)}`) || r} tick={{ fontSize: 12 }} />
                    <YAxis tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Bar dataKey="count" radius={[4,4,0,0]} name={t('report.changesLabel')}>
                      {Object.keys(changesSummary.by_risk || {}).map((_,i) => <Cell key={i} fill={['#22c55e','#f59e0b','#ef4444','#7c3aed'][i]||'#6366f1'} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
            </div>
            {changesSummary.daily?.length > 0 && (
              <ChartCard title={t('report.chartChangesDaily')} height={220}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={changesSummary.daily}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={d => d.slice(5)} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Line type="monotone" dataKey="count" stroke="#8b5cf6" strokeWidth={2} dot={false} name={t('report.changesLabel')} />
                  </LineChart>
                </ResponsiveContainer>
              </ChartCard>
            )}
          </div>
        )}

        {/* ── KB TAB ── */}
        {/* ── TICKET REDUCTION TAB ── */}
        {activeTab === 'reduction' && (
          <div className="space-y-5">
            {!drivers && !tabLoading.reduction && (
              <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-100 dark:border-gray-700 p-8 text-center text-sm text-gray-400">
                {t('ticketReduction.noData')}
              </div>
            )}
            {drivers && (<>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {kpiCard('🎫', t('ticketReduction.kpiTickets'), drivers.total,
                  drivers.change_pct === null ? t('ticketReduction.kpiNoPrev')
                    : t('ticketReduction.kpiVsPrev').replace('{pct}', `${drivers.change_pct > 0 ? '+' : ''}${drivers.change_pct}`).replace('{days}', drivers.period.days),
                  drivers.change_pct !== null && drivers.change_pct > 0 ? 'red' : 'green')}
                {kpiCard('👤', t('ticketReduction.kpiPerRequester'), drivers.tickets_per_requester,
                  t('ticketReduction.kpiActiveRequesters').replace('{n}', drivers.active_requesters), 'indigo')}
                {kpiCard('🔁', t('ticketReduction.kpiRepeat'), drivers.repeat_issue_share === null ? '—' : `${drivers.repeat_issue_share}%`,
                  t('ticketReduction.kpiRepeatSub'), 'amber')}
                {kpiCard('📚', t('ticketReduction.kpiDeflection'), deflection?.deflection_rate == null ? '—' : `${deflection.deflection_rate}%`,
                  deflection ? t('ticketReduction.kpiDeflectionSub')
                    .replace('{kb}', deflection.solved_by_article).replace('{ws}', deflection.solved_by_workaround ?? 0)
                    .replace('{shown}', deflection.sessions_with_suggestions)
                  : t('ticketReduction.kpiNoKb'), 'teal')}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <ChartCard title={t('ticketReduction.chartDrivers')} height={320}>
                  {drivers.by_category.length === 0 ? (
                    <div className="h-full flex items-center justify-center text-sm text-gray-400">{t('ticketReduction.noTickets')}</div>
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={drivers.by_category} layout="vertical">
                        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                        <XAxis type="number" tick={{ fontSize: 11 }} allowDecimals={false} />
                        <YAxis dataKey="category" type="category" tick={{ fontSize: 11 }} width={100} />
                        <Tooltip />
                        <Bar dataKey="count" fill="#6366f1" radius={[0,4,4,0]} name={t('ticketReduction.seriesTickets')} />
                        <Bar dataKey="previous_count" fill="#c7d2fe" radius={[0,4,4,0]} name={t('ticketReduction.seriesPrevious')} />
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </ChartCard>
                <ChartCard title={t('ticketReduction.chartWeekly')} height={320}>
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={drivers.weekly}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis dataKey="week" tick={{ fontSize: 11 }} tickFormatter={d => d.slice(5)} />
                      <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                      <Tooltip />
                      <Line type="monotone" dataKey="count" stroke="#6366f1" strokeWidth={2} name={t('ticketReduction.seriesTickets')} />
                    </LineChart>
                  </ResponsiveContainer>
                </ChartCard>
              </div>

              <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-100 dark:border-gray-700 p-5">
                <h4 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">{t('ticketReduction.categoryDetail')}</h4>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead><tr className="text-left text-xs text-gray-400 uppercase">
                      <th className="py-2 pr-4">{t('ticketReduction.colCategory')}</th><th className="py-2 pr-4">{t('ticketReduction.colTickets')}</th><th className="py-2 pr-4">{t('ticketReduction.colShare')}</th>
                      <th className="py-2 pr-4">{t('ticketReduction.colPrevious')}</th><th className="py-2">{t('ticketReduction.colChange')}</th>
                    </tr></thead>
                    <tbody>
                      {drivers.by_category.map(c => (
                        <tr key={c.category} className="border-t border-gray-100 dark:border-gray-700 text-gray-700 dark:text-gray-300">
                          <td className="py-2 pr-4">{c.category}</td>
                          <td className="py-2 pr-4 font-medium">{c.count}</td>
                          <td className="py-2 pr-4">{c.share_pct}%</td>
                          <td className="py-2 pr-4">{c.previous_count}</td>
                          <td className="py-2">
                            {c.change_pct === null ? <span className="text-gray-400">{t('ticketReduction.statusNew')}</span> : `${c.change_pct > 0 ? '+' : ''}${c.change_pct}%`}
                            {c.growing && <span className="ml-2 text-xs px-2 py-0.5 rounded-full bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400">{t('ticketReduction.badgeGrowing')}</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-100 dark:border-gray-700 p-5">
                  <h4 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">{t('ticketReduction.topRequesters')}</h4>
                  {drivers.by_requester.length === 0 ? <p className="text-sm text-gray-400">{t('ticketReduction.noDataShort')}</p> : drivers.by_requester.map((q, i) => (
                    <div key={i} className="flex justify-between text-sm py-1 text-gray-700 dark:text-gray-300">
                      <span>{q.name}</span><span className="font-medium">{q.count}</span>
                    </div>
                  ))}
                </div>
                <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-100 dark:border-gray-700 p-5">
                  <h4 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">{t('ticketReduction.topAssets')}</h4>
                  {drivers.by_asset.length === 0 ? <p className="text-sm text-gray-400">{t('ticketReduction.noAssets')}</p> : drivers.by_asset.map((a, i) => (
                    <div key={i} className="flex justify-between text-sm py-1 text-gray-700 dark:text-gray-300">
                      <span>{a.name}</span><span className="font-medium">{a.count}</span>
                    </div>
                  ))}
                </div>
                <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-100 dark:border-gray-700 p-5">
                  <h4 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">{t('ticketReduction.byChannel')}</h4>
                  {drivers.by_source.length === 0 ? <p className="text-sm text-gray-400">{t('ticketReduction.noDataShort')}</p> : drivers.by_source.map(s => (
                    <div key={s.source} className="flex justify-between text-sm py-1 text-gray-700 dark:text-gray-300">
                      <span className="capitalize">{s.source}</span><span className="font-medium">{s.count}</span>
                    </div>
                  ))}
                </div>
                <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-100 dark:border-gray-700 p-5">
                  <h4 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1">{t('ticketReduction.repeatedTitle')}</h4>
                  <p className="text-xs text-gray-400 mb-3">{t('ticketReduction.repeatedHint')}</p>
                  {drivers.repeated_subjects.length === 0 ? <p className="text-sm text-gray-400">{t('ticketReduction.noRepeated')}</p> : drivers.repeated_subjects.map((s, i) => (
                    <div key={i} className="flex justify-between text-sm py-1 text-gray-700 dark:text-gray-300 gap-3">
                      <span className="truncate">{s.title}</span><span className="font-medium">{s.count}x</span>
                    </div>
                  ))}
                </div>
              </div>

              {deflection && deflection.top_articles?.length > 0 && (
                <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-100 dark:border-gray-700 p-5">
                  <h4 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">{t('ticketReduction.kbPrevented')}</h4>
                  {deflection.top_articles.map(a => (
                    <div key={a.article_id} className="flex justify-between text-sm py-1 text-gray-700 dark:text-gray-300">
                      <a href={`/kb/${a.article_id}`} className="text-indigo-600 dark:text-indigo-400 hover:underline">{a.title}</a>
                      <span className="font-medium">{t('ticketReduction.solvedCount').replace('{n}', a.solved)}</span>
                    </div>
                  ))}
                </div>
              )}
            </>)}
          </div>
        )}

        {activeTab === 'kb' && kbAnalytics && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {kpiCard('📚', 'Total Articles', kbAnalytics.total_articles, null, 'indigo')}
              {kpiCard('👁️', t('report.totalViews'), kbAnalytics.total_views, null, 'blue')}
              {kpiCard('👍', t('report.satisfactionKb'), `${kbAnalytics.satisfaction_rate}%`, `${kbAnalytics.total_helpful} ${t('report.helpful')}, ${kbAnalytics.total_not_helpful} ${t('report.notHelpful')}`, 'green')}
              {kpiCard('📁', 'Categories', kbAnalytics.by_category?.length, null, 'teal')}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <ChartCard title={t('report.chartViewsByCategory')} height={220}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={kbAnalytics.by_category} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis type="number" tick={{ fontSize: 11 }} />
                    <YAxis dataKey="category" type="category" tick={{ fontSize: 11 }} width={90} />
                    <Tooltip />
                    <Bar dataKey="views" fill="#6366f1" radius={[0,4,4,0]} name={t('report.viewsLabel')} />
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
              <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-100 dark:border-gray-700 p-5">
                <h4 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-4">{t('report.mostViewedTitle')}</h4>
                <div className="space-y-2">
                  {kbAnalytics.most_viewed?.slice(0,8).map((a,i) => (
                    <div key={a.id} className="flex items-center justify-between text-sm">
                      <span className="text-gray-500 dark:text-gray-400 w-5 text-xs">{i+1}.</span>
                      <span className="text-gray-700 dark:text-gray-300 flex-1 truncate">{a.title}</span>
                      <span className="text-xs text-indigo-500 ml-2">👁️ {a.views}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── ASSETS TAB ── */}
        {activeTab === 'assets' && assetSummary && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {kpiCard('💻', t('report.totalAssets'), assetSummary.total, null, 'indigo')}
              {kpiCard('⚠️', t('report.expiring90d'), assetSummary.expiring_90_days, null, 'amber')}
              {kpiCard('💰', t('report.totalCost'), assetSummary.total_cost ? `$${assetSummary.total_cost.toLocaleString()}` : '$0', null, 'teal')}
              {kpiCard('📊', t('report.assetTypes'), assetSummary.by_type?.length, null, 'blue')}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <ChartCard title={t('report.chartByType')} height={220}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={assetSummary.by_type} dataKey="count" nameKey="type" outerRadius={80} label={({type,percent})=>`${t(`report.asset${(type||"").charAt(0).toUpperCase()+(type||"").slice(1)}`) || type} ${(percent*100).toFixed(0)}%`}>
                      {assetSummary.by_type?.map((_,i) => <Cell key={i} fill={COLORS[i%COLORS.length]} />)}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </ChartCard>
              <ChartCard title={t('report.chartByStatus2')} height={220}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={assetSummary.by_status}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis dataKey="status" tickFormatter={s => t(`report.asset${(s||"").charAt(0).toUpperCase()+(s||"").slice(1)}`) || s} tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="count" radius={[4,4,0,0]} fill="#6366f1" name={t('report.assetsLabel')} />
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
            </div>
            {assetSummary.expiring_soon?.length > 0 && (
              <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl p-5">
                <h4 className="text-sm font-semibold text-red-700 dark:text-red-400 mb-3">{t('report.expiring30daysWarning')}</h4>
                <div className="space-y-1">
                  {assetSummary.expiring_soon.map(a => (
                    <div key={a.id} className="flex items-center justify-between text-sm">
                      <span className="text-red-700 dark:text-red-300">{a.name}</span>
                      <span className="text-xs text-red-500 font-mono">{a.expiry_date}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Layout>
  );
}
