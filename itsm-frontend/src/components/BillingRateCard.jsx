import { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useTranslation } from '../i18n/I18nContext';
import { apiFetch } from '../apiFetch';

export default function BillingRateCard() {
  const { token } = useAuth();
  const { toast } = useToast();
  const { t } = useTranslation();
  const [rate, setRate] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    apiFetch('/admin/billing-rate', token)
      .then(d => {
        setRate(d.default_hourly_rate ?? '');
        setCurrency(d.billing_currency || 'USD');
      })
      .catch(() => {});
  }, [token]);

  const save = async () => {
    setSaving(true);
    try {
      await apiFetch('/admin/billing-rate', token, {
        method: 'PUT',
        body: JSON.stringify({ default_hourly_rate: rate === '' ? null : Number(rate), billing_currency: currency }),
      });
      toast.success(t('billing.saved'));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const field = 'px-2 py-1.5 border border-gray-300 dark:border-gray-600 rounded-lg text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500';
  return (
    <div className="mb-2">
      <h3 className="text-sm font-semibold text-gray-600 dark:text-gray-400 uppercase tracking-wider mb-1">💰 {t('billing.title')}</h3>
      <p className="text-xs text-gray-500 dark:text-gray-400 mb-3">
        {t('billing.desc')}
      </p>
      <div className="flex items-center gap-2">
        <input type="number" min="0" step="0.01" value={rate} onChange={e => setRate(e.target.value)}
               placeholder={t('billing.rate')} className={`${field} w-32`} />
        <input type="text" maxLength={3} value={currency} onChange={e => setCurrency(e.target.value.toUpperCase())}
               className={`${field} w-20`} />
        <button onClick={save} disabled={saving}
                className="px-3 py-1.5 bg-indigo-600 text-white rounded-lg text-sm hover:bg-indigo-700 disabled:opacity-50 transition">
          {saving ? '...' : t('billing.save')}
        </button>
      </div>
    </div>
  );
}
