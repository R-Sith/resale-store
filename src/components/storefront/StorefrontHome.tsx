import React, { useMemo, useState } from 'react';
import { ArrowDownRight, Search } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { getEffectiveSellingPrice } from '../../shared/accounting';
import type { Product, ProductCondition } from '../../shared/types';
import { EmptyState, SafeImage, SkeletonRows } from '../common/UI';

export function StorefrontHome({
  activeCollection,
  onChangeCollection,
  onSelectProduct,
}: {
  activeCollection: string;
  onChangeCollection: (col: string) => void;
  onSelectProduct: (product: Product) => void;
}) {
  const {
    lang,
    t,
    money,
    settings,
    categories,
    products,
    heroImage,
    catalogLoading,
    catalogError,
    refreshCatalog,
    addToCart,
  } = useApp();

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [selectedCondition, setSelectedCondition] = useState<'all' | ProductCondition>('all');

  const brandName =
    lang === 'km' && settings?.businessNameKm
      ? settings.businessNameKm
      : settings?.businessNameEn || 'Store Name';
  const tagline =
    lang === 'km' && settings?.taglineKm
      ? settings.taglineKm
      : settings?.taglineEn || 'Curated Resale Goods';
  const description =
    lang === 'km' && settings?.descriptionKm
      ? settings.descriptionKm
      : settings?.descriptionEn || t('browseCatalog');

  const categoryNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of categories) {
      map.set(c.id, lang === 'km' && c.nameKm ? c.nameKm : c.nameEn);
    }
    return map;
  }, [categories, lang]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (activeCollection !== 'all' && !p.collections.includes(activeCollection as never)) {
        return false;
      }
      if (selectedCategory !== 'all' && p.categoryId !== selectedCategory) return false;
      if (selectedCondition !== 'all' && p.condition !== selectedCondition) return false;
      if (q) {
        const hay = `${p.name} ${p.nameKm || ''} ${p.brand} ${p.sku} ${p.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [products, activeCollection, selectedCategory, selectedCondition, search]);

  const conditionLabel = (cond: ProductCondition) =>
    cond === 'new' ? t('condNew') : cond === 'used' ? t('condUsed') : t('condRefurbished');

  const clearFilters = () => {
    setSearch('');
    setSelectedCategory('all');
    setSelectedCondition('all');
    onChangeCollection('all');
  };

  const scrollToCatalog = (collection = 'all') => {
    onChangeCollection(collection);
    document.getElementById('catalog-section')?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <main className="w-full pb-24">
      {/* Section 1: Quiet Full-Bleed Editorial Campaign Hero */}
      <section className="max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-12 pt-5 sm:pt-8">
        <div className="relative w-full overflow-hidden bg-[var(--surface)] aspect-[4/5] sm:aspect-[16/9] lg:aspect-[21/9] min-h-[380px] max-h-[680px]">
          <SafeImage
            src={heroImage || products[0]?.images[0]}
            alt={brandName}
            className="w-full h-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent" />

          <div className="absolute inset-x-0 bottom-0 p-6 sm:p-10 lg:p-14 flex flex-col sm:flex-row sm:items-end justify-between gap-6">
            <div className="max-w-xl space-y-3 text-white">
              <p className="text-[12px] tracking-[0.08em] text-white/85">{tagline}</p>
              <h1
                className="font-editorial text-4xl sm:text-5xl lg:text-[58px] font-normal tracking-[-0.025em] leading-[1.04]"
                style={{ textWrap: 'balance' }}
              >
                {brandName}
              </h1>
              <p className="text-[13px] sm:text-sm text-white/85 leading-relaxed max-w-lg">
                {description}
              </p>
            </div>

            <button
              type="button"
              onClick={() => scrollToCatalog('all')}
              className="w-fit inline-flex items-center gap-2.5 px-6 py-3 bg-[#F4F2ED] text-[#0E0E0D] hover:bg-white text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>{t('heroPrimaryCta')}</span>
              <ArrowDownRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </section>

      {/* Section 2: Curated Catalog & Gallery Grid */}
      <section
        id="catalog-section"
        className="max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-12 pt-16 sm:pt-20 space-y-8"
      >
        {/* Heading + Minimal Bottom-Rule Search */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="space-y-1.5">
            <h2 className="font-editorial text-2xl sm:text-3xl font-normal tracking-[-0.02em] text-[var(--text-primary)]">
              {activeCollection === 'featured'
                ? t('featuredProducts')
                : activeCollection === 'new_arrival'
                  ? t('newArrivals')
                  : activeCollection === 'best_seller'
                    ? t('bestSelling')
                    : activeCollection === 'special_offer'
                      ? t('offers')
                      : t('allProducts')}
            </h2>
            <p className="text-[13px] text-[var(--text-secondary)] font-store-mono">
              {filteredProducts.length} {filteredProducts.length === 1 ? 'piece' : 'pieces'}
            </p>
          </div>

          <div className="relative w-full md:w-72">
            <Search className="h-3.5 w-3.5 text-[var(--text-secondary)] absolute left-0 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('searchPlaceholder')}
              aria-label={t('searchPlaceholder')}
              className="w-full pl-6 pr-2 py-2 bg-transparent border-0 border-b border-[var(--border)] focus:border-[var(--text-primary)] focus:outline-none text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] rounded-none"
            />
          </div>
        </div>

        {/* Underline Filter Bar + Quiet Dropdowns */}
        <div className="border-b border-[var(--border)] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-6 overflow-x-auto -mb-px">
            {[
              { id: 'all', label: t('all') },
              { id: 'featured', label: t('featuredProducts') },
              { id: 'new_arrival', label: t('newArrivals') },
              { id: 'best_seller', label: t('bestSelling') },
              { id: 'special_offer', label: t('offers') },
            ].map((col) => {
              const active = activeCollection === col.id;
              return (
                <button
                  key={col.id}
                  type="button"
                  onClick={() => onChangeCollection(col.id)}
                  className={`pb-3 text-[13px] whitespace-nowrap shrink-0 border-b-[1.5px] transition-colors cursor-pointer ${
                    active
                      ? 'border-[var(--text-primary)] text-[var(--text-primary)] font-medium'
                      : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {col.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-5 pb-3 text-[12px] text-[var(--text-secondary)]">
            <select
              aria-label={t('category')}
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="bg-transparent text-[var(--text-primary)] focus:outline-none cursor-pointer pr-1"
            >
              <option value="all" className="bg-[var(--bg)] text-[var(--text-primary)]">
                {t('categories')}: {t('all')}
              </option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id} className="bg-[var(--bg)] text-[var(--text-primary)]">
                  {lang === 'km' && cat.nameKm ? cat.nameKm : cat.nameEn}
                </option>
              ))}
            </select>

            <select
              aria-label={t('condition')}
              value={selectedCondition}
              onChange={(e) => setSelectedCondition(e.target.value as 'all' | ProductCondition)}
              className="bg-transparent text-[var(--text-primary)] focus:outline-none cursor-pointer pr-1"
            >
              <option value="all" className="bg-[var(--bg)] text-[var(--text-primary)]">
                {t('condition')}: {t('all')}
              </option>
              <option value="new" className="bg-[var(--bg)] text-[var(--text-primary)]">{t('condNew')}</option>
              <option value="used" className="bg-[var(--bg)] text-[var(--text-primary)]">{t('condUsed')}</option>
              <option value="refurbished" className="bg-[var(--bg)] text-[var(--text-primary)]">{t('condRefurbished')}</option>
            </select>
          </div>
        </div>

        {/* Borderless Gallery-Style Product Grid */}
        {catalogLoading ? (
          <SkeletonRows rows={6} />
        ) : catalogError ? (
          <EmptyState
            title={catalogError}
            actionLabel={t('reset')}
            onAction={() => void refreshCatalog()}
          />
        ) : filteredProducts.length === 0 ? (
          <EmptyState
            title={t('noProductsFound')}
            actionLabel={t('clearFilters')}
            onAction={clearFilters}
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 lg:gap-x-8 gap-y-12 pt-2">
            {filteredProducts.map((product) => {
              const title = lang === 'km' && product.nameKm ? product.nameKm : product.name;
              const catName = categoryNameMap.get(product.categoryId) || '';
              const effectivePrice = getEffectiveSellingPrice(product);
              const hasDiscount = effectivePrice < product.sellingPrice;
              const outOfStock = product.stockQty <= 0 || product.status === 'out_of_stock';
              const isLow = !outOfStock && product.stockQty <= product.lowStockAlert;

              return (
                <article key={product.id} className="group flex flex-col">
                  {/* Borderless Studio Image Frame */}
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-[var(--surface)]">
                    <button
                      type="button"
                      onClick={() => onSelectProduct(product)}
                      className="block w-full h-full cursor-pointer text-left"
                    >
                      <SafeImage
                        src={product.images[0]}
                        alt={title}
                        className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                      />
                    </button>

                    {/* Subtle desktop hover Quick Add strip */}
                    {!outOfStock && (
                      <button
                        type="button"
                        onClick={() =>
                          addToCart(
                            product,
                            1,
                            product.variations[0]?.label,
                            product.variations[0]?.priceDelta || 0,
                          )
                        }
                        className="hidden sm:block absolute inset-x-0 bottom-0 py-2.5 px-4 bg-[var(--bg)]/92 text-[var(--text-primary)] text-[12px] font-medium tracking-[0.02em] border-t border-[var(--border)] opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 focus-visible:opacity-100 focus-visible:translate-y-0 transition-all duration-200 cursor-pointer"
                      >
                        {t('addToCart')}
                      </button>
                    )}
                  </div>

                  {/* Clean Unboxed Editorial Metadata */}
                  <div className="pt-3.5 flex flex-col gap-1 flex-1">
                    <div className="flex items-center justify-between gap-2 text-[12px] text-[var(--text-secondary)]">
                      <p className="truncate">
                        <span>{product.brand}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{catName || conditionLabel(product.condition)}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{conditionLabel(product.condition)}</span>
                      </p>
                      {outOfStock ? (
                        <span className="shrink-0 text-[var(--text-secondary)]">{t('outOfStock')}</span>
                      ) : hasDiscount ? (
                        <span className="shrink-0 text-[var(--sale-text)]">Offer</span>
                      ) : isLow ? (
                        <span className="shrink-0 text-[var(--text-secondary)]">{product.stockQty} left</span>
                      ) : null}
                    </div>

                    <button
                      type="button"
                      onClick={() => onSelectProduct(product)}
                      className="text-left text-[15px] font-medium text-[var(--text-primary)] hover:opacity-70 transition-opacity line-clamp-1 cursor-pointer"
                    >
                      {title}
                    </button>

                    <div className="pt-1 flex items-baseline justify-between gap-3">
                      <div className="flex items-baseline gap-2.5 font-store-mono text-[13px]">
                        <span className="text-[var(--text-primary)] font-medium">
                          {money(effectivePrice)}
                        </span>
                        {hasDiscount && (
                          <span className="text-[var(--text-secondary)] line-through text-[12px]">
                            {money(product.sellingPrice)}
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={outOfStock}
                        onClick={() =>
                          addToCart(
                            product,
                            1,
                            product.variations[0]?.label,
                            product.variations[0]?.priceDelta || 0,
                          )
                        }
                        className="text-[12px] text-[var(--text-primary)] border-b border-[var(--border)] hover:border-[var(--text-primary)] disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
                      >
                        {outOfStock ? t('outOfStock') : `+ ${t('addToCart')}`}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 3: Quiet Editorial Standards Ledger */}
      <section className="max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-12 mt-24 pt-12 border-t border-[var(--border)]">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12">
          <div className="lg:col-span-4 space-y-2">
            <h2
              className="font-editorial text-2xl sm:text-3xl font-normal tracking-[-0.02em] text-[var(--text-primary)]"
              style={{ textWrap: 'balance' }}
            >
              {t('promiseTitle')}
            </h2>
            <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed max-w-xs">
              {t('browseCatalog')}
            </p>
          </div>

          <div className="lg:col-span-8 divide-y divide-[var(--border)] border-t lg:border-t-0 border-[var(--border)]">
            {[
              { num: '01', title: t('promise1Title'), desc: t('promise1Desc') },
              { num: '02', title: t('promise2Title'), desc: t('promise2Desc') },
              { num: '03', title: t('promise3Title'), desc: t('promise3Desc') },
            ].map((row) => (
              <div key={row.num} className="py-6 first:lg:pt-0 grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-6 items-baseline">
                <span className="sm:col-span-2 font-store-mono text-xs text-[var(--text-secondary)]">
                  {row.num}
                </span>
                <h3 className="sm:col-span-4 text-[14px] font-medium text-[var(--text-primary)]">
                  {row.title}
                </h3>
                <p className="sm:col-span-6 text-[13px] text-[var(--text-secondary)] leading-relaxed">
                  {row.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
