import React, { useEffect, useMemo, useState } from 'react';
import { Minus, Plus, ShoppingBag } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { getEffectiveSellingPrice } from '../../shared/accounting';
import type { Product } from '../../shared/types';
import { Modal, SafeImage } from '../common/UI';

export function ProductDetailModal({
  product,
  onClose,
  onSelectProduct,
}: {
  product: Product | null;
  onClose: () => void;
  onSelectProduct: (p: Product) => void;
}) {
  const { lang, t, money, products, categories, addToCart, navigate } = useApp();
  const [imgIdx, setImgIdx] = useState(0);
  const [qty, setQty] = useState(1);
  const [selectedVarIdx, setSelectedVarIdx] = useState(0);

  useEffect(() => {
    setImgIdx(0);
    setQty(1);
    setSelectedVarIdx(0);
  }, [product?.id]);

  const related = useMemo(() => {
    if (!product) return [];
    return products
      .filter((p) => p.id !== product.id && p.categoryId === product.categoryId)
      .slice(0, 3);
  }, [product, products]);

  if (!product) return null;

  const title = lang === 'km' && product.nameKm ? product.nameKm : product.name;
  const desc = lang === 'km' && product.descriptionKm ? product.descriptionKm : product.description;
  const category = categories.find((c) => c.id === product.categoryId);
  const catName = category ? (lang === 'km' && category.nameKm ? category.nameKm : category.nameEn) : '';
  const variation = product.variations[selectedVarIdx];
  const baseEffective = getEffectiveSellingPrice(product);
  const displayPrice = baseEffective + (variation?.priceDelta || 0);
  const outOfStock = product.stockQty <= 0 || product.status === 'out_of_stock';
  const condLabel =
    product.condition === 'new'
      ? t('condNew')
      : product.condition === 'used'
        ? t('condUsed')
        : t('condRefurbished');

  const handleBuyNow = () => {
    addToCart(product, qty, variation?.label, variation?.priceDelta || 0);
    onClose();
    navigate('checkout');
  };

  return (
    <Modal open={Boolean(product)} onClose={onClose} title={t('productDetails')} size="xl">
      <div className="space-y-8">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          {/* Gallery */}
          <div className="space-y-3">
            <div className="aspect-[4/3] w-full overflow-hidden bg-[var(--surface-subtle)]">
              <SafeImage
                src={product.images[imgIdx] || product.images[0]}
                alt={title}
                className="w-full h-full object-cover"
              />
            </div>
            {product.images.length > 1 && (
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {product.images.map((img, i) => (
                  <button
                    key={`${img}-${i}`}
                    type="button"
                    onClick={() => setImgIdx(i)}
                    className={`h-16 w-20 overflow-hidden border shrink-0 cursor-pointer ${
                      i === imgIdx ? 'border-[var(--text-primary)]' : 'border-[var(--border)] opacity-65 hover:opacity-100'
                    }`}
                  >
                    <SafeImage src={img} alt={`${title} ${i + 1}`} className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Contiguous Purchase Module */}
          <div className="flex flex-col justify-between gap-6">
            <div className="space-y-4">
              <p className="text-xs text-[var(--text-secondary)]">
                {product.brand} · {catName} · {condLabel} · <span className="font-mono">{product.sku}</span>
              </p>
              <h3 className="font-editorial text-2xl sm:text-3xl font-normal tracking-[-0.02em] text-[var(--text-primary)]">{title}</h3>

              <div className="flex items-baseline gap-3 font-store-mono">
                <span className="text-xl font-medium text-[var(--text-primary)]">
                  {money(displayPrice)}
                </span>
                {baseEffective < product.sellingPrice && (
                  <span className="text-sm text-[var(--text-secondary)] line-through">
                    {money(product.sellingPrice + (variation?.priceDelta || 0))}
                  </span>
                )}
              </div>

              <p className={`text-xs font-medium ${outOfStock ? 'text-red-500' : 'text-[var(--text-secondary)]'}`}>
                {outOfStock ? t('outOfStock') : `${product.stockQty} ${t('inStock')}`}
              </p>

              <p className="text-sm text-[var(--text-secondary)] leading-relaxed">{desc}</p>

              {product.variations.length > 0 && (
                <div className="space-y-2 pt-2">
                  <span className="text-xs font-medium text-[var(--text-secondary)]">{t('variation')}</span>
                  <div className="flex flex-wrap gap-2">
                    {product.variations.map((v, idx) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => setSelectedVarIdx(idx)}
                        className={`px-3 py-2 text-xs font-medium border cursor-pointer transition-colors ${
                          idx === selectedVarIdx
                            ? 'border-[var(--text-primary)] text-[var(--text-primary)] bg-[var(--surface-subtle)]'
                            : 'border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {v.label}
                        {v.priceDelta ? ` (+${money(v.priceDelta)})` : ''}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Quantity Stepper */}
              {!outOfStock && (
                <div className="flex items-center gap-4 pt-2">
                  <span className="text-xs font-medium text-[var(--text-secondary)]">{t('quantity')}</span>
                  <div className="inline-flex items-center border border-[var(--border)] rounded-lg">
                    <button
                      type="button"
                      aria-label="Decrease quantity"
                      onClick={() => setQty((q) => Math.max(1, q - 1))}
                      className="p-2.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="w-10 text-center font-mono tabular-nums text-sm">{qty}</span>
                    <button
                      type="button"
                      aria-label="Increase quantity"
                      onClick={() => setQty((q) => Math.min(product.stockQty, q + 1))}
                      className="p-2.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-4 border-t border-[var(--border)]">
              <button
                type="button"
                disabled={outOfStock}
                onClick={() => {
                  addToCart(product, qty, variation?.label, variation?.priceDelta || 0);
                  onClose();
                }}
                className="inline-flex items-center justify-center gap-2 py-3 px-4 border border-[var(--border)] hover:border-[var(--text-primary)] text-sm font-medium text-[var(--text-primary)] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed transition-colors"
              >
                <ShoppingBag className="h-4 w-4" />
                {t('addToCart')}
              </button>
              <button
                type="button"
                disabled={outOfStock}
                onClick={handleBuyNow}
                className="inline-flex items-center justify-center py-3 px-4 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--btn-accent-text)] text-sm font-medium disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed transition-colors"
              >
                {t('buyNow')}
              </button>
            </div>
          </div>
        </div>

        {/* Specifications Table */}
        {product.specifications.length > 0 && (
          <div className="pt-6 border-t border-[var(--border)] space-y-3">
            <h4 className="text-sm font-semibold text-[var(--text-primary)]">{t('specifications')}</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8">
              {product.specifications.map((spec, i) => (
                <div
                  key={`${spec.key}-${i}`}
                  className="flex items-center justify-between gap-4 py-2.5 border-b border-[var(--border)] text-xs"
                >
                  <span className="text-[var(--text-secondary)]">{spec.key}</span>
                  <span className="text-[var(--text-primary)] font-medium text-right">{spec.value}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Related Products */}
        {related.length > 0 && (
          <div className="pt-6 border-t border-[var(--border)] space-y-4">
            <h4 className="text-sm font-semibold text-[var(--text-primary)]">{t('relatedProducts')}</h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {related.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectProduct(item)}
                  className="text-left group cursor-pointer"
                >
                  <div className="aspect-[4/3] w-full bg-[var(--surface-subtle)] overflow-hidden">
                    <SafeImage src={item.images[0]} alt={item.name} className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300" />
                  </div>
                  <div className="pt-2.5 space-y-0.5">
                    <p className="text-xs font-medium truncate text-[var(--text-primary)]">
                      {lang === 'km' && item.nameKm ? item.nameKm : item.name}
                    </p>
                    <p className="text-xs font-store-mono text-[var(--text-secondary)]">
                      {money(getEffectiveSellingPrice(item))}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
