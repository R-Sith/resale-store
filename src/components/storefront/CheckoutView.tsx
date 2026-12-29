import React, { useMemo, useRef, useState } from 'react';
import { ArrowLeft, CheckCircle2, Upload } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiRequest, uploadImageFile } from '../../lib/api';
import { calculateOrderTotals } from '../../shared/accounting';
import type { Order, PaymentMethod } from '../../shared/types';
import { EmptyState, SafeImage } from '../common/UI';

export function CheckoutView() {
  const {
    lang,
    t,
    currency,
    money,
    settings,
    cart,
    user,
    clearCart,
    refreshCatalog,
    navigate,
    pushToast,
  } = useApp();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [customerName, setCustomerName] = useState(user?.name || '');
  const [customerPhone, setCustomerPhone] = useState(user?.phone || '');
  const [customerEmail, setCustomerEmail] = useState(user?.email || '');
  const [deliveryAddress, setDeliveryAddress] = useState(user?.defaultAddress || '');
  const [deliveryNote, setDeliveryNote] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash_on_delivery');
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentProofUrl, setPaymentProofUrl] = useState('');
  const [uploadingProof, setUploadingProof] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);

  const totals = useMemo(() => {
    if (!settings) return { subtotal: 0, discountAmount: 0, taxAmount: 0, deliveryFee: 0, totalAmount: 0 };
    return calculateOrderTotals(cart, 0, settings);
  }, [cart, settings]);

  const enabledMethods = useMemo(() => {
    if (!settings) return [];
    const list: { key: PaymentMethod; label: string; instructions: string; accountInfo?: string }[] = [];
    (['cash_on_delivery', 'bank_transfer', 'manual_confirmation'] as PaymentMethod[]).forEach((key) => {
      const cfg = settings.paymentMethods?.[key];
      if (cfg?.enabled) {
        list.push({
          key,
          label: lang === 'km' && cfg.labelKm ? cfg.labelKm : cfg.labelEn,
          instructions: lang === 'km' && cfg.instructionsKm ? cfg.instructionsKm : cfg.instructionsEn,
          accountInfo: cfg.accountInfo,
        });
      }
    });
    return list;
  }, [settings, lang]);

  const handleUploadProof = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingProof(true);
    try {
      const url = await uploadImageFile(file, true);
      setPaymentProofUrl(url);
      pushToast(t('successSaved'), 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : t('errorGeneric'), 'error');
    } finally {
      setUploadingProof(false);
    }
  };

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<{ order: Order }>('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          customerName,
          customerPhone,
          customerEmail,
          deliveryAddress,
          deliveryNote,
          paymentMethod,
          paymentReference: paymentReference || undefined,
          paymentProofUrl: paymentProofUrl || undefined,
          currency,
          items: cart.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
            variationLabel: item.variationLabel,
          })),
        }),
      });
      setConfirmedOrder(res.order);
      clearCart();
      void refreshCatalog();
      pushToast(`${t('orderConfirmedTitle')} — ${res.order.orderNumber}`, 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : t('errorGeneric'));
    } finally {
      setSubmitting(false);
    }
  };

  if (confirmedOrder) {
    return (
      <main className="max-w-2xl mx-auto px-4 py-16">
        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-8 space-y-6 text-center">
          <CheckCircle2 className="h-12 w-12 mx-auto text-[var(--stock-ok)]" />
          <div className="space-y-2">
            <h1 className="text-2xl font-bold text-[var(--text-primary)]">{t('orderConfirmedTitle')}</h1>
            <p className="text-sm text-[var(--text-secondary)]">{t('orderConfirmedDesc')}</p>
          </div>
          <div className="border-t border-b border-[var(--border)] py-4 text-left space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">{t('orderNumber')}</span>
              <span className="font-store-mono font-medium text-[var(--text-primary)]">
                {confirmedOrder.orderNumber}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">{t('fullName')}</span>
              <span>{confirmedOrder.customerName}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">{t('phone')}</span>
              <span className="font-mono">{confirmedOrder.customerPhone}</span>
            </div>
            <div className="flex justify-between font-semibold pt-2 border-t border-[var(--border)]">
              <span>{t('total')}</span>
              <span className="font-mono tabular-nums">{money(confirmedOrder.totalAmount)}</span>
            </div>
          </div>
          <div className="flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => navigate('store')}
              className="px-6 py-2.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--btn-accent-text)] text-sm font-semibold cursor-pointer"
            >
              {t('continueShopping')}
            </button>
            {user && (
              <button
                type="button"
                onClick={() => navigate('account')}
                className="px-6 py-2.5 rounded-lg border border-[var(--border)] text-sm font-medium cursor-pointer"
              >
                {t('orderHistory')}
              </button>
            )}
          </div>
        </div>
      </main>
    );
  }

  if (cart.length === 0) {
    return (
      <main className="max-w-2xl mx-auto px-4 py-16">
        <EmptyState
          title={t('cartEmpty')}
          actionLabel={t('continueShopping')}
          onAction={() => navigate('store')}
        />
      </main>
    );
  }

  const activeMethodObj = enabledMethods.find((m) => m.key === paymentMethod);

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <button
        type="button"
        onClick={() => navigate('store')}
        className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        {t('back')}
      </button>

      <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">{t('checkoutTitle')}</h1>

      <form onSubmit={(e) => void handlePlaceOrder(e)} className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-7 space-y-6">
          {error && (
            <div role="alert" className="p-3 rounded-lg border border-red-500/50 bg-red-500/10 text-red-500 text-xs">
              {error}
            </div>
          )}

          <div className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-semibold">{t('deliveryInfo')}</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block space-y-1.5">
                <span className="text-xs text-[var(--text-secondary)]">{t('fullName')} *</span>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs text-[var(--text-secondary)]">{t('phone')} *</span>
                <input
                  type="tel"
                  required
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
                />
              </label>
            </div>
            <label className="block space-y-1.5">
              <span className="text-xs text-[var(--text-secondary)]">{t('email')}</span>
              <input
                type="email"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs text-[var(--text-secondary)]">{t('address')} *</span>
              <textarea
                required
                rows={2}
                value={deliveryAddress}
                onChange={(e) => setDeliveryAddress(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs text-[var(--text-secondary)]">{t('deliveryNote')}</span>
              <input
                type="text"
                value={deliveryNote}
                onChange={(e) => setDeliveryNote(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
              />
            </label>
          </div>

          <div className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-semibold">{t('paymentMethod')}</h2>
            <div className="space-y-2">
              {enabledMethods.map((method) => (
                <label
                  key={method.key}
                  className={`flex items-start gap-3 p-3.5 rounded-lg border cursor-pointer transition-colors ${
                    paymentMethod === method.key
                      ? 'border-[var(--text-primary)] bg-[var(--surface-subtle)]'
                      : 'border-[var(--border)]'
                  }`}
                >
                  <input
                    type="radio"
                    name="paymentMethod"
                    checked={paymentMethod === method.key}
                    onChange={() => setPaymentMethod(method.key)}
                    className="mt-1 accent-[var(--text-primary)]"
                  />
                  <div className="space-y-1 min-w-0">
                    <p className="text-sm font-medium">{method.label}</p>
                    <p className="text-xs text-[var(--text-secondary)]">{method.instructions}</p>
                    {method.accountInfo && (
                      <p className="text-xs font-store-mono text-[var(--text-primary)]">{method.accountInfo}</p>
                    )}
                  </div>
                </label>
              ))}
            </div>

            {paymentMethod !== 'cash_on_delivery' && activeMethodObj && (
              <div className="space-y-3 pt-3 border-t border-[var(--border)]">
                <label className="block space-y-1.5">
                  <span className="text-xs text-[var(--text-secondary)]">{t('paymentReference')}</span>
                  <input
                    type="text"
                    value={paymentReference}
                    onChange={(e) => setPaymentReference(e.target.value)}
                    placeholder="TXN-001234"
                    className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm font-mono"
                  />
                </label>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    disabled={uploadingProof}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[var(--border)] text-xs font-medium hover:bg-[var(--surface-subtle)] cursor-pointer"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {uploadingProof ? t('compressing') : t('uploadProof')}
                  </button>
                  {paymentProofUrl && (
                    <span className="text-xs text-[var(--stock-ok)] font-medium">Uploaded</span>
                  )}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => void handleUploadProof(e)}
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-5 space-y-4 sticky top-24">
            <h2 className="text-sm font-semibold">{t('yourCart')}</h2>
            <div className="divide-y divide-[var(--border)] max-h-72 overflow-y-auto">
              {cart.map((item) => (
                <div key={`${item.productId}-${item.variationLabel || ''}`} className="py-3 flex items-center gap-3">
                  <div className="h-12 w-12 rounded-md overflow-hidden border border-[var(--border)] shrink-0">
                    <SafeImage src={item.image} alt={item.name} className="h-full w-full object-cover" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-medium truncate">
                      {lang === 'km' && item.nameKm ? item.nameKm : item.name}
                    </p>
                    <p className="text-xs text-[var(--text-secondary)] font-mono">× {item.quantity}</p>
                  </div>
                  <span className="text-xs font-mono tabular-nums">{money(item.unitPrice * item.quantity)}</span>
                </div>
              ))}
            </div>

            <div className="space-y-2 pt-3 border-t border-[var(--border)] text-sm">
              <div className="flex justify-between text-[var(--text-secondary)]">
                <span>{t('subtotal')}</span>
                <span className="font-mono tabular-nums">{money(totals.subtotal)}</span>
              </div>
              {totals.taxAmount > 0 && (
                <div className="flex justify-between text-[var(--text-secondary)]">
                  <span>{t('tax')}</span>
                  <span className="font-mono tabular-nums">{money(totals.taxAmount)}</span>
                </div>
              )}
              <div className="flex justify-between text-[var(--text-secondary)]">
                <span>{t('deliveryFee')}</span>
                <span className="font-mono tabular-nums">
                  {totals.deliveryFee === 0 ? t('free') : money(totals.deliveryFee)}
                </span>
              </div>
              <div className="flex justify-between font-bold text-base pt-2 border-t border-[var(--border)]">
                <span>{t('total')}</span>
                <span className="font-store-mono tabular-nums text-[var(--price-color)]">
                  {money(totals.totalAmount)}
                </span>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--btn-accent-text)] text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              {submitting ? t('loading') : t('placeOrder')}
            </button>
          </div>
        </div>
      </form>
    </main>
  );
}
