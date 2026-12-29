import React from 'react';
import { Minus, Plus, Trash2, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { SafeImage } from '../common/UI';

export function CartDrawer() {
  const {
    lang,
    t,
    money,
    cart,
    cartSubtotal,
    cartOpen,
    setCartOpen,
    updateCartQty,
    removeFromCart,
    navigate,
  } = useApp();

  if (!cartOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={t('yourCart')}
      onClick={(e) => {
        if (e.target === e.currentTarget) setCartOpen(false);
      }}
    >
      <div className="w-full max-w-md h-full bg-[var(--surface)] border-l border-[var(--border)] flex flex-col">
        <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between">
          <h2 className="text-base font-bold text-[var(--text-primary)]">{t('yourCart')}</h2>
          <button
            type="button"
            aria-label="Close cart"
            onClick={() => setCartOpen(false)}
            className="p-2 -mr-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {cart.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)] text-center py-12">{t('cartEmpty')}</p>
          ) : (
            <div className="divide-y divide-[var(--border)]">
              {cart.map((item) => {
                const title = lang === 'km' && item.nameKm ? item.nameKm : item.name;
                return (
                  <div key={`${item.productId}-${item.variationLabel || ''}`} className="py-4 flex gap-3">
                    <div className="h-20 w-20 overflow-hidden shrink-0 bg-[var(--surface-subtle)]">
                      <SafeImage src={item.image} alt={title} className="h-full w-full object-cover" />
                    </div>
                    <div className="flex-1 min-w-0 flex flex-col justify-between gap-2">
                      <div>
                        <p className="text-sm font-medium text-[var(--text-primary)] truncate">{title}</p>
                        <p className="text-xs text-[var(--text-secondary)]">
                          {item.variationLabel ? `${item.variationLabel} · ` : ''}
                          <span className="font-mono tabular-nums">{money(item.unitPrice)}</span>
                        </p>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="inline-flex items-center border border-[var(--border)] rounded-md">
                          <button
                            type="button"
                            aria-label={`Decrease quantity for ${title}`}
                            onClick={() => updateCartQty(item.productId, item.quantity - 1, item.variationLabel)}
                            className="p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="w-7 text-center text-xs font-mono tabular-nums">{item.quantity}</span>
                          <button
                            type="button"
                            aria-label={`Increase quantity for ${title}`}
                            onClick={() => updateCartQty(item.productId, item.quantity + 1, item.variationLabel)}
                            className="p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>

                        <div className="flex items-center gap-3">
                          <span className="text-xs font-mono tabular-nums font-semibold">
                            {money(item.unitPrice * item.quantity)}
                          </span>
                          <button
                            type="button"
                            aria-label={`${t('remove')} ${title}`}
                            onClick={() => removeFromCart(item.productId, item.variationLabel)}
                            className="text-[var(--text-secondary)] hover:text-red-500 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {cart.length > 0 && (
          <div className="p-5 border-t border-[var(--border)] space-y-4">
            <div className="flex items-center justify-between text-sm">
              <span className="text-[var(--text-secondary)]">{t('subtotal')}</span>
              <span className="font-store-mono tabular-nums font-semibold text-lg text-[var(--price-color)]">
                {money(cartSubtotal)}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setCartOpen(false);
                navigate('checkout');
              }}
              className="w-full py-3 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--btn-accent-text)] text-sm font-semibold transition-colors cursor-pointer"
            >
              {t('proceedCheckout')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
