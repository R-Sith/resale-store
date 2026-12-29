import React, { useRef, useState } from 'react';
import { Plus, Upload } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiRequest, uploadImageFile } from '../../lib/api';
import type { CurrencyCode, PaymentStatus } from '../../shared/types';
import { Modal } from '../common/UI';
import type { AdminBootstrapData } from './adminTypes';

export function PurchasesView({
  data,
  onReload,
}: {
  data: AdminBootstrapData;
  onReload: () => Promise<void>;
}) {
  const { t, money, pushToast } = useApp();
  const [supOpen, setSupOpen] = useState(false);
  const [purOpen, setPurOpen] = useState(false);

  // Supplier form
  const [supName, setSupName] = useState('');
  const [supContact, setSupContact] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supAddress, setSupAddress] = useState('');

  // Purchase form
  const [supplierId, setSupplierId] = useState(data.suppliers[0]?.id || '');
  const [productId, setProductId] = useState(data.products[0]?.id || '');
  const [quantity, setQuantity] = useState('1');
  const [unitCost, setUnitCost] = useState('');
  const [shippingCost, setShippingCost] = useState('0');
  const [otherCost, setOtherCost] = useState('0');
  const [currency, setCurrency] = useState<CurrencyCode>('USD');
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('paid');
  const [purchaseDate, setPurchaseDate] = useState(new Date().toISOString().slice(0, 10));
  const [invoiceAttachment, setInvoiceAttachment] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const landedPreview = (() => {
    const qty = Math.max(1, Number(quantity) || 1);
    const sub = qty * (Number(unitCost) || 0);
    const total = sub + (Number(shippingCost) || 0) + (Number(otherCost) || 0);
    return { total, perUnit: total / qty };
  })();

  const handleCreateSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/api/admin/suppliers', {
        method: 'POST',
        body: JSON.stringify({
          name: supName,
          contactName: supContact,
          phone: supPhone,
          address: supAddress,
        }),
      });
      await onReload();
      setSupOpen(false);
      setSupName('');
      setSupContact('');
      setSupPhone('');
      setSupAddress('');
      pushToast(t('successSaved'), 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : t('errorGeneric'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCreatePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/api/admin/purchases', {
        method: 'POST',
        body: JSON.stringify({
          supplierId: supplierId || data.suppliers[0]?.id,
          items: [
            {
              productId: productId || data.products[0]?.id,
              quantity: Math.max(1, Math.round(Number(quantity) || 1)),
              unitPurchaseCost: Math.max(0, Number(unitCost) || 0),
            },
          ],
          shippingCost: Math.max(0, Number(shippingCost) || 0),
          otherCost: Math.max(0, Number(otherCost) || 0),
          currency,
          paymentStatus,
          purchaseDate,
          invoiceAttachment: invoiceAttachment || undefined,
          notes,
          confirmImmediately: true,
        }),
      });
      await onReload();
      setPurOpen(false);
      setUnitCost('');
      setShippingCost('0');
      setOtherCost('0');
      setNotes('');
      setInvoiceAttachment('');
      pushToast(t('successSaved'), 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : t('errorGeneric'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleUploadInvoice = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const url = await uploadImageFile(file);
      setInvoiceAttachment(url);
      pushToast(t('successSaved'), 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : t('errorGeneric'), 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">{t('navPurchases')}</h2>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSupOpen(true)}
            className="px-3.5 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs font-medium cursor-pointer"
          >
            + {t('addSupplier')}
          </button>
          <button
            type="button"
            onClick={() => setPurOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-black text-xs font-semibold cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            {t('recordPurchase')}
          </button>
        </div>
      </div>

      {/* Purchase History Table */}
      <div className="overflow-x-auto border border-[var(--border)] rounded-xl bg-[var(--surface)]">
        <table className="w-full text-left text-xs min-w-[700px]">
          <thead className="border-b border-[var(--border)] text-[var(--text-secondary)]">
            <tr>
              <th className="py-3 px-4 font-medium">{t('purchaseNumber')}</th>
              <th className="py-3 px-3 font-medium">{t('date')}</th>
              <th className="py-3 px-3 font-medium">{t('supplier')}</th>
              <th className="py-3 px-3 font-medium">Items</th>
              <th className="py-3 px-3 font-medium text-right">{t('shippingCost')}</th>
              <th className="py-3 px-3 font-medium text-right">{t('total')}</th>
              <th className="py-3 px-4 font-medium">{t('paymentStatus')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {data.purchases.map((p) => (
              <tr key={p.id}>
                <td className="py-3 px-4 font-mono font-semibold">{p.purchaseNumber}</td>
                <td className="py-3 px-3 font-mono text-[var(--text-secondary)]">{p.purchaseDate}</td>
                <td className="py-3 px-3 font-medium">{p.supplierName}</td>
                <td className="py-3 px-3 text-[var(--text-secondary)]">
                  {p.items.map((i) => `${i.productName} ×${i.quantity}`).join(', ')}
                </td>
                <td className="py-3 px-3 font-mono tabular-nums text-right">{money(p.shippingCost + p.otherCost)}</td>
                <td className="py-3 px-3 font-mono tabular-nums text-right font-semibold">{money(p.totalCost)}</td>
                <td className="py-3 px-4">
                  <span className={p.paymentStatus === 'paid' ? 'text-[#16A34A] dark:text-[#2BFF00]' : 'text-amber-500'}>
                    {p.paymentStatus === 'paid' ? t('paid') : p.paymentStatus === 'partial' ? t('partial') : t('unpaid')}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Suppliers Directory */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold">{t('suppliers')}</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {data.suppliers.map((s) => (
            <div key={s.id} className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-4 space-y-1 text-xs">
              <p className="font-semibold text-sm">{s.name}</p>
              <p className="text-[var(--text-secondary)]">{s.contactName}</p>
              <p className="font-mono text-[var(--text-secondary)]">{s.phone}</p>
              <p className="text-[var(--text-secondary)]">{s.address}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Add Supplier Modal */}
      <Modal open={supOpen} onClose={() => setSupOpen(false)} title={t('addSupplier')} size="sm">
        <form onSubmit={(e) => void handleCreateSupplier(e)} className="space-y-3">
          <input
            type="text"
            required
            placeholder={`${t('supplier')} *`}
            value={supName}
            onChange={(e) => setSupName(e.target.value)}
            className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
          />
          <input
            type="text"
            placeholder="Contact Name"
            value={supContact}
            onChange={(e) => setSupContact(e.target.value)}
            className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
          />
          <input
            type="tel"
            placeholder={t('phone')}
            value={supPhone}
            onChange={(e) => setSupPhone(e.target.value)}
            className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
          />
          <input
            type="text"
            placeholder={t('address')}
            value={supAddress}
            onChange={(e) => setSupAddress(e.target.value)}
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

      {/* Record Purchase Modal */}
      <Modal open={purOpen} onClose={() => setPurOpen(false)} title={t('recordPurchase')} size="md">
        <form onSubmit={(e) => void handleCreatePurchase(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs text-[var(--text-secondary)]">{t('supplier')}</span>
              <select
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
              >
                {data.suppliers.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[var(--text-secondary)]">{t('productName')}</span>
              <select
                value={productId}
                onChange={(e) => setProductId(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
              >
                {data.products.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[var(--text-secondary)]">{t('quantity')}</span>
              <input
                type="number"
                min="1"
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm font-mono"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[var(--text-secondary)]">{t('unitCost')} *</span>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={unitCost}
                onChange={(e) => setUnitCost(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm font-mono"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[var(--text-secondary)]">{t('shippingCost')}</span>
              <input
                type="number"
                step="0.01"
                min="0"
                value={shippingCost}
                onChange={(e) => setShippingCost(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm font-mono"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[var(--text-secondary)]">{t('otherCost')}</span>
              <input
                type="number"
                step="0.01"
                min="0"
                value={otherCost}
                onChange={(e) => setOtherCost(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm font-mono"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[var(--text-secondary)]">Currency</span>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm font-mono"
              >
                <option value="USD">USD ($)</option>
                <option value="KHR">KHR (៛)</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[var(--text-secondary)]">{t('paymentStatus')}</span>
              <select
                value={paymentStatus}
                onChange={(e) => setPaymentStatus(e.target.value as PaymentStatus)}
                className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
              >
                <option value="paid">{t('paid')}</option>
                <option value="unpaid">{t('unpaid')}</option>
                <option value="partial">{t('partial')}</option>
              </select>
            </label>
            <label className="block space-y-1 sm:col-span-2">
              <span className="text-xs text-[var(--text-secondary)]">{t('date')}</span>
              <input
                type="date"
                required
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm font-mono"
              />
            </label>
          </div>

          <div className="p-3 rounded-lg bg-[var(--surface-subtle)] border border-[var(--border)] flex justify-between text-xs font-mono">
            <span>{t('landedUnitCost')}: {landedPreview.perUnit.toFixed(2)} {currency}</span>
            <span>{t('total')}: {landedPreview.total.toFixed(2)} {currency}</span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-[var(--border)] text-xs cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              Invoice Attachment
            </button>
            {invoiceAttachment && <span className="text-xs text-[#16A34A] dark:text-[#2BFF00]">Attached</span>}
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => void handleUploadInvoice(e)} />
          </div>

          <input
            type="text"
            placeholder={t('notes')}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
          />

          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-black text-xs font-semibold cursor-pointer"
          >
            {saving ? t('loading') : t('confirmPurchase')}
          </button>
        </form>
      </Modal>
    </div>
  );
}
