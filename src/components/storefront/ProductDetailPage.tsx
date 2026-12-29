import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Clock,
  Heart,
  Home,
  Mail,
  MapPin,
  Minus,
  Phone,
  Plus,
  Share2,
  ShieldCheck,
  ShoppingCart,
  Store,
  Tag,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatMoney, getEffectiveSellingPrice } from '../../shared/accounting';
import { buildAppHash } from '../../shared/routing';
import type { ProductCondition } from '../../shared/types';
import { EmptyState, SafeImage } from '../common/UI';

const SAVED_KEY = 'resale_saved_items';

function readSavedIds(): string[] {
  try {
    const raw = localStorage.getItem(SAVED_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

function maskPhoneNumber(phone: string): string {
  const trimmed = phone.trim();
  if (trimmed.length <= 4) return trimmed;
  return `${trimmed.slice(0, Math.max(4, trimmed.length - 3))}xxx`;
}

function formatListedDate(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-GB', { year: 'numeric', month: 'short', day: 'numeric' });
}

export function ProductDetailPage({
  productId,
  onSelectCategory,
}: {
  productId: string | null;
  onSelectCategory: (catId: string) => void;
}) {
  const {
    lang,
    t,
    currency,
    money,
    settings,
    categories,
    products,
    catalogLoading,
    addToCart,
    navigate,
    openProduct,
    pushToast,
  } = useApp();

  const product = useMemo(
    () => (productId ? products.find((p) => p.id === productId) || null : null),
    [productId, products],
  );

  const [imgIdx, setImgIdx] = useState(0);
  const [qty, setQty] = useState(1);
  const [selectedVarIdx, setSelectedVarIdx] = useState(0);
  const [phoneRevealed, setPhoneRevealed] = useState(false);
  const [savedIds, setSavedIds] = useState<string[]>(() => readSavedIds());

  useEffect(() => {
    setImgIdx(0);
    setQty(1);
    setSelectedVarIdx(0);
    setPhoneRevealed(false);
  }, [productId]);

  const categoryNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of categories) {
      map.set(c.id, lang === 'km' && c.nameKm ? c.nameKm : c.nameEn);
    }
    return map;
  }, [categories, lang]);

  const related = useMemo(() => {
    if (!product) return [];
    const sameCat = products.filter((p) => p.id !== product.id && p.categoryId === product.categoryId);
    const others = products.filter((p) => p.id !== product.id && p.categoryId !== product.categoryId);
    const combined = [...sameCat, ...others];
    combined.sort((a, b) => {
      const aSame = a.categoryId === product.categoryId ? 0 : 1;
      const bSame = b.categoryId === product.categoryId ? 0 : 1;
      if (aSame !== bSame) return aSame - bSame;
      const aOut = a.stockQty <= 0 || a.status === 'out_of_stock' ? 1 : 0;
      const bOut = b.stockQty <= 0 || b.status === 'out_of_stock' ? 1 : 0;
      return aOut - bOut;
    });
    return combined.slice(0, 4);
  }, [product, products]);

  const conditionLabel = (cond: ProductCondition) =>
    cond === 'new' ? t('condNew') : cond === 'used' ? t('condUsed') : t('condRefurbished');

  const isSaved = product ? savedIds.includes(product.id) : false;

  const toggleSave = () => {
    if (!product) return;
    setSavedIds((prev) => {
      const next = prev.includes(product.id)
        ? prev.filter((id) => id !== product.id)
        : [...prev, product.id];
      try {
        localStorage.setItem(SAVED_KEY, JSON.stringify(next));
      } catch {
        // ignore storage failure
      }
      pushToast(
        next.includes(product.id)
          ? lang === 'km'
            ? 'បានរក្សាទុកទំនិញនេះ'
            : 'Saved to your favorites'
          : lang === 'km'
            ? 'បានដកចេញពីបញ្ជីរក្សាទុក'
            : 'Removed from favorites',
        'info',
      );
      return next;
    });
  };

  const handleShare = async () => {
    if (!product) return;
    const shareUrl = `${window.location.origin}${window.location.pathname}${buildAppHash('product', product.id)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      pushToast(lang === 'km' ? 'បានចម្លងតំណភ្ជាប់' : 'Product link copied', 'success');
    } catch {
      pushToast(lang === 'km' ? 'មិនអាចចម្លងតំណបានទេ' : 'Could not copy link', 'error');
    }
  };

  const handleBrowseCategory = (catId: string) => {
    onSelectCategory(catId);
    navigate('store');
    window.setTimeout(() => {
      document.getElementById('catalog-section')?.scrollIntoView({ behavior: 'smooth' });
    }, 60);
  };

  if (catalogLoading) {
    return (
      <main className="max-w-[1320px] mx-auto px-4 sm:px-6 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 h-[480px] rounded-lg bg-[var(--surface)] border border-[var(--border)] animate-pulse" />
          <div className="lg:col-span-4 h-[360px] rounded-lg bg-[var(--surface)] border border-[var(--border)] animate-pulse" />
        </div>
      </main>
    );
  }

  if (!product) {
    return (
      <main className="max-w-[1320px] mx-auto px-4 sm:px-6 py-12">
        <EmptyState
          title={lang === 'km' ? 'រកមិនឃើញទំនិញនេះទេ' : 'Product not found'}
          description={
            lang === 'km'
              ? 'ទំនិញនេះអាចត្រូវបានដកចេញ ឬតំណភ្ជាប់មិនត្រឹមត្រូវ។'
              : 'This listing may have been removed or the link is no longer valid.'
          }
          actionLabel={t('continueShopping')}
          onAction={() => navigate('store')}
        />
      </main>
    );
  }

  const title = lang === 'km' && product.nameKm ? product.nameKm : product.name;
  const desc = lang === 'km' && product.descriptionKm ? product.descriptionKm : product.description;
  const category = categories.find((c) => c.id === product.categoryId);
  const catName = category ? (lang === 'km' && category.nameKm ? category.nameKm : category.nameEn) : '';
  const images = product.images.length > 0 ? product.images : [''];
  const currentImg = images[imgIdx] || images[0];
  const variation = product.variations[selectedVarIdx];
  const baseEffective = getEffectiveSellingPrice(product);
  const displayPrice = baseEffective + (variation?.priceDelta || 0);
  const originalPrice = product.sellingPrice + (variation?.priceDelta || 0);
  const hasDiscount = baseEffective < product.sellingPrice;
  const discountPct = hasDiscount
    ? Math.round(((product.sellingPrice - baseEffective) / product.sellingPrice) * 100)
    : 0;
  const outOfStock = product.stockQty <= 0 || product.status === 'out_of_stock';
  const isLow = !outOfStock && product.stockQty <= product.lowStockAlert;
  const exchangeRate = settings?.exchangeRateKhr || 4100;
  const altCurrency = currency === 'USD' ? 'KHR' : 'USD';

  const storeName =
    lang === 'km' && settings?.businessNameKm
      ? settings.businessNameKm
      : settings?.businessNameEn || 'Store Name';
  const storeTagline =
    lang === 'km' && settings?.taglineKm
      ? settings.taglineKm
      : settings?.taglineEn || 'Verified Resale Store';
  const storePhone = settings?.phone || '';
  const storeEmail = settings?.email || '';
  const storeAddress = settings?.address || 'Phnom Penh, Cambodia';
  const shortCity = storeAddress.split(',')[0]?.trim() || 'Phnom Penh';
  const listedDate = formatListedDate(product.updatedAt || product.createdAt);

  const brandInitials =
    (settings?.businessNameEn || 'SN')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || '')
      .join('') || 'SN';

  const handleAddToCart = () => {
    addToCart(product, qty, variation?.label, variation?.priceDelta || 0);
  };

  const handleBuyNow = () => {
    addToCart(product, qty, variation?.label, variation?.priceDelta || 0);
    navigate('checkout');
  };

  const safetyTips =
    lang === 'km'
      ? [
          'សូមពិនិត្យមើលទំនិញឱ្យបានច្បាស់លាស់មុនពេលទទួល។',
          'រក្សាទុកលេខកម្ម៉ង់ និងវិក្កយបត្រទូទាត់របស់អ្នក។',
          'ទូទាត់ប្រាក់តាមវិធីសាស្ត្រផ្លូវការរបស់ហាងប៉ុណ្ណោះ។',
          'ទាក់ទងមកហាងដោយផ្ទាល់ប្រសិនបើមានសំណួរអំពីទំនិញ។',
        ]
      : [
          'Inspect the item carefully upon delivery or pickup.',
          'Keep your order number and payment receipt for reference.',
          'Pay only through the verified store payment methods at checkout.',
          'Contact the store directly if you have any questions about condition.',
        ];

  const primaryAttributes: Array<{ label: string; value: string; accent?: boolean; onClick?: () => void }> = [
    ...(catName
      ? [
          {
            label: t('category'),
            value: catName,
            accent: true,
            onClick: () => handleBrowseCategory(product.categoryId),
          },
        ]
      : []),
    ...(product.brand ? [{ label: t('brand'), value: product.brand, accent: true }] : []),
    { label: t('condition'), value: conditionLabel(product.condition), accent: true },
    { label: 'SKU', value: product.sku, accent: false },
    ...product.specifications.map((spec) => ({
      label: spec.key,
      value: spec.value,
      accent: false,
    })),
  ];

  return (
    <main className="w-full pb-24 lg:pb-16">
      <div className="max-w-[1320px] mx-auto px-4 sm:px-6 pt-4 sm:pt-5 space-y-5">
        {/* Khmer24-style Breadcrumb Bar */}
        <nav
          aria-label="Breadcrumb"
          className="flex items-center gap-1.5 text-xs sm:text-[13px] text-[var(--text-secondary)] overflow-x-auto whitespace-nowrap pb-1"
        >
          <button
            type="button"
            onClick={() => navigate('store')}
            className="inline-flex items-center gap-1 hover:text-[var(--accent-text)] transition-colors cursor-pointer shrink-0"
          >
            <Home className="h-3.5 w-3.5" />
            <span>{lang === 'km' ? 'ទំព័រដើម' : 'Home'}</span>
          </button>
          {category && (
            <>
              <ChevronRight className="h-3.5 w-3.5 opacity-60 shrink-0" />
              <button
                type="button"
                onClick={() => handleBrowseCategory(category.id)}
                className="hover:text-[var(--accent-text)] transition-colors cursor-pointer shrink-0"
              >
                {catName}
              </button>
            </>
          )}
          <ChevronRight className="h-3.5 w-3.5 opacity-60 shrink-0" />
          <span className="text-[var(--text-primary)] font-medium truncate max-w-[240px] sm:max-w-[420px]">
            {title}
          </span>
        </nav>

        {/* Main 2-Column Listing Split (Khmer24 Architecture) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* LEFT COLUMN: Gallery + Title/Price + Specs/Description + Disclaimer */}
          <div className="lg:col-span-8 space-y-5 min-w-0">
            {/* Primary Listing Card: Gallery + Headline + Price */}
            <article className="bg-[var(--surface)] border border-[var(--border)] rounded-lg overflow-hidden">
              {/* Main Image Viewport */}
              <div className="relative aspect-[4/3] sm:aspect-[16/10] w-full bg-[var(--surface-subtle)] overflow-hidden group">
                <SafeImage
                  src={currentImg}
                  alt={title}
                  className={`w-full h-full object-cover ${outOfStock ? 'opacity-70' : ''}`}
                />

                {outOfStock && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/40">
                    <span className="px-4 py-1.5 rounded-md bg-black/70 text-white text-sm font-semibold">
                      {t('outOfStock')}
                    </span>
                  </div>
                )}

                {/* Top-right Save & Share Controls */}
                <div className="absolute top-3 right-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={toggleSave}
                    aria-label={isSaved ? 'Remove from favorites' : 'Save product'}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium backdrop-blur-sm transition-colors cursor-pointer ${
                      isSaved
                        ? 'bg-[#D92D20] text-white'
                        : 'bg-black/60 hover:bg-black/75 text-white'
                    }`}
                  >
                    <Heart className={`h-3.5 w-3.5 ${isSaved ? 'fill-current' : ''}`} />
                    <span>{lang === 'km' ? (isSaved ? 'បានរក្សាទុក' : 'ចូលចិត្ត') : isSaved ? 'Saved' : 'Save'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleShare}
                    aria-label="Copy product link"
                    className="inline-flex items-center justify-center w-8 h-8 rounded-md bg-black/60 hover:bg-black/75 text-white backdrop-blur-sm transition-colors cursor-pointer"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Prev / Next Gallery Arrows */}
                {images.length > 1 && (
                  <>
                    <button
                      type="button"
                      aria-label="Previous image"
                      onClick={() => setImgIdx((prev) => (prev - 1 + images.length) % images.length)}
                      className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-md bg-black/55 hover:bg-black/75 text-white inline-flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <ChevronLeft className="h-5 w-5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Next image"
                      onClick={() => setImgIdx((prev) => (prev + 1) % images.length)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-md bg-black/55 hover:bg-black/75 text-white inline-flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <ChevronRight className="h-5 w-5" />
                    </button>
                    <span className="absolute bottom-3 right-3 px-2 py-0.5 rounded bg-black/60 text-white text-xs font-store-mono">
                      {imgIdx + 1} / {images.length}
                    </span>
                  </>
                )}
              </div>

              {/* Thumbnail Strip */}
              {images.length > 1 && (
                <div className="flex items-center gap-2 p-3 border-b border-[var(--border)] bg-[var(--surface-subtle)] overflow-x-auto">
                  {images.map((img, i) => (
                    <button
                      key={`${img}-${i}`}
                      type="button"
                      onClick={() => setImgIdx(i)}
                      aria-label={`View photo ${i + 1}`}
                      className={`h-16 w-20 sm:h-18 sm:w-24 rounded-md overflow-hidden border-2 shrink-0 transition-opacity cursor-pointer ${
                        i === imgIdx
                          ? 'border-[var(--accent)] opacity-100'
                          : 'border-transparent opacity-65 hover:opacity-100'
                      }`}
                    >
                      <SafeImage src={img} alt={`${title} ${i + 1}`} className="w-full h-full object-cover" />
                    </button>
                  ))}
                </div>
              )}

              {/* Title, Metadata & Bold Red Price */}
              <div className="p-5 sm:p-6 space-y-3">
                <h1 className="text-xl sm:text-2xl font-bold tracking-[-0.02em] text-[var(--text-primary)] leading-snug">
                  {title}
                </h1>

                {/* Clean Unboxed Metadata Row */}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[var(--text-secondary)]">
                  <span className="inline-flex items-center gap-1 font-store-mono">
                    <Tag className="h-3.5 w-3.5 shrink-0" />
                    <span>{product.sku}</span>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 shrink-0" />
                    <span>{shortCity}</span>
                  </span>
                  {listedDate && (
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5 shrink-0" />
                      <span>{listedDate}</span>
                    </span>
                  )}
                </div>

                {/* Bold Red Price + Secondary Currency + Stock */}
                <div className="pt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="text-2xl sm:text-3xl font-bold font-store-mono text-[var(--price-color)]">
                    {money(displayPrice)}
                  </span>
                  {hasDiscount && (
                    <>
                      <span className="text-sm font-store-mono text-[var(--text-secondary)] line-through">
                        {money(originalPrice)}
                      </span>
                      <span className="text-xs font-store-mono font-semibold text-[#D92D20]">
                        -{discountPct}%
                      </span>
                    </>
                  )}
                  <span className="text-xs sm:text-sm font-store-mono text-[var(--text-secondary)]">
                    ≈ {formatMoney(displayPrice, altCurrency, exchangeRate)}
                  </span>
                </div>

                <p
                  className={`text-xs font-medium ${
                    outOfStock
                      ? 'text-[var(--sale-text)]'
                      : isLow
                        ? 'text-[var(--deal-amber)]'
                        : 'text-[var(--stock-ok)]'
                  }`}
                >
                  {outOfStock
                    ? t('outOfStock')
                    : isLow
                      ? `${t('lowStock')} · ${product.stockQty} ${t('available')}`
                      : `${product.stockQty} ${t('inStock')}`}
                </p>
              </div>
            </article>

            {/* Description & Specifications Card (Khmer24 4-col Spec Grid) */}
            <section className="bg-[var(--surface)] border border-[var(--border)] rounded-lg p-5 sm:p-6 space-y-5">
              <h2 className="text-base sm:text-lg font-bold text-[var(--text-primary)] pb-3 border-b border-[var(--border)]">
                {t('description')} & {t('specifications')}
              </h2>

              <dl className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-x-5 gap-y-4">
                {primaryAttributes.map((attr, idx) => (
                  <div key={`${attr.label}-${idx}`} className="space-y-0.5 min-w-0">
                    <dt className="text-xs text-[var(--text-secondary)] truncate">{attr.label}</dt>
                    <dd className="text-sm font-medium break-words">
                      {attr.onClick ? (
                        <button
                          type="button"
                          onClick={attr.onClick}
                          className="text-left text-[var(--accent-text)] hover:underline cursor-pointer"
                        >
                          {attr.value}
                        </button>
                      ) : (
                        <span className={attr.accent ? 'text-[var(--accent-text)]' : 'text-[var(--text-primary)]'}>
                          {attr.value}
                        </span>
                      )}
                    </dd>
                  </div>
                ))}
              </dl>

              {desc && (
                <div className="pt-4 border-t border-[var(--border)]">
                  <p className="text-sm text-[var(--text-primary)] leading-relaxed whitespace-pre-line max-w-[70ch]">
                    {desc}
                  </p>
                </div>
              )}

              {/* Store Pickup & Direct Contact Info */}
              <div className="pt-4 border-t border-[var(--border)] space-y-3 text-sm">
                {storePhone && (
                  <div className="flex items-start gap-3">
                    <Phone className="h-4 w-4 text-[var(--text-secondary)] mt-0.5 shrink-0" />
                    <div className="space-y-0.5">
                      <p className="text-xs font-medium text-[var(--text-secondary)]">
                        {lang === 'km' ? 'ទំនាក់ទំនងទូរស័ព្ទ' : 'Contact Phone'}
                      </p>
                      {phoneRevealed ? (
                        <a
                          href={`tel:${storePhone}`}
                          className="font-store-mono text-sm font-semibold text-[var(--stock-ok)] hover:underline"
                        >
                          {storePhone}
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setPhoneRevealed(true)}
                          className="flex flex-col items-start cursor-pointer"
                        >
                          <span className="font-store-mono text-sm font-semibold text-[var(--text-primary)]">
                            {maskPhoneNumber(storePhone)}
                          </span>
                          <span className="text-xs text-[var(--accent-text)] hover:underline">
                            {lang === 'km' ? 'ចុចដើម្បីបង្ហាញលេខ' : 'Click to show phone number'}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <div className="flex items-start gap-3">
                  <MapPin className="h-4 w-4 text-[var(--text-secondary)] mt-0.5 shrink-0" />
                  <div className="space-y-0.5">
                    <p className="text-xs font-medium text-[var(--text-secondary)]">
                      {lang === 'km' ? 'ទីតាំងហាង' : 'Store Location'}
                    </p>
                    <p className="text-sm text-[var(--text-primary)]">{storeAddress}</p>
                  </div>
                </div>
              </div>

              {/* 3-Button Action Row (Khmer24 Pattern) */}
              <div className="pt-4 border-t border-[var(--border)] grid grid-cols-3 gap-2.5 sm:gap-3">
                <button
                  type="button"
                  onClick={toggleSave}
                  className={`inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-md border text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    isSaved
                      ? 'border-[#D92D20] text-[#D92D20] bg-[#FEF3F2] dark:bg-[#2C1517]'
                      : 'border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-primary)] hover:border-[var(--accent)]'
                  }`}
                >
                  <Bookmark className={`h-4 w-4 shrink-0 ${isSaved ? 'fill-current' : ''}`} />
                  <span>{lang === 'km' ? (isSaved ? 'បានរក្សា' : 'រក្សាទុក') : isSaved ? 'Saved' : 'Save'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleShare}
                  className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-md border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-primary)] hover:border-[var(--accent)] text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Share2 className="h-4 w-4 shrink-0" />
                  <span>{lang === 'km' ? 'ចែករំលែក' : 'Share'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('store')}
                  className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-md border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-primary)] hover:border-[var(--accent)] text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
                >
                  <ArrowLeft className="h-4 w-4 shrink-0" />
                  <span>{t('back')}</span>
                </button>
              </div>
            </section>

            {/* Clean Buyer Notice Card */}
            <section className="bg-[var(--surface)] border border-[var(--border)] rounded-lg p-4 sm:p-5 space-y-1.5">
              <h3 className="text-sm font-semibold text-[var(--deal-amber)]">
                {lang === 'km' ? 'ចំណាំសម្រាប់អ្នកទិញ / Buyer Notice' : 'Buyer Notice'}
              </h3>
              <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
                {lang === 'km'
                  ? 'ទំនិញទាំងអស់ត្រូវបានពិនិត្យគុណភាព និងធ្វើបច្ចុប្បន្នភាពស្តុកផ្ទាល់។ សូមពិនិត្យលក្ខខណ្ឌទំនិញ និងព័ត៌មានបញ្ជាទិញឱ្យបានច្បាស់លាស់មុនពេលបញ្ជាក់ការទូទាត់។'
                  : 'All inventory is inspected and synced with live stock records. Please review item condition, specifications, and delivery details before confirming payment.'}
              </p>
            </section>
          </div>

          {/* RIGHT COLUMN: Sticky Store Contact, Purchase Controls & Safety Tips */}
          <aside className="lg:col-span-4 lg:sticky lg:top-20 space-y-4">
            {/* Store & Purchase Card */}
            <div className="bg-[var(--surface)] border border-[var(--border)] rounded-lg overflow-hidden">
              {/* Store Identity Band */}
              <div className="p-4 sm:p-5 bg-[var(--accent)] text-white flex items-center gap-3.5">
                {settings?.logoUrl ? (
                  <img
                    src={settings.logoUrl}
                    alt={storeName}
                    referrerPolicy="no-referrer"
                    className="h-12 w-12 rounded-full object-cover bg-white shrink-0"
                  />
                ) : (
                  <span className="h-12 w-12 rounded-full bg-white/15 text-white font-bold text-sm inline-flex items-center justify-center shrink-0">
                    {brandInitials}
                  </span>
                )}
                <div className="min-w-0">
                  <p className="text-sm sm:text-base font-bold truncate">{storeName}</p>
                  <p className="text-xs text-white/85 truncate">{storeTagline}</p>
                </div>
              </div>

              <div className="p-5 space-y-4">
                {/* Store Contact Details */}
                <div className="space-y-2.5 text-xs pb-4 border-b border-[var(--border)]">
                  <div className="flex items-center gap-2.5 text-[var(--text-secondary)]">
                    <Store className="h-4 w-4 shrink-0" />
                    <span className="truncate">{shortCity}</span>
                  </div>
                  {storeEmail && (
                    <a
                      href={`mailto:${storeEmail}`}
                      className="flex items-center gap-2.5 text-[var(--accent-text)] hover:underline truncate"
                    >
                      <Mail className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" />
                      <span className="truncate">{storeEmail}</span>
                    </a>
                  )}
                  {storePhone && (
                    <div className="flex items-center gap-2.5">
                      <Phone className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" />
                      {phoneRevealed ? (
                        <a
                          href={`tel:${storePhone}`}
                          className="font-store-mono font-semibold text-[var(--stock-ok)] hover:underline"
                        >
                          {storePhone}
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setPhoneRevealed(true)}
                          className="text-left cursor-pointer"
                        >
                          <span className="font-store-mono font-semibold text-[var(--text-primary)] mr-2">
                            {maskPhoneNumber(storePhone)}
                          </span>
                          <span className="text-[var(--accent-text)] hover:underline">
                            {lang === 'km' ? 'បង្ហាញ' : 'Show'}
                          </span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Variations */}
                {product.variations.length > 0 && (
                  <div className="space-y-2">
                    <span className="text-xs font-medium text-[var(--text-secondary)]">
                      {t('variation')}
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {product.variations.map((v, idx) => (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => setSelectedVarIdx(idx)}
                          className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                            idx === selectedVarIdx
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)] font-semibold'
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
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-[var(--text-secondary)]">
                      {t('quantity')}
                    </span>
                    <div className="inline-flex items-center border border-[var(--border)] rounded-md bg-[var(--surface-subtle)]">
                      <button
                        type="button"
                        aria-label="Decrease quantity"
                        onClick={() => setQty((q) => Math.max(1, q - 1))}
                        className="p-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-10 text-center font-store-mono text-sm font-medium text-[var(--text-primary)]">
                        {qty}
                      </span>
                      <button
                        type="button"
                        aria-label="Increase quantity"
                        onClick={() => setQty((q) => Math.min(product.stockQty, q + 1))}
                        className="p-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                {/* Primary Order Actions */}
                <div className="space-y-2.5 pt-1">
                  <button
                    type="button"
                    disabled={outOfStock}
                    onClick={handleBuyNow}
                    className="w-full py-3 px-4 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--btn-accent-text)] text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    {t('buyNow')}
                    {!outOfStock && qty > 0 && (
                      <span className="ml-2 font-store-mono opacity-90">
                        · {money(displayPrice * qty)}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={outOfStock}
                    onClick={handleAddToCart}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-md border border-[var(--accent)] text-[var(--accent-text)] hover:bg-[var(--accent-soft)] text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    <ShoppingCart className="h-4 w-4" />
                    <span>{t('addToCart')}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Safety Tips Card (Khmer24 Pattern) */}
            <div className="bg-[var(--surface)] border border-[var(--border)] rounded-lg p-5 space-y-3">
              <div className="flex items-center gap-2 text-[var(--text-primary)]">
                <ShieldCheck className="h-5 w-5 text-[var(--price-color)] shrink-0" />
                <h3 className="text-sm font-bold">
                  {lang === 'km' ? 'ព័ត៌មានសុវត្ថិភាពសម្រាប់អ្នកទិញ' : 'Safety Tips for Buyers'}
                </h3>
              </div>
              <ol className="space-y-2 text-xs sm:text-[13px] text-[var(--text-secondary)] list-decimal list-inside leading-relaxed">
                {safetyTips.map((tip, i) => (
                  <li key={i}>{tip}</li>
                ))}
              </ol>
            </div>
          </aside>
        </div>

        {/* Bottom Section: Related Products Grid */}
        {related.length > 0 && (
          <section className="pt-4 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <h2 className="text-base sm:text-lg font-bold text-[var(--text-primary)]">
                {t('relatedProducts')}
              </h2>
              <button
                type="button"
                onClick={() => navigate('store')}
                className="text-xs sm:text-sm font-medium text-[var(--accent-text)] hover:underline cursor-pointer whitespace-nowrap"
              >
                {t('viewAll')}
              </button>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
              {related.map((item) => {
                const itemTitle = lang === 'km' && item.nameKm ? item.nameKm : item.name;
                const itemPrice = getEffectiveSellingPrice(item);
                const itemOut = item.stockQty <= 0 || item.status === 'out_of_stock';
                const itemCat = categoryNameMap.get(item.categoryId) || '';
                return (
                  <article
                    key={item.id}
                    className="group bg-[var(--surface)] border border-[var(--border)] rounded-lg overflow-hidden flex flex-col transition-all duration-150 hover:border-[var(--accent)] hover:-translate-y-0.5"
                  >
                    <button
                      type="button"
                      onClick={() => openProduct(item.id)}
                      className="relative aspect-[4/3] w-full overflow-hidden bg-[var(--surface-subtle)] cursor-pointer text-left"
                    >
                      <SafeImage
                        src={item.images[0]}
                        alt={itemTitle}
                        className={`h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03] ${
                          itemOut ? 'opacity-65' : ''
                        }`}
                      />
                      {itemOut && (
                        <span className="absolute inset-0 flex items-center justify-center bg-black/40 text-white text-xs font-semibold">
                          {t('outOfStock')}
                        </span>
                      )}
                    </button>
                    <div className="p-3 sm:p-3.5 flex flex-col flex-1 gap-1.5">
                      <button
                        type="button"
                        onClick={() => openProduct(item.id)}
                        className="text-left text-[13px] sm:text-sm font-medium text-[var(--text-primary)] leading-snug line-clamp-2 min-h-[2.45rem] hover:text-[var(--accent-text)] transition-colors cursor-pointer"
                      >
                        {itemTitle}
                      </button>
                      <p className="text-[11px] text-[var(--text-secondary)] truncate">
                        {conditionLabel(item.condition)}
                        {itemCat ? ` · ${itemCat}` : ''}
                      </p>
                      <p className="mt-auto pt-0.5 text-base font-semibold font-store-mono text-[var(--price-color)]">
                        {money(itemPrice)}
                      </p>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}
      </div>

      {/* Mobile Sticky Bottom Buy Bar */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[var(--surface)] border-t border-[var(--border)] px-4 py-2.5 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-base font-bold font-store-mono text-[var(--price-color)] leading-tight truncate">
            {money(displayPrice * qty)}
          </p>
          <p className="text-[11px] text-[var(--text-secondary)] truncate">
            {outOfStock ? t('outOfStock') : `${product.stockQty} ${t('inStock')}`}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={outOfStock}
            onClick={handleAddToCart}
            aria-label={t('addToCart')}
            className="inline-flex items-center justify-center w-10 h-10 rounded-md border border-[var(--accent)] text-[var(--accent-text)] disabled:opacity-40 cursor-pointer"
          >
            <ShoppingCart className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={outOfStock}
            onClick={handleBuyNow}
            className="px-4 h-10 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--btn-accent-text)] text-xs font-semibold disabled:opacity-40 whitespace-nowrap cursor-pointer"
          >
            {t('buyNow')}
          </button>
        </div>
      </div>
    </main>
  );
}
