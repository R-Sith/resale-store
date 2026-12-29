import React, { useEffect, useState } from 'react';
import { LogOut } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiRequest, getAuthToken } from '../../lib/api';
import type { Order, PublicUser } from '../../shared/types';
import { EmptyState, SkeletonRows } from '../common/UI';

export function AccountView() {
  const { user, t, money, setSession, logout, navigate, pushToast, openAuthModal } = useApp();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [address, setAddress] = useState(user?.defaultAddress || '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!user) return;
    setName(user.name);
    setPhone(user.phone || '');
    setAddress(user.defaultAddress || '');
    setLoading(true);
    apiRequest<{ orders: Order[] }>('/api/orders/mine')
      .then((res) => setOrders(res.orders))
      .catch(() => setOrders([]))
      .finally(() => setLoading(false));
  }, [user]);

  if (!user) {
    return (
      <main className="max-w-xl mx-auto px-4 py-16">
        <EmptyState
          title={t('customerAccount')}
          actionLabel={t('signIn')}
          onAction={() => openAuthModal('customer')}
        />
      </main>
    );
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiRequest<{ user: PublicUser }>('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ name, phone, defaultAddress: address }),
      });
      setSession(getAuthToken(), res.user);
      pushToast(t('successSaved'), 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : t('errorGeneric'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const statusText = (status: Order['status']) => {
    switch (status) {
      case 'pending': return t('orderPending');
      case 'confirmed': return t('orderConfirmed');
      case 'shipped': return t('orderShipped');
      case 'completed': return t('orderCompleted');
      case 'cancelled': return t('orderCancelled');
      case 'returned': return t('orderReturned');
    }
  };

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[var(--text-primary)]">{t('customerAccount')}</h1>
          <p className="text-xs text-[var(--text-secondary)]">{user.email}</p>
        </div>
        <button
          type="button"
          onClick={() => void logout()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[var(--border)] text-xs font-medium hover:bg-[var(--surface-subtle)] cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5" />
          {t('signOut')}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <form
          onSubmit={(e) => void handleSave(e)}
          className="lg:col-span-4 bg-[var(--surface)] border border-[var(--border)] rounded-xl p-5 space-y-4 h-fit"
        >
          <h2 className="text-sm font-semibold">{t('profileDetails')}</h2>
          <label className="block space-y-1">
            <span className="text-xs text-[var(--text-secondary)]">{t('fullName')}</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[var(--text-secondary)]">{t('phone')}</span>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[var(--text-secondary)]">{t('address')}</span>
            <textarea
              rows={2}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
            />
          </label>
          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--btn-accent-text)] text-xs font-semibold cursor-pointer"
          >
            {saving ? t('loading') : t('save')}
          </button>
        </form>

        <div className="lg:col-span-8 space-y-4">
          <h2 className="text-sm font-semibold">{t('orderHistory')}</h2>
          {loading ? (
            <SkeletonRows rows={3} />
          ) : orders.length === 0 ? (
            <EmptyState
              title={t('noOrdersYet')}
              actionLabel={t('continueShopping')}
              onAction={() => navigate('store')}
            />
          ) : (
            <div className="space-y-3">
              {orders.map((order) => (
                <div
                  key={order.id}
                  className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs text-[var(--text-secondary)]">
                      <span className="font-mono font-semibold text-[var(--text-primary)]">{order.orderNumber}</span>
                      <span aria-hidden="true"> · </span>
                      <span className="font-mono">{order.createdAt.slice(0, 10)}</span>
                    </div>
                    <span
                      className={`text-xs font-semibold ${
                        order.status === 'completed'
                          ? 'text-[var(--stock-ok)]'
                          : order.status === 'cancelled' || order.status === 'returned'
                            ? 'text-[var(--sale-text)]'
                            : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {statusText(order.status)}
                    </span>
                  </div>
                  <div className="text-xs text-[var(--text-secondary)] space-y-1">
                    {order.items.map((item, idx) => (
                      <div key={idx} className="flex justify-between">
                        <span>{item.productName} × {item.quantity}</span>
                        <span className="font-mono tabular-nums">{money(item.lineTotal)}</span>
                      </div>
                    ))}
                  </div>
                  <div className="flex justify-between text-sm font-semibold pt-2 border-t border-[var(--border)]">
                    <span>{t('total')}</span>
                    <span className="font-mono tabular-nums">{money(order.totalAmount)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
