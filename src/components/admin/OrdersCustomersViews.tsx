import React, { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { apiRequest } from '../../lib/api';
import type { Order, OrderStatus } from '../../shared/types';
import { Modal, SafeImage } from '../common/UI';
import type { AdminBootstrapData } from './adminTypes';

export function OrdersView({
  data,
  onReload,
}: {
  data: AdminBootstrapData;
  onReload: () => Promise<void>;
}) {
  const { t, money, pushToast } = useApp();
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [selected, setSelected] = useState<Order | null>(null);
  const [returnReason, setReturnReason] = useState('');
  const [restockOnReturn, setRestockOnReturn] = useState(true);
  const [updating, setUpdating] = useState(false);

  const filtered = useMemo(() => {
    if (statusFilter === 'all') return data.orders;
    return data.orders.filter((o) => o.status === statusFilter);
  }, [data.orders, statusFilter]);

  const statusLabel = (s: OrderStatus) => {
    switch (s) {
      case 'pending': return t('orderPending');
      case 'confirmed': return t('orderConfirmed');
      case 'shipped': return t('orderShipped');
      case 'completed': return t('orderCompleted');
      case 'cancelled': return t('orderCancelled');
      case 'returned': return t('orderReturned');
    }
  };

  const handleTransition = async (orderId: string, nextStatus: OrderStatus) => {
    setUpdating(true);
    try {
      const res = await apiRequest<{ order: Order }>(`/api/admin/orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: nextStatus,
          returnRestock: nextStatus === 'returned' ? restockOnReturn : undefined,
          returnReason: nextStatus === 'returned' ? returnReason || 'Customer return' : undefined,
        }),
      });
      await onReload();
      setSelected(res.order);
      setReturnReason('');
      pushToast(t('successSaved'), 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : t('errorGeneric'), 'error');
    } finally {
      setUpdating(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h2 className="text-lg font-bold">{t('navOrders')}</h2>
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {(['all', 'pending', 'confirmed', 'shipped', 'completed', 'cancelled', 'returned'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer ${
                statusFilter === s
                  ? 'bg-[var(--text-primary)] text-[var(--bg)]'
                  : 'border border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)]'
              }`}
            >
              {s === 'all' ? t('all') : statusLabel(s)}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto border border-[var(--border)] rounded-xl bg-[var(--surface)]">
        <table className="w-full text-left text-xs min-w-[680px]">
          <thead className="border-b border-[var(--border)] text-[var(--text-secondary)]">
            <tr>
              <th className="py-3 px-4 font-medium">{t('orderNumber')}</th>
              <th className="py-3 px-3 font-medium">{t('date')}</th>
              <th className="py-3 px-3 font-medium">{t('fullName')}</th>
              <th className="py-3 px-3 font-medium">{t('paymentMethod')}</th>
              <th className="py-3 px-3 font-medium text-right">{t('total')}</th>
              <th className="py-3 px-3 font-medium">{t('status')}</th>
              <th className="py-3 px-4 font-medium text-right">{t('actions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {filtered.map((o) => (
              <tr key={o.id} className="hover:bg-[var(--surface-subtle)]/50">
                <td className="py-3 px-4 font-mono font-semibold">{o.orderNumber}</td>
                <td className="py-3 px-3 font-mono text-[var(--text-secondary)]">{o.createdAt.slice(0, 10)}</td>
                <td className="py-3 px-3">
                  <p className="font-medium">{o.customerName}</p>
                  <p className="text-[var(--text-secondary)] font-mono">{o.customerPhone}</p>
                </td>
                <td className="py-3 px-3 text-[var(--text-secondary)]">
                  {o.paymentMethod === 'cash_on_delivery'
                    ? t('cod')
                    : o.paymentMethod === 'bank_transfer'
                      ? t('bankTransfer')
                      : t('manualConfirmation')}
                </td>
                <td className="py-3 px-3 font-mono tabular-nums text-right font-semibold">{money(o.totalAmount)}</td>
                <td
                  className={`py-3 px-3 font-semibold ${
                    o.status === 'completed'
                      ? 'text-[#16A34A] dark:text-[#2BFF00]'
                      : o.status === 'cancelled' || o.status === 'returned'
                        ? 'text-red-500'
                        : 'text-amber-500'
                  }`}
                >
                  {statusLabel(o.status)}
                </td>
                <td className="py-3 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => setSelected(o)}
                    className="px-3 py-1.5 rounded-md border border-[var(--border)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                  >
                    {t('edit')}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={Boolean(selected)} onClose={() => setSelected(null)} title={selected?.orderNumber || ''} size="md">
        {selected && (
          <div className="space-y-5 text-xs">
            <div className="grid grid-cols-2 gap-3 pb-4 border-b border-[var(--border)]">
              <div>
                <p className="text-[var(--text-secondary)]">{t('fullName')}</p>
                <p className="font-semibold text-sm">{selected.customerName}</p>
                <p className="font-mono text-[var(--text-secondary)]">{selected.customerPhone}</p>
              </div>
              <div>
                <p className="text-[var(--text-secondary)]">{t('address')}</p>
                <p className="text-[var(--text-primary)]">{selected.deliveryAddress}</p>
              </div>
            </div>

            {selected.paymentReference && (
              <p className="font-mono text-[var(--text-secondary)]">
                Ref: <strong className="text-[var(--text-primary)]">{selected.paymentReference}</strong>
              </p>
            )}

            {selected.paymentProofUrl && (
              <div className="space-y-1">
                <p className="text-[var(--text-secondary)]">Payment Proof</p>
                <div className="max-w-[200px] rounded-lg overflow-hidden border border-[var(--border)]">
                  <SafeImage src={selected.paymentProofUrl} alt="Payment proof" className="w-full object-cover" />
                </div>
              </div>
            )}

            <div className="divide-y divide-[var(--border)] border-t border-b border-[var(--border)]">
              {selected.items.map((item, i) => (
                <div key={i} className="py-2.5 flex justify-between gap-3">
                  <div>
                    <p className="font-medium">{item.productName}</p>
                    <p className="text-[var(--text-secondary)] font-mono">
                      {item.sku} · ×{item.quantity} {item.variationLabel ? `· ${item.variationLabel}` : ''}
                    </p>
                  </div>
                  <span className="font-mono tabular-nums font-semibold">{money(item.lineTotal)}</span>
                </div>
              ))}
            </div>

            <div className="space-y-1.5 font-mono tabular-nums">
              <div className="flex justify-between text-[var(--text-secondary)]">
                <span>{t('subtotal')}</span>
                <span>{money(selected.subtotal)}</span>
              </div>
              {selected.discountAmount > 0 && (
                <div className="flex justify-between text-[var(--text-secondary)]">
                  <span>{t('discount')}</span>
                  <span>-{money(selected.discountAmount)}</span>
                </div>
              )}
              <div className="flex justify-between text-[var(--text-secondary)]">
                <span>{t('deliveryFee')}</span>
                <span>{money(selected.deliveryFee)}</span>
              </div>
              <div className="flex justify-between text-sm font-bold pt-2 border-t border-[var(--border)]">
                <span>{t('total')}</span>
                <span className="text-[#16A34A] dark:text-[#2BFF00]">{money(selected.totalAmount)}</span>
              </div>
              {selected.totalCogs > 0 && (
                <div className="flex justify-between text-[var(--text-secondary)]">
                  <span>{t('kpiCogs')}</span>
                  <span>{money(selected.totalCogs)}</span>
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-[var(--border)] space-y-3">
              <div className="flex flex-wrap gap-2">
                {selected.status === 'pending' && (
                  <button
                    type="button"
                    disabled={updating}
                    onClick={() => void handleTransition(selected.id, 'confirmed')}
                    className="px-3.5 py-2 rounded-lg border border-[var(--border)] hover:bg-[var(--surface-subtle)] font-medium cursor-pointer"
                  >
                    {t('orderConfirmed')}
                  </button>
                )}
                {(selected.status === 'pending' || selected.status === 'confirmed') && (
                  <button
                    type="button"
                    disabled={updating}
                    onClick={() => void handleTransition(selected.id, 'shipped')}
                    className="px-3.5 py-2 rounded-lg border border-[var(--border)] hover:bg-[var(--surface-subtle)] font-medium cursor-pointer"
                  >
                    {t('orderShipped')}
                  </button>
                )}
                {selected.status !== 'completed' && selected.status !== 'cancelled' && selected.status !== 'returned' && (
                  <button
                    type="button"
                    disabled={updating}
                    onClick={() => void handleTransition(selected.id, 'completed')}
                    className="px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-black font-semibold cursor-pointer"
                  >
                    {t('orderCompleted')}
                  </button>
                )}
                {selected.status !== 'completed' && selected.status !== 'cancelled' && selected.status !== 'returned' && (
                  <button
                    type="button"
                    disabled={updating}
                    onClick={() => void handleTransition(selected.id, 'cancelled')}
                    className="px-3.5 py-2 rounded-lg border border-red-500/40 text-red-500 hover:bg-red-500/10 cursor-pointer"
                  >
                    {t('orderCancelled')}
                  </button>
                )}
              </div>

              {selected.status === 'completed' && (
                <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] space-y-2.5">
                  <p className="font-semibold">{t('orderReturned')}</p>
                  <input
                    type="text"
                    value={returnReason}
                    onChange={(e) => setReturnReason(e.target.value)}
                    placeholder={t('reason')}
                    className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-xs"
                  />
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={restockOnReturn}
                      onChange={(e) => setRestockOnReturn(e.target.checked)}
                    />
                    <span>Restock returned units to available inventory</span>
                  </label>
                  <button
                    type="button"
                    disabled={updating}
                    onClick={() => void handleTransition(selected.id, 'returned')}
                    className="px-3.5 py-2 rounded-lg border border-red-500/50 text-red-500 hover:bg-red-500/10 cursor-pointer"
                  >
                    Process Return
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export function CustomersView({ data }: { data: AdminBootstrapData }) {
  const { t, money } = useApp();
  return (
    <div className="space-y-5">
      <h2 className="text-lg font-bold">{t('navCustomers')}</h2>
      <div className="overflow-x-auto border border-[var(--border)] rounded-xl bg-[var(--surface)]">
        <table className="w-full text-left text-xs min-w-[600px]">
          <thead className="border-b border-[var(--border)] text-[var(--text-secondary)]">
            <tr>
              <th className="py-3 px-4 font-medium">{t('fullName')}</th>
              <th className="py-3 px-3 font-medium">{t('phone')}</th>
              <th className="py-3 px-3 font-medium">{t('address')}</th>
              <th className="py-3 px-3 font-medium text-right">{t('kpiTotalOrders')}</th>
              <th className="py-3 px-4 font-medium text-right">{t('total')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {data.customers.map((c) => (
              <tr key={c.key}>
                <td className="py-3 px-4">
                  <p className="font-medium">{c.name}</p>
                  <p className="text-[var(--text-secondary)]">{c.email}</p>
                </td>
                <td className="py-3 px-3 font-mono">{c.phone}</td>
                <td className="py-3 px-3 text-[var(--text-secondary)] max-w-[200px] truncate">{c.address}</td>
                <td className="py-3 px-3 font-mono tabular-nums text-right">{c.orderCount}</td>
                <td className="py-3 px-4 font-mono tabular-nums text-right font-semibold text-[#16A34A] dark:text-[#2BFF00]">
                  {money(c.totalSpent)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
