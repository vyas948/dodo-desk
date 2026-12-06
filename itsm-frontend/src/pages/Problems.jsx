import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useTranslation } from '../i18n/I18nContext';
import { useToast } from '../contexts/ToastContext';
import { apiFetch } from '../apiFetch';
import Layout from '../components/Layout';
import { formatId } from '../utils/ticketId';

const STATUS_BADGE = {
  open:             'bg-blue-50 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
  in_progress:      'bg-purple-50 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300',
  pending_approval: 'bg-amber-50 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
  resolved:         'bg-green-50 text-green-700 dark:bg-green-900/40 dark:text-green-300',
  closed:           'bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-400',
};
const ALL_STATUSES = ['open', 'in_progress', 'pending_approval', 'resolved', 'closed'];

export default function Problems() {
  const { token } = useAuth();
  const { t } = useTranslation();
  const { toast } = useToast();
  const [problems, setProblems]         = useState([]);
  const [loading, setLoading]           = useState(true);
  const [statusFilter, setStatusFilter] = useState('');
  const [knownErrorOnly, setKnownErrorOnly] = useState(false);
  const [searchTerm, setSearchTerm]     = useState('');
  const [upgradeRequired, setUpgradeRequired] = useState(false);
  const navigate = useNavigate();
  const [suggestions, setSuggestions]   = useState([]);
  const [dismissed, setDismissed]       = useState([]);
  const [creating, setCreating]         = useState(null);
  const [resolveFor, setResolveFor]     = useState(null);
  const [resolveNote, setResolveNote]   = useState('');
  const [resolving, setResolving]       = useState(false);

  const fetchSuggestions = () => {
    if (!token) return;
    apiFetch('/problems/suggestions?days=7&min_tickets=3', token)
      .then(d => setSuggestions(Array.isArray(d) ? d : []))
      .catch(() => setSuggestions([]));
  };
  useEffect(fetchSuggestions, [token]);

  const createProblem = async (s) => {
    setCreating(s.label);
    try {
      const res = await apiFetch('/problems/from-cluster', token, {
        method: 'POST', body: JSON.stringify({ title: s.label, ticket_ids: s.ticket_ids }),
      });
      toast.success(t('ticketReduction.problemCreated').replace('{n}', res.linked));
      navigate(`/tickets/${res.problem_id}`);
    } catch (e) { toast.error(e.message); setCreating(null); }
  };

  const submitResolve = async () => {
    if (!resolveNote.trim()) { toast.error(t('ticketReduction.needNote')); return; }
    setResolving(true);
    try {
      const res = await apiFetch(`/problems/${resolveFor.id}/resolve`, token, {
        method: 'POST', body: JSON.stringify({ resolution_note: resolveNote, close_linked: true }),
      });
      toast.success(t('ticketReduction.problemResolved').replace('{n}', res.resolved_incidents));
      setResolveFor(null); setResolveNote('');
      fetchProblems(); fetchSuggestions();
    } catch (e) { toast.error(e.message); }
    setResolving(false);
  };

  const fetchProblems = () => {
    if (!token) return;
    setLoading(true);
    const params = new URLSearchParams();
    if (statusFilter) params.append('status', statusFilter);
    apiFetch(`/problems?${params}`, token)
      .then(data => { setProblems(Array.isArray(data) ? data : []); setUpgradeRequired(false); })
      .catch(err => {
        if (err.message && err.message.toLowerCase().includes('plan')) {
          setUpgradeRequired(true);
        } else {
          toast.error(err.message);
        }
      })
      .finally(() => setLoading(false));
  };

  useEffect(fetchProblems, [token, statusFilter]);

  const visible = problems
    .filter(p => !knownErrorOnly || p.is_known_error)
    .filter(p => !searchTerm.trim() || p.title.toLowerCase().includes(searchTerm.trim().toLowerCase()));

  return (
    <Layout>
      <div className="max-w-6xl mx-auto">
        <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
          <div>
            <h2 className="text-2xl font-bold text-gray-800 dark:text-white">🔴 {t('common.problems')}</h2>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">
              {t('problems.pageDesc')}
            </p>
          </div>
        </div>

        {upgradeRequired ? (
          <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-100 dark:border-gray-700 p-10 text-center">
            <p className="text-gray-500 dark:text-gray-400 mb-2">{t('problems.upgradeRequired')}</p>
            <Link to="/settings?tab=billing" className="text-indigo-600 dark:text-indigo-400 hover:underline text-sm font-medium">{t('problems.upgradeToPro')}</Link>
          </div>
        ) : (
          <>
            {/* Suggested problems — clusters of similar open incidents */}
            {suggestions.filter(s => !dismissed.includes(s.label)).length > 0 && (
              <div className="mb-5 p-4 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 rounded-xl">
                <h3 className="text-sm font-semibold text-amber-800 dark:text-amber-300 mb-1">{t('ticketReduction.suggestedTitle')}</h3>
                <p className="text-xs text-amber-700 dark:text-amber-400 mb-3">{t('ticketReduction.suggestedHint')}</p>
                <div className="space-y-3">
                  {suggestions.filter(s => !dismissed.includes(s.label)).map(s => (
                    <div key={s.label} className="bg-white dark:bg-gray-800 rounded-lg border border-amber-100 dark:border-amber-800 p-3">
                      <div className="flex items-start justify-between gap-3 flex-wrap">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-gray-800 dark:text-gray-200 truncate">{s.label}</p>
                          <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                            {t('ticketReduction.incidentsCount').replace('{n}', s.count)} · {s.category}{s.asset_name ? ` · ${s.asset_name}` : ''}
                          </p>
                        </div>
                        <div className="flex gap-2">
                          <button onClick={() => createProblem(s)} disabled={creating === s.label}
                                  className="text-xs px-3 py-1.5 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50">
                            {creating === s.label ? t('ticketReduction.creating') : t('ticketReduction.createProblem')}
                          </button>
                          <button onClick={() => setDismissed(d => [...d, s.label])}
                                  className="text-xs px-3 py-1.5 rounded-lg border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700">
                            {t('ticketReduction.dismiss')}
                          </button>
                        </div>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
                        {s.tickets.map(tk => (
                          <Link key={tk.id} to={`/tickets/${tk.id}`} className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline">
                            {formatId(tk.id, 'incident')}
                          </Link>
                        ))}
                        {s.count > s.tickets.length && <span className="text-xs text-gray-400">{t('ticketReduction.moreCount').replace('{n}', s.count - s.tickets.length)}</span>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Filters */}
            <div className="flex gap-3 mb-5 flex-wrap items-center">
              <div className="relative flex-1 min-w-48">
                <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
                <input type="text" value={searchTerm} onChange={e => setSearchTerm(e.target.value)}
                       placeholder={t('problems.searchPlaceholder')}
                       className="w-full pl-9 pr-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500" />
              </div>
              <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
                      className="border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300">
                <option value="">{t('problems.allStatuses')}</option>
                {ALL_STATUSES.map(s => <option key={s} value={s}>{t(`ticket.${s}`)}</option>)}
              </select>
              <label className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300">
                <input type="checkbox" checked={knownErrorOnly} onChange={e => setKnownErrorOnly(e.target.checked)}
                       className="rounded border-gray-300 dark:border-gray-600" />
                🏷️ {t('problems.knownErrorsOnly')}
              </label>
            </div>

            {loading ? (
              <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-100 dark:border-gray-700 p-10 text-center">
                <p className="text-gray-400">{t('common.loading')}</p>
              </div>
            ) : visible.length === 0 ? (
              <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-100 dark:border-gray-700 p-10 text-center">
                <p className="text-gray-400 text-sm">
                  {problems.length === 0
                    ? t('problems.noProblemsYet')
                    : t('problems.noMatch')}
                </p>
              </div>
            ) : (
              <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-100 dark:border-gray-700 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
                    <thead className="bg-gray-50 dark:bg-gray-700">
                      <tr>
                        <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase">{t('problems.colId')}</th>
                        <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase">{t('common.title')}</th>
                        <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase">{t('common.status')}</th>
                        <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase">{t('problems.colKnownError')}</th>
                        <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase">{t('problems.colLinkedIncidents')}</th>
                        <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase">{t('common.assignedTo')}</th>
                        <th className="px-5 py-3"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
                      {visible.map(p => (
                        <tr key={p.id} className="hover:bg-gray-50 dark:hover:bg-gray-700">
                          <td className="px-5 py-4 text-sm font-medium">
                            <Link to={`/tickets/${p.id}`} className="text-indigo-600 dark:text-indigo-400 hover:underline font-mono">{formatId(p.id, 'incident')}</Link>
                          </td>
                          <td className="px-5 py-4 text-sm text-gray-700 dark:text-gray-300 max-w-xs truncate">{p.title}</td>
                          <td className="px-5 py-4">
                            <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_BADGE[p.status] || ''}`}>{t(`ticket.${p.status}`)}</span>
                          </td>
                          <td className="px-5 py-4 text-sm">
                            {p.is_known_error
                              ? <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-amber-50 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">🏷️ {t('problems.colKnownError')}</span>
                              : <span className="text-gray-400">—</span>}
                          </td>
                          <td className="px-5 py-4 text-sm text-gray-600 dark:text-gray-300">{p.linked_incident_count}</td>
                          <td className="px-5 py-4 text-sm text-gray-600 dark:text-gray-300">{p.assigned_to_name || '—'}</td>
                          <td className="px-5 py-4 text-sm text-right">
                            {p.status !== 'resolved' && p.status !== 'closed' && (
                              <button onClick={() => { setResolveFor(p); setResolveNote(''); }}
                                      className="text-xs px-3 py-1.5 rounded-lg border border-green-300 text-green-700 dark:text-green-400 hover:bg-green-50 dark:hover:bg-green-900/20 whitespace-nowrap">
                                {t('ticketReduction.resolveBtn')}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}
      </div>
      {resolveFor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white dark:bg-gray-800 rounded-xl shadow-xl w-full max-w-lg p-6">
            <h3 className="text-lg font-semibold text-gray-800 dark:text-white mb-1">{t('ticketReduction.resolveTitle')}</h3>
            <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
              {t('ticketReduction.resolveIntro').replace('{title}', resolveFor.title).replace('{n}', resolveFor.linked_incident_count)}
            </p>
            <textarea value={resolveNote} onChange={e => setResolveNote(e.target.value)} rows={4}
                      placeholder={t('ticketReduction.resolvePlaceholder')}
                      className="w-full border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500" />
            <div className="flex justify-end gap-2 mt-4">
              <button onClick={() => setResolveFor(null)} className="text-sm px-4 py-2 rounded-lg border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300">{t('ticketReduction.cancel')}</button>
              <button onClick={submitResolve} disabled={resolving}
                      className="text-sm px-4 py-2 rounded-lg bg-green-600 text-white hover:bg-green-700 disabled:opacity-50">
                {resolving ? t('ticketReduction.resolving') : t('ticketReduction.resolveSubmit')}
              </button>
            </div>
          </div>
        </div>
      )}
    </Layout>
  );
}
