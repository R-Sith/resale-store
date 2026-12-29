import React, { useRef, useState } from 'react';
import { Camera, Plus, RotateCcw, Upload } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiRequest, uploadImageFile } from '../../lib/api';
import { EXPENSE_CATEGORY_LABELS } from '../../shared/i18n';
import type {
  CapitalTransactionType,
  CurrencyCode,
  ExpenseCategory,
  ExpensePaymentMethod,
} from '../../shared/types';
import { CameraCaptureModal, Modal, StatTile } from '../common/UI';
import type { AdminBootstrapData } from './adminTypes';

export function CapitalView({
  data,
  onReload,
}: {
  data: AdminBootstrapData;
  onReload: () => Promise<void>;
}) {
  const { t, money, pushToast } = useApp();
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<CapitalTransactionType>('additional_capital');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('USD');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [investorName, setInvestorName] = useState('');
  const [description, setDescription] = useState('');
  const [reference, setReference] = useState('');
  const [saving, setSaving] = useState(false);

  const [reverseId, setReverseId] = useState<string | null>(null);
  const [reverseReason, setReverseReason] = useState('');

  const cap = data.summary.capital;

  const typeLabel = (tp: CapitalTransactionType) => {
    switch (tp) {
      case 'initial_capital': return t('capInitial');
      case 'owner_investment': return t('capOwner');
      case 'additional_capital': return t('capAdditional');
      case 'partner_investment': return t('capPartner');
      case 'capital_withdrawal': return t('capWithdrawal');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/api/admin/capital', {
        method: 'POST',
        body: JSON.stringify({
          type,
          amount: Number(amount),
          currency,
          date,
          investorName: investorName || undefined,
          description,
          reference: reference || undefined,
        }),
      });
      await onReload();
      setOpen(false);
      setAmount('');
      setDescription('');
      setInvestorName('');
      setReference('');
      pushToast(t('successSaved'), 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : t('errorGeneric'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleReverse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reverseId) return;
    setSaving(true);
    try {
      await apiRequest(`/api/admin/capital/${reverseId}/reverse`, {
        method: 'POST',
        body: JSON.stringify({ reason: reverseReason }),
      });
      await onReload();
      setReverseId(null);
      setReverseReason('');
      pushToast(t('successSaved'), 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : t('errorGeneric'), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">{t('capitalTitle')}</h2>
          <p className="text-xs text-[var(--text-secondary)]">{t('capitalSubtitle')}</p>
        </div>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-black text-xs font-semibold cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          {t('addCapital')}
        </button>
      </div>

      {cap && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <StatTile label={t('initialCapital')} value={money(cap.totalInitialCapital)} />
          <StatTile label={t('additionalInvestment')} value={money(cap.totalAdditionalInvestment)} />
          <StatTile label={t('capitalWithdrawals')} value={money(cap.totalWithdrawals)} danger={cap.totalWithdrawals > 0} />
          <StatTile label={t('contributedCapital')} value={money(cap.totalContributedCapital)} accent />
          <StatTile label={t('businessEquity')} value={money(cap.currentBusinessEquity)} accent />
        </div>
      )}

      <div className="overflow-x-auto border border-[var(--border)] rounded-xl bg-[var(--surface)]">
        <table className="w-full text-left text-xs min-w-[700px]">
          <thead className="border-b border-[var(--border)] text-[var(--text-secondary)]">
            <tr>
              <th className="py-3 px-4 font-medium">{t('reference')}</th>
              <th className="py-3 px-3 font-medium">{t('date')}</th>
              <th className="py-3 px-3 font-medium">Type</th>
              <th className="py-3 px-3 font-medium">{t('description')}</th>
              <th className="py-3 px-3 font-medium text-right">{t('amount')}</th>
              <th className="py-3 px-3 font-medium">{t('status')}</th>
              <th className="py-3 px-4 font-medium text-right">{t('actions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {data.capitalTransactions.map((c) => {
              const isOut = c.type === 'capital_withdrawal';
              return (
                <tr key={c.id} className={c.status === 'reversed' ? 'opacity-50 line-through' : ''}>
                  <td className="py-3 px-4 font-mono">{c.reference}</td>
                  <td className="py-3 px-3 font-mono text-[var(--text-secondary)]">{c.date}</td>
                  <td className="py-3 px-3 font-medium">{typeLabel(c.type)}</td>
                  <td className="py-3 px-3 text-[var(--text-secondary)]">{c.description}</td>
                  <td
                    className={`py-3 px-3 font-mono tabular-nums text-right font-semibold ${
                      isOut ? 'text-red-500' : 'text-[#16A34A] dark:text-[#2BFF00]'
                    }`}
                  >
                    {isOut ? `-${money(c.amount)}` : `+${money(c.amount)}`}
                  </td>
                  <td className="py-3 px-3">{c.status === 'active' ? t('active') : t('reversed')}</td>
                  <td className="py-3 px-4 text-right">
                    {c.status === 'active' && (
                      <button
                        type="button"
                        onClick={() => setReverseId(c.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[var(--border)] hover:bg-[var(--surface-subtle)] cursor-pointer no-underline"
                      >
                        <RotateCcw className="h-3 w-3" />
                        {t('reverseEntry')}
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title={t('addCapital')} size="sm">
        <form onSubmit={(e) => void handleCreate(e)} className="space-y-3">
          <select
            value={type}
            onChange={(e) => setType(e.target.value as CapitalTransactionType)}
            className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
          >
            <option value="initial_capital">{t('capInitial')}</option>
            <option value="owner_investment">{t('capOwner')}</option>
            <option value="additional_capital">{t('capAdditional')}</option>
            <option value="partner_investment">{t('capPartner')}</option>
            <option value="capital_withdrawal">{t('capWithdrawal')}</option>
          </select>
          <div className="grid grid-cols-3 gap-2">
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              placeholder={t('amount')}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="col-span-2 px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm font-mono"
            />
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
              className="px-2 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm font-mono"
            >
              <option value="USD">USD</option>
              <option value="KHR">KHR</option>
            </select>
          </div>
          <input
            type="date"
            required
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm font-mono"
          />
          <input
            type="text"
            placeholder="Investor / Owner Name"
            value={investorName}
            onChange={(e) => setInvestorName(e.target.value)}
            className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
          />
          <input
            type="text"
            placeholder={`${t('reference')} (optional)`}
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm font-mono"
          />
          <textarea
            rows={2}
            required
            placeholder={`${t('description')} *`}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
          />
          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 rounded-lg bg-[var(--accent)] text-black text-xs font-semibold cursor-pointer"
          >
            {saving ? t('loading') : t('save')}
          </button>
        </form>
      </Modal>

      <Modal open={Boolean(reverseId)} onClose={() => setReverseId(null)} title={t('reverseEntry')} size="sm">
        <form onSubmit={(e) => void handleReverse(e)} className="space-y-4">
          <p className="text-xs text-[var(--text-secondary)]">{t('reversalPrompt')}</p>
          <input
            type="text"
            required
            minLength={2}
            value={reverseReason}
            onChange={(e) => setReverseReason(e.target.value)}
            placeholder={t('reason')}
            className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
          />
          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 rounded-lg bg-red-600 text-white text-xs font-semibold cursor-pointer"
          >
            {t('confirm')}
          </button>
        </form>
      </Modal>
    </div>
  );
}

export function WorkingCapitalView({
  data,
  onReload,
}: {
  data: AdminBootstrapData;
  onReload: () => Promise<void>;
}) {
  const { t, money, pushToast } = useApp();
  const snap = data.workingCapital;
  const metrics = data.summary.workingCapital;

  const [cashOnHand, setCashOnHand] = useState(String(snap?.cashOnHand ?? 0));
  const [bankBalance, setBankBalance] = useState(String(snap?.bankBalance ?? 0));
  const [accountsReceivable, setAccountsReceivable] = useState(String(snap?.accountsReceivable ?? 0));
  const [accountsPayable, setAccountsPayable] = useState(String(snap?.accountsPayable ?? 0));
  const [shortTermLiabilities, setShortTermLiabilities] = useState(String(snap?.shortTermLiabilities ?? 0));
  const [reservedForExpenses, setReservedForExpenses] = useState(String(snap?.reservedForExpenses ?? 0));
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/api/admin/working-capital', {
        method: 'PUT',
        body: JSON.stringify({
          cashOnHand: Math.max(0, Number(cashOnHand) || 0),
          bankBalance: Math.max(0, Number(bankBalance) || 0),
          accountsReceivable: Math.max(0, Number(accountsReceivable) || 0),
          accountsPayable: Math.max(0, Number(accountsPayable) || 0),
          shortTermLiabilities: Math.max(0, Number(shortTermLiabilities) || 0),
          reservedForExpenses: Math.max(0, Number(reservedForExpenses) || 0),
        }),
      });
      await onReload();
      pushToast(t('successSaved'), 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : t('errorGeneric'), 'error');
    } finally {
      setSaving(false);
    }
  };

  if (!metrics) return null;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-bold">{t('workingCapitalTitle')}</h2>
        <p className="text-xs text-[var(--text-secondary)] font-mono mt-1">{t('workingCapitalFormula')}</p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatTile label={t('kpiWorkingCapital')} value={money(metrics.workingCapital)} accent />
        <StatTile label={t('availableCash')} value={money(metrics.availableCash)} subtext="Cash + Bank" />
        <StatTile label={t('inventoryInvestment')} value={money(metrics.inventoryInvestment)} />
        <StatTile label={t('availableForNewStock')} value={money(metrics.availableForNewStock)} accent />
        <StatTile label={t('currentAssets')} value={money(metrics.currentAssets)} />
        <StatTile label={t('currentLiabilities')} value={money(metrics.currentLiabilities)} danger={metrics.currentLiabilities > 0} />
        <StatTile label={t('reservedForExpenses')} value={money(metrics.reservedForExpenses)} />
        <StatTile label={t('accountsPayable')} value={money(metrics.accountsPayable)} />
      </div>

      <form
        onSubmit={(e) => void handleSave(e)}
        className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-5 space-y-4"
      >
        <h3 className="text-sm font-semibold">{t('updateBalances')} (USD)</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <label className="block space-y-1">
            <span className="text-xs text-[var(--text-secondary)]">{t('cashOnHand')}</span>
            <input
              type="number"
              step="0.01"
              min="0"
              value={cashOnHand}
              onChange={(e) => setCashOnHand(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm font-mono"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[var(--text-secondary)]">{t('bankBalance')}</span>
            <input
              type="number"
              step="0.01"
              min="0"
              value={bankBalance}
              onChange={(e) => setBankBalance(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm font-mono"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[var(--text-secondary)]">{t('accountsReceivable')}</span>
            <input
              type="number"
              step="0.01"
              min="0"
              value={accountsReceivable}
              onChange={(e) => setAccountsReceivable(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm font-mono"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[var(--text-secondary)]">{t('accountsPayable')}</span>
            <input
              type="number"
              step="0.01"
              min="0"
              value={accountsPayable}
              onChange={(e) => setAccountsPayable(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm font-mono"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[var(--text-secondary)]">{t('shortTermLiabilities')}</span>
            <input
              type="number"
              step="0.01"
              min="0"
              value={shortTermLiabilities}
              onChange={(e) => setShortTermLiabilities(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm font-mono"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[var(--text-secondary)]">{t('reservedForExpenses')}</span>
            <input
              type="number"
              step="0.01"
              min="0"
              value={reservedForExpenses}
              onChange={(e) => setReservedForExpenses(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm font-mono"
            />
          </label>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="px-6 py-2.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-black text-xs font-semibold cursor-pointer"
        >
          {saving ? t('loading') : t('save')}
        </button>
      </form>
    </div>
  );
}

export function ExpensesView({
  data,
  onReload,
}: {
  data: AdminBootstrapData;
  onReload: () => Promise<void>;
}) {
  const { lang, t, money, pushToast } = useApp();
  const [open, setOpen] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('USD');
  const [category, setCategory] = useState<ExpenseCategory>('advertising');
  const [paymentMethod, setPaymentMethod] = useState<ExpensePaymentMethod>('cash');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [description, setDescription] = useState('');
  const [receiptUrl, setReceiptUrl] = useState('');
  const [saving, setSaving] = useState(false);

  const [reverseId, setReverseId] = useState<string | null>(null);
  const [reverseReason, setReverseReason] = useState('');

  const handleUploadReceipt = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const url = await uploadImageFile(file);
      setReceiptUrl(url);
      pushToast(t('successSaved'), 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : t('errorGeneric'), 'error');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/api/admin/expenses', {
        method: 'POST',
        body: JSON.stringify({
          name,
          amount: Number(amount),
          currency,
          category,
          paymentMethod,
          date,
          description,
          receiptUrl: receiptUrl || undefined,
        }),
      });
      await onReload();
      setOpen(false);
      setName('');
      setAmount('');
      setDescription('');
      setReceiptUrl('');
      pushToast(t('successSaved'), 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : t('errorGeneric'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleReverse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reverseId) return;
    setSaving(true);
    try {
      await apiRequest(`/api/admin/expenses/${reverseId}/reverse`, {
        method: 'POST',
        body: JSON.stringify({ reason: reverseReason }),
      });
      await onReload();
      setReverseId(null);
      setReverseReason('');
      pushToast(t('successSaved'), 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : t('errorGeneric'), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">{t('navExpenses')}</h2>
          <p className="text-xs text-[var(--text-secondary)] font-mono">
            {t('total')}: {money(data.summary.financial.totalExpenses)}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-black text-xs font-semibold cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          {t('recordExpense')}
        </button>
      </div>

      <div className="overflow-x-auto border border-[var(--border)] rounded-xl bg-[var(--surface)]">
        <table className="w-full text-left text-xs min-w-[720px]">
          <thead className="border-b border-[var(--border)] text-[var(--text-secondary)]">
            <tr>
              <th className="py-3 px-4 font-medium">{t('date')}</th>
              <th className="py-3 px-3 font-medium">{t('expenseName')}</th>
              <th className="py-3 px-3 font-medium">{t('category')}</th>
              <th className="py-3 px-3 font-medium">{t('paymentMethod')}</th>
              <th className="py-3 px-3 font-medium text-right">{t('amount')}</th>
              <th className="py-3 px-3 font-medium">{t('employee')}</th>
              <th className="py-3 px-4 font-medium text-right">{t('actions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {data.expenses.map((exp) => (
              <tr key={exp.id} className={exp.status === 'reversed' ? 'opacity-50 line-through' : ''}>
                <td className="py-3 px-4 font-mono text-[var(--text-secondary)]">{exp.date}</td>
                <td className="py-3 px-3 font-medium">{exp.name}</td>
                <td className="py-3 px-3 text-[var(--text-secondary)]">
                  {EXPENSE_CATEGORY_LABELS[exp.category]?.[lang] || exp.category}
                </td>
                <td className="py-3 px-3 text-[var(--text-secondary)]">{exp.paymentMethod}</td>
                <td className="py-3 px-3 font-mono tabular-nums text-right font-semibold">{money(exp.amount)}</td>
                <td className="py-3 px-3 text-[var(--text-secondary)]">{exp.actorName}</td>
                <td className="py-3 px-4 text-right">
                  {exp.status === 'active' && (
                    <button
                      type="button"
                      onClick={() => setReverseId(exp.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[var(--border)] hover:bg-[var(--surface-subtle)] cursor-pointer no-underline"
                    >
                      <RotateCcw className="h-3 w-3" />
                      {t('reverseEntry')}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title={t('recordExpense')} size="sm">
        <form onSubmit={(e) => void handleCreate(e)} className="space-y-3">
          <input
            type="text"
            required
            placeholder={`${t('expenseName')} *`}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
          />
          <div className="grid grid-cols-3 gap-2">
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              placeholder={t('amount')}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="col-span-2 px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm font-mono"
            />
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
              className="px-2 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm font-mono"
            >
              <option value="USD">USD</option>
              <option value="KHR">KHR</option>
            </select>
          </div>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
            className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
          >
            {Object.entries(EXPENSE_CATEGORY_LABELS).map(([k, labels]) => (
              <option key={k} value={k}>{labels[lang]}</option>
            ))}
          </select>
          <div className="grid grid-cols-2 gap-2">
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as ExpensePaymentMethod)}
              className="px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
            >
              <option value="cash">Cash</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="card">Card</option>
              <option value="mobile_pay">Mobile Pay</option>
            </select>
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm font-mono"
            />
          </div>
          <textarea
            rows={2}
            placeholder={t('description')}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
          />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--border)] text-xs cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              {t('uploadPhoto')}
            </button>
            <button
              type="button"
              onClick={() => setCameraOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--border)] text-xs cursor-pointer"
            >
              <Camera className="h-3.5 w-3.5" />
              {t('takePhoto')}
            </button>
            {receiptUrl && <span className="text-xs text-[#16A34A] dark:text-[#2BFF00]">Receipt ready</span>}
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => void handleUploadReceipt(e)} />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 rounded-lg bg-[var(--accent)] text-black text-xs font-semibold cursor-pointer"
          >
            {saving ? t('loading') : t('save')}
          </button>
        </form>
      </Modal>

      <Modal open={Boolean(reverseId)} onClose={() => setReverseId(null)} title={t('reverseEntry')} size="sm">
        <form onSubmit={(e) => void handleReverse(e)} className="space-y-4">
          <p className="text-xs text-[var(--text-secondary)]">{t('reversalPrompt')}</p>
          <input
            type="text"
            required
            minLength={2}
            value={reverseReason}
            onChange={(e) => setReverseReason(e.target.value)}
            placeholder={t('reason')}
            className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
          />
          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 rounded-lg bg-red-600 text-white text-xs font-semibold cursor-pointer"
          >
            {t('confirm')}
          </button>
        </form>
      </Modal>

      <CameraCaptureModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCaptured={(url) => setReceiptUrl(url)}
      />
    </div>
  );
}
