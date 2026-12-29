import React, { useMemo, useState } from 'react';
import {
  Camera,
  CreditCard,
  Footprints,
  Headphones,
  Laptop,
  LayoutGrid,
  Package,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingCart,
  Watch,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatMoney, getEffectiveSellingPrice } from '../../shared/accounting';
import type { Product, ProductCondition } from '../../shared/types';
import { EmptyState, SafeImage, SkeletonRows } from '../common/UI';

type SortOption = 'newest' | 'price_asc' | 'price_desc';

function getCategoryIcon(slug: string) {
  const s = slug.toLowerCase();
  if (s.includes('cam')) return Camera;
  if (s.includes('audio') || s.includes('sound') || s.includes('head')) return Headphones;
  if (s.includes('watch')) return Watch;
  if (s.includes('lap') || s.includes('comp') || s.includes('pc')) return Laptop;
  if (s.includes('foot') || s.includes('shoe') || s.includes('sneak')) return Footprints;
  return Package;
}

export function StorefrontHome({
  activeCollection,
  onChangeCollection,
  selectedCategory,
  onChangeCategory,
  searchQuery,
  onChangeSearch,
  onSelectProduct,
}: {
  activeCollection: string;
  onChangeCollection: (col: string) => void;
  selectedCategory: string;
  onChangeCategory: (catId: string) => void;
  searchQuery: string;
  onChangeSearch: (q: string) => void;
  onSelectProduct: (product: Product) => void;
}) {
  const {
    lang,
    t,
    currency,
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

  const [selectedCondition, setSelectedCondition] = useState<'all' | ProductCondition>('all');
  const [sortBy, setSortBy] = useState<SortOption>('newest');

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
  const exchangeRate = settings?.exchangeRateKhr || 4100;

  const categoryNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of categories) {
      map.set(c.id, lang === 'km' && c.nameKm ? c.nameKm : c.nameEn);
    }
    return map;
  }, [categories, lang]);

  const categoryCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of products) {
      map.set(p.categoryId, (map.get(p.categoryId) || 0) + 1);
    }
    return map;
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = products.filter((p) => {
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

    const sorted = [...list];
    if (sortBy === 'price_asc') {
      sorted.sort((a, b) => getEffectiveSellingPrice(a) - getEffectiveSellingPrice(b));
    } else if (sortBy === 'price_desc') {
      sorted.sort((a, b) => getEffectiveSellingPrice(b) - getEffectiveSellingPrice(a));
    } else {
      sorted.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    }
    // Always surface available items ahead of sold-out items
    sorted.sort((a, b) => {
      const aOut = a.stockQty <= 0 || a.status === 'out_of_stock' ? 1 : 0;
      const bOut = b.stockQty <= 0 || b.status === 'out_of_stock' ? 1 : 0;
      return aOut - bOut;
    });
    return sorted;
  }, [products, activeCollection, selectedCategory, selectedCondition, searchQuery, sortBy]);

  const conditionLabel = (cond: ProductCondition) =>
    cond === 'new' ? t('condNew') : cond === 'used' ? t('condUsed') : t('condRefurbished');

  const clearFilters = () => {
    onChangeSearch('');
    onChangeCategory('all');
    setSelectedCondition('all');
    onChangeCollection('all');
    setSortBy('newest');
  };

  const scrollToCatalog = (collection = 'all') => {
    onChangeCollection(collection);
    document.getElementById('catalog-section')?.scrollIntoView({ behavior: 'smooth' });
  };

  const shortCity = useMemo(() => {
    const raw = (settings?.address || 'Phnom Penh').split(',')[0]?.trim();
    return raw || 'Phnom Penh';
  }, [settings?.address]);

  const altCurrency = currency === 'USD' ? 'KHR' : 'USD';

  return (
    <main className="w-full pb-16">
      <div className="max-w-[1320px] mx-auto px-4 sm:px-6 pt-4 sm:pt-5 space-y-5">
        {/* Mobile Inline Search Strip (non-sticky to keep mobile sticky height tiny) */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            document.getElementById('catalog-section')?.scrollIntoView({ behavior: 'smooth' });
          }}
          className="md:hidden flex items-stretch bg-[var(--surface)] border border-[var(--border)] rounded-md overflow-hidden"
        >
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onChangeSearch(e.target.value)}
            placeholder={t('searchPlaceholder')}
            aria-label={t('searchPlaceholder')}
            className="flex-1 min-w-0 px-3.5 py-2.5 text-sm bg-transparent text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none"
          />
          <button
            type="submit"
            aria-label={t('filter')}
            className="px-4 bg-[var(--accent)] text-[var(--btn-accent-text)] inline-flex items-center justify-center cursor-pointer"
          >
            <Search className="h-4 w-4" />
          </button>
        </form>

        {/* Compact Marketplace Banner (Khmer24 proportion — keeps real listings visible above the fold!) */}
        <section className="grid grid-cols-1 lg:grid-cols-12 rounded-lg overflow-hidden border border-[var(--border)] bg-[var(--surface)] lg:h-[260px]">
          <div className="lg:col-span-5 px-6 py-5 sm:px-8 sm:py-6 flex flex-col justify-center gap-3.5 bg-[var(--accent)] text-white">
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-white/85">{tagline}</p>
              <h1
                className="text-2xl sm:text-3xl font-bold tracking-[-0.02em] leading-tight"
                style={{ textWrap: 'balance' }}
              >
                {brandName}
              </h1>
              <p className="text-xs sm:text-sm text-white/90 leading-relaxed max-w-md">
                {description}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
              <button
                type="button"
                onClick={() => scrollToCatalog('all')}
                className="px-4 py-2 rounded-md bg-white text-[#0052A3] hover:bg-blue-50 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {t('heroPrimaryCta')}
              </button>
              <button
                type="button"
                onClick={() => scrollToCatalog('special_offer')}
                className="px-4 py-2 rounded-md border border-white/40 text-white hover:bg-white/10 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {t('heroSecondaryCta')}
              </button>
            </div>
          </div>

          <div className="lg:col-span-7 relative h-[190px] sm:h-[230px] lg:h-full bg-[var(--surface-subtle)] overflow-hidden">
            <SafeImage
              src={heroImage || products[0]?.images[0]}
              alt={brandName}
              className="w-full h-full object-cover object-center"
            />
          </div>
        </section>

        {/* Signature Khmer24 Horizontal Category Strip */}
        {categories.length > 0 && (
          <section
            aria-label={t('categories')}
            className="bg-[var(--surface)] border border-[var(--border)] rounded-lg p-2.5 sm:p-3 overflow-x-auto"
          >
            <div className="flex items-stretch gap-2 min-w-max">
              <button
                type="button"
                onClick={() => onChangeCategory('all')}
                className={`flex items-center gap-2.5 px-4 py-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedCategory === 'all'
                    ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] font-semibold'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)]'
                }`}
              >
                <LayoutGrid className="h-4 w-4 shrink-0" />
                <span>{t('all')}</span>
                <span className="font-store-mono text-[11px] opacity-70">{products.length}</span>
              </button>

              {categories.map((cat) => {
                const Icon = getCategoryIcon(cat.slug);
                const active = selectedCategory === cat.id;
                const label = lang === 'km' && cat.nameKm ? cat.nameKm : cat.nameEn;
                const count = categoryCounts.get(cat.id) || 0;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => onChangeCategory(cat.id)}
                    className={`flex items-center gap-2.5 px-4 py-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] font-semibold'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{label}</span>
                    <span className="font-store-mono text-[11px] opacity-70">{count}</span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Section 2: Modern Marketplace Listings Grid */}
        <section id="catalog-section" className="space-y-4 pt-1">
          {/* Toolbar: Title + Collection Tabs + Condition / Sort Controls */}
          <div className="bg-[var(--surface)] border border-[var(--border)] rounded-lg px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-4 overflow-x-auto">
              <h2 className="text-base font-bold text-[var(--text-primary)] whitespace-nowrap shrink-0">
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
              <span className="text-xs text-[var(--text-secondary)] font-store-mono whitespace-nowrap shrink-0">
                {filteredProducts.length}
              </span>

              <div className="h-4 w-px bg-[var(--border)] shrink-0 hidden sm:block" />

              <div className="flex items-center gap-1">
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
                      className={`px-3 py-1.5 rounded-md text-xs whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        active
                          ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] font-semibold'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-subtle)]'
                      }`}
                    >
                      {col.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0 text-xs">
              <select
                aria-label={t('condition')}
                value={selectedCondition}
                onChange={(e) => setSelectedCondition(e.target.value as 'all' | ProductCondition)}
                className="px-2.5 py-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] cursor-pointer"
              >
                <option value="all" className="bg-[var(--surface)] text-[var(--text-primary)]">
                  {t('condition')}: {t('all')}
                </option>
                <option value="new" className="bg-[var(--surface)] text-[var(--text-primary)]">
                  {t('condNew')}
                </option>
                <option value="used" className="bg-[var(--surface)] text-[var(--text-primary)]">
                  {t('condUsed')}
                </option>
                <option value="refurbished" className="bg-[var(--surface)] text-[var(--text-primary)]">
                  {t('condRefurbished')}
                </option>
              </select>

              <select
                aria-label="Sort products"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="px-2.5 py-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] cursor-pointer"
              >
                <option value="newest" className="bg-[var(--surface)] text-[var(--text-primary)]">
                  {lang === 'km' ? 'ថ្មីបំផុត' : 'Newest'}
                </option>
                <option value="price_asc" className="bg-[var(--surface)] text-[var(--text-primary)]">
                  {lang === 'km' ? 'តម្លៃទាប → ខ្ពស់' : 'Price: Low → High'}
                </option>
                <option value="price_desc" className="bg-[var(--surface)] text-[var(--text-primary)]">
                  {lang === 'km' ? 'តម្លៃខ្ពស់ → ទាប' : 'Price: High → Low'}
                </option>
              </select>
            </div>
          </div>

          {/* Listing Grid */}
          {catalogLoading ? (
            <SkeletonRows rows={6} />
          ) : catalogError ? (
            <EmptyState
              title={catalogError}
              description={
                lang === 'km'
                  ? 'សូមពិនិត្យការតភ្ជាប់អ៊ីនធឺណិត ឬការកំណត់ API ហើយព្យាយាមម្តងទៀត។'
                  : 'Please check your connection or Worker /api/* route configuration and retry.'
              }
              actionLabel={t('reset')}
              onAction={() => void refreshCatalog()}
            />
          ) : filteredProducts.length === 0 ? (
            products.length === 0 ? (
              <EmptyState
                title={lang === 'km' ? 'មិនទាន់មានទំនិញនៅឡើយទេ' : 'No products yet'}
                description={
                  lang === 'km'
                    ? 'សូមចូលទៅកាន់ផ្ទាំង Admin ដើម្បីបង្កើតប្រភេទទំនិញ និងបន្ថែមទំនិញដំបូងរបស់អ្នក។'
                    : 'Your store is starting fresh at 0. Sign in to Admin to add your categories and first products.'
                }
              />
            ) : (
              <EmptyState
                title={t('noProductsFound')}
                actionLabel={t('clearFilters')}
                onAction={clearFilters}
              />
            )
          ) : (
            <div
              className={`grid grid-cols-2 md:grid-cols-3 gap-3 sm:gap-4 ${
                filteredProducts.length >= 8 ? 'lg:grid-cols-4' : 'lg:grid-cols-3'
              }`}
            >
              {filteredProducts.map((product) => {
                const title = lang === 'km' && product.nameKm ? product.nameKm : product.name;
                const catName = categoryNameMap.get(product.categoryId) || '';
                const effectivePrice = getEffectiveSellingPrice(product);
                const hasDiscount = effectivePrice < product.sellingPrice;
                const discountPct = hasDiscount
                  ? Math.round(((product.sellingPrice - effectivePrice) / product.sellingPrice) * 100)
                  : 0;
                const outOfStock = product.stockQty <= 0 || product.status === 'out_of_stock';
                const isLow = !outOfStock && product.stockQty <= product.lowStockAlert;

                return (
                  <article
                    key={product.id}
                    className="group bg-[var(--surface)] border border-[var(--border)] rounded-lg overflow-hidden flex flex-col transition-all duration-150 hover:border-[var(--accent)] hover:-translate-y-0.5"
                  >
                    {/* Product Thumbnail */}
                    <button
                      type="button"
                      onClick={() => onSelectProduct(product)}
                      className="relative aspect-[4/3] w-full overflow-hidden bg-[var(--surface-subtle)] cursor-pointer text-left shrink-0"
                    >
                      <SafeImage
                        src={product.images[0]}
                        alt={title}
                        className={`h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03] ${
                          outOfStock ? 'opacity-65' : ''
                        }`}
                      />
                      {outOfStock ? (
                        <span className="absolute inset-0 flex items-center justify-center bg-black/40 text-white text-xs font-semibold">
                          {t('outOfStock')}
                        </span>
                      ) : hasDiscount && discountPct > 0 ? (
                        <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-[#D92D20] text-white text-[11px] font-store-mono font-medium">
                          -{discountPct}%
                        </span>
                      ) : null}
                    </button>

                    {/* Clean Unboxed Card Body */}
                    <div className="p-3 sm:p-3.5 flex flex-col flex-1 gap-1.5">
                      <button
                        type="button"
                        onClick={() => onSelectProduct(product)}
                        className="text-left text-[13px] sm:text-sm font-medium text-[var(--text-primary)] leading-snug line-clamp-2 min-h-[2.45rem] hover:text-[var(--accent-text)] transition-colors cursor-pointer"
                      >
                        {title}
                      </button>

                      <p className="text-[11px] sm:text-xs text-[var(--text-secondary)] truncate">
                        <span>{conditionLabel(product.condition)}</span>
                        {catName && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span>{catName}</span>
                          </>
                        )}
                      </p>

                      {/* Iconic Khmer24 Bold Red Price + Dual Currency */}
                      <div className="pt-0.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 font-store-mono">
                        <span className="text-base sm:text-[17px] font-semibold text-[var(--price-color)]">
                          {money(effectivePrice)}
                        </span>
                        {hasDiscount && (
                          <span className="text-[11px] text-[var(--text-secondary)] line-through">
                            {money(product.sellingPrice)}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] font-store-mono text-[var(--text-secondary)]">
                        ≈ {formatMoney(effectivePrice, altCurrency, exchangeRate)}
                      </p>

                      {/* Card Footer: Location/Stock + Direct Add Action */}
                      <div className="mt-auto pt-2.5 border-t border-[var(--border)] flex items-center justify-between gap-2 text-[11px]">
                        <span
                          className={`truncate ${
                            outOfStock
                              ? 'text-[var(--text-secondary)]'
                              : isLow
                                ? 'text-[var(--deal-amber)] font-medium'
                                : 'text-[var(--stock-ok)]'
                          }`}
                        >
                          {outOfStock
                            ? `${shortCity} · ${t('outOfStock')}`
                            : `${shortCity} · ${product.stockQty} ${t('inStock')}`}
                        </span>

                        <button
                          type="button"
                          disabled={outOfStock}
                          aria-label={`${t('addToCart')} ${title}`}
                          onClick={() =>
                            addToCart(
                              product,
                              1,
                              product.variations[0]?.label,
                              product.variations[0]?.priceDelta || 0,
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--accent-soft)] text-[var(--accent-text)] hover:bg-[var(--accent)] hover:text-[var(--btn-accent-text)] font-medium disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                        >
                          <ShoppingCart className="h-3 w-3" />
                          <span>{lang === 'km' ? 'ទិញ' : 'Add'}</span>
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Section 3: Compact 3-Column Trust & Local Payment Strip */}
        <section className="mt-8 bg-[var(--surface)] border border-[var(--border)] rounded-lg grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[var(--border)]">
          {[
            { icon: ShieldCheck, title: t('promise1Title'), desc: t('promise1Desc') },
            { icon: RefreshCw, title: t('promise2Title'), desc: t('promise2Desc') },
            { icon: CreditCard, title: t('promise3Title'), desc: t('promise3Desc') },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="p-5 flex items-start gap-3.5">
                <span className="h-9 w-9 rounded-md bg-[var(--accent-soft)] text-[var(--accent-text)] inline-flex items-center justify-center shrink-0">
                  <Icon className="h-4 w-4" />
                </span>
                <div className="space-y-1 min-w-0">
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">{item.title}</h3>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{item.desc}</p>
                </div>
              </div>
            );
          })}
        </section>
      </div>
    </main>
  );
}
