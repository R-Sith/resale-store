import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { apiRequest } from '../../lib/api';
import { StatTile } from '../common/UI';
import type { AdminBootstrapData } from './adminTypes';

export function InventoryView({
  data,
  onReload,
}: {
  data: AdminBootstrapData;
  onReload: () => Promise<void>;
}) {
  const { t, money, pushToast } = useApp();
  const [productId, setProductId] = useState(data.products[0]?.id || '');
  const [type, setType] = useState<'manual_add' | 'manual_remove' | 'manual_set' | 'damaged' | 'lost' | 'return_in' | 'transfer'>('manual_add');
  const [quantity, setQuantity] = useState('1');
  const [reason, setReason] = useState('');
  const [location, setLocation] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const selectedProduct = data.products.find((p) => p.id === productId);
  const val = data.summary.inventory;

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!productId) return;
    setSubmitting(true);
    try {
      await apiRequest('/api/admin/stock-adjust', {
        method: 'POST',
        body: JSON.stringify({
          productId,
          type,
          quantity: Math.max(0, Math.round(Number(quantity) || 0)),
          reason: reason.trim(),
          location: location.trim() || undefined,
        }),
      });
      setReason('');
      setLocation('');
      setQuantity('1');
      await onReload();
      pushToast(t('successSaved'), 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : t('errorGeneric'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const moveLabel = (mType: string) => {
    switch (mType) {
      case 'initial': return t('moveInitial');
      case 'purchase_in': return t('movePurchaseIn');
      case 'manual_add': return t('moveManualAdd');
      case 'manual_remove': return t('moveManualRemove');
      case 'manual_set': return t('moveManualSet');
      case 'sale_out': return t('moveSaleOut');
      case 'return_in': return t('moveReturnIn');
      case 'damaged': return t('moveDamaged');
      case 'lost': return t('moveLost');
      case 'transfer': return t('moveTransfer');
      default: return t('moveReversal');
    }
  };

  return (
    <div className="space-y-6">
      <h2 className="text-lg font-bold">{t('navInventory')}</h2>

      {/* Inventory Valuation (Weighted Average Cost) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatTile label={t('kpiTotalStock')} value={String(val.totalQuantity)} />
        <StatTile label={t('kpiInventoryValue')} value={money(val.totalPurchaseValue)} accent />
        <StatTile label={t('potentialSalesVal')} value={money(val.totalPotentialSalesValue)} />
        <StatTile label={t('potentialGrossProfit')} value={money(val.estimatedPotentialGrossProfit)} accent />
        <StatTile label={t('lowStockVal')} value={money(val.lowStockValue)} />
        <StatTile label={t('damagedVal')} value={money(val.damagedValue)} danger={val.damagedValue > 0} />
        <StatTile label={t('lostVal')} value={money(val.lostValue)} danger={val.lostValue > 0} />
        <StatTile label={t('kpiOutOfStock')} value={String(val.outOfStockCount)} danger={val.outOfStockCount > 0} />
      </div>

      {/* Quick Stock Adjustment Form */}
      <form
        onSubmit={(e) => void handleAdjust(e)}
        className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">{t('quickStockAdjust')}</h3>
          {selectedProduct && (
            <span className="text-xs font-mono text-[var(--text-secondary)]">
              Current: <strong className="text-[var(--text-primary)]">{selectedProduct.stockQty}</strong> · WAC {money(selectedProduct.purchasePrice)}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <label className="block space-y-1">
            <span className="text-xs text-[var(--text-secondary)]">{t('productName')}</span>
            <select
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
            >
              {data.products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.stockQty})
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[var(--text-secondary)]">{t('actions')}</span>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as typeof type)}
              className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
            >
              <option value="manual_add">{t('moveManualAdd')}</option>
              <option value="manual_remove">{t('moveManualRemove')}</option>
              <option value="manual_set">{t('moveManualSet')}</option>
              <option value="damaged">{t('moveDamaged')}</option>
              <option value="lost">{t('moveLost')}</option>
              <option value="return_in">{t('moveReturnIn')}</option>
              <option value="transfer">{t('moveTransfer')}</option>
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[var(--text-secondary)]">{t('quantity')}</span>
            <input
              type="number"
              min="0"
              required
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm font-mono"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[var(--text-secondary)]">Location (optional)</span>
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Main Store"
              className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
            />
          </label>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            required
            minLength={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={`${t('reason')} *`}
            className="flex-1 px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
          />
          <button
            type="submit"
            disabled={submitting}
            className="px-6 py-2.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-black text-xs font-semibold cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            {submitting ? t('loading') : t('adjustStock')}
          </button>
        </div>
      </form>

      {/* Immutable Stock Movement History */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold">{t('stockMovements')}</h3>
        <div className="overflow-x-auto border border-[var(--border)] rounded-xl bg-[var(--surface)]">
          <table className="w-full text-left text-xs min-w-[700px]">
            <thead className="border-b border-[var(--border)] text-[var(--text-secondary)]">
              <tr>
                <th className="py-3 px-4 font-medium">{t('date')}</th>
                <th className="py-3 px-3 font-medium">{t('productName')}</th>
                <th className="py-3 px-3 font-medium">{t('actions')}</th>
                <th className="py-3 px-3 font-medium text-right">{t('prevQty')}</th>
                <th className="py-3 px-3 font-medium text-right">{t('deltaQty')}</th>
                <th className="py-3 px-3 font-medium text-right">{t('newQty')}</th>
                <th className="py-3 px-3 font-medium">{t('reason')}</th>
                <th className="py-3 px-4 font-medium">{t('employee')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {data.stockMovements.map((m) => (
                <tr key={m.id}>
                  <td className="py-3 px-4 font-mono text-[var(--text-secondary)] whitespace-nowrap">
                    {m.createdAt.slice(0, 16).replace('T', ' ')}
                  </td>
                  <td className="py-3 px-3 font-medium">{m.productName}</td>
                  <td className="py-3 px-3">{moveLabel(m.type)}</td>
                  <td className="py-3 px-3 font-mono tabular-nums text-right text-[var(--text-secondary)]">{m.previousQty}</td>
                  <td
                    className={`py-3 px-3 font-mono tabular-nums text-right font-semibold ${
                      m.quantityDelta > 0
                        ? 'text-[#16A34A] dark:text-[#2BFF00]'
                        : m.quantityDelta < 0
                          ? 'text-red-500'
                          : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                  </td>
                  <td className="py-3 px-3 font-mono tabular-nums text-right font-medium">{m.newQty}</td>
                  <td className="py-3 px-3 text-[var(--text-secondary)] max-w-[200px] truncate">{m.reason}</td>
                  <td className="py-3 px-4 text-[var(--text-secondary)] whitespace-nowrap">{m.actorName}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
