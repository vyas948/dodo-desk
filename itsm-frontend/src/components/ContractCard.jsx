import { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useTranslation } from '../i18n/I18nContext';
import { apiFetch } from '../apiFetch';

const EMPTY = { monthly_fee: '', included_hours: '', overage_rate: '', start: '', end: '', notes: '' };

export default function ContractCard() {
  const { token } = useAuth();
  const { toast } = useToast();
  const { t } = useTranslation();
  const [form, setForm] = useState(EMPTY);
  const [usage, setUsage] = useState(null);
  const [currency, setCurrency] = useState('USD');
  const [saving, setSaving] = useState(false);

  const apply = (d) => {
    setForm({
      monthly_fee: d.monthly_fee ?? '', included_hours: d.included_hours ?? '', overage_rate: d.overage_rate ?? '',
      start: d.start || '', end: d.end || '', notes: d.notes || '',
    });
    setUsage(d.usage || null);
    setCurrency(d.currency || 'USD');
  };

  useEffect(() => {
    apiFetch('/admin/contract', token).then(apply).catch(() => {});
  }, [token]);

  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }));
  const num = (v) => (v === '' ? null : Number(v));

  const save = async () => {
    setSaving(true);
    try {
      const d = await apiFetch('/admin/contract', token, {
        method: 'PUT',
        body: JSON.stringify({
          monthly_fee: num(form.monthly_fee), included_hours: num(form.included_hours), overage_rate: num(form.overage_rate),
          start: form.start || null, end: form.end || null, notes: form.notes,
        }),
      });
      apply(d);
      toast.success(t('contract.saved'));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const field = 'w-full px-2 py-1.5 border border-gray-300 dark:border-gray-600 rounded-lg text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500';
  const label = 'block text-xs text-gray-500 dark:text-gray-400 mb-1';
  const pct = usage && usage.percent_used != null ? Math.min(usage.percent_used, 100) : null;
  const barColor = usage && usage.percent_used >= 100 ? 'bg-red-500' : usage && usage.percent_used >= 80 ? 'bg-amber-500' : 'bg-emerald-500';

  return (
    <div className="mb-2">
      <h3 className="text-sm font-semibold text-gray-600 dark:text-gray-400 uppercase tracking-wider mb-1">📄 {t('contract.title')}</h3>
      <p className="text-xs text-gray-500 dark:text-gray-400 mb-3">{t('contract.desc')}</p>
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-3">
        <div>
          <label className={label}>{t('contract.fee')} ({currency})</label>
          <input type="number" min="0" step="0.01" value={form.monthly_fee} onChange={set('monthly_fee')} className={field} />
        </div>
        <div>
          <label className={label}>{t('contract.hours')}</label>
          <input type="number" min="0" step="0.25" value={form.included_hours} onChange={set('included_hours')} className={field} />
        </div>
        <div>
          <label className={label}>{t('contract.overage')} ({currency})</label>
          <input type="number" min="0" step="0.01" value={form.overage_rate} onChange={set('overage_rate')} className={field} />
        </div>
        <div>
          <label className={label}>{t('contract.start')}</label>
          <input type="date" value={form.start} onChange={set('start')} className={field} />
        </div>
        <div>
          <label className={label}>{t('contract.end')}</label>
          <input type="date" value={form.end} onChange={set('end')} className={field} />
        </div>
      </div>
      <label className={label}>{t('contract.notes')}</label>
      <textarea rows={2} maxLength={2000} value={form.notes} onChange={set('notes')} className={`${field} mb-3`} />
      <button onClick={save} disabled={saving}
              className="px-3 py-1.5 bg-indigo-600 text-white rounded-lg text-sm hover:bg-indigo-700 disabled:opacity-50 transition">
        {saving ? '...' : t('contract.save')}
      </button>

      {usage && (
        <div className="mt-4 p-3 rounded-lg bg-gray-50 dark:bg-gray-900/40 border border-gray-200 dark:border-gray-700">
          <p className="text-xs font-semibold text-gray-600 dark:text-gray-300 mb-2">{t('contract.thisMonth')} ({usage.month})</p>
          {pct != null && (
            <div className="w-full h-2 bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden mb-2">
              <div className={`h-full ${barColor}`} style={{ width: `${pct}%` }} />
            </div>
          )}
          <p className="text-xs text-gray-600 dark:text-gray-300">
            {usage.included_hours != null
              ? `${usage.used_hours} / ${usage.included_hours} h (${usage.percent_used}%)`
              : `${usage.used_hours} h`}
            {usage.overage_hours > 0 && ` · ${t('contract.overageHours')}: ${usage.overage_hours} h = ${usage.overage_amount.toFixed(2)} ${usage.currency}`}
          </p>
          <p className="text-xs text-gray-600 dark:text-gray-300 mt-1">
            {t('contract.totalDue')}: <span className="font-semibold">{usage.total_due.toFixed(2)} {usage.currency}</span>
          </p>
        </div>
      )}
    </div>
  );
}
