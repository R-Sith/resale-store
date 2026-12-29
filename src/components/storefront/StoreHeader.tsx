import React, { useState } from 'react';
import { Menu, Moon, Search, ShoppingCart, Sun, User, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { canAccessAdmin } from '../../shared/permissions';

export function StoreHeader({
  searchQuery,
  onSearchChange,
  selectedCategory,
  onSelectCategory,
  onSelectCollection,
}: {
  searchQuery: string;
  onSearchChange: (q: string) => void;
  selectedCategory: string;
  onSelectCategory: (catId: string) => void;
  onSelectCollection?: (col: string) => void;
}) {
  const {
    settings,
    categories,
    lang,
    setLang,
    theme,
    toggleTheme,
    currency,
    setCurrency,
    t,
    cartCount,
    setCartOpen,
    user,
    openAuthModal,
    navigate,
    route,
  } = useApp();
  const [mobileOpen, setMobileOpen] = useState(false);

  const brandName =
    lang === 'km' && settings?.businessNameKm
      ? settings.businessNameKm
      : settings?.businessNameEn || 'Store Name';

  const brandInitials = (settings?.businessNameEn || 'SN')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('') || 'SN';

  const scrollToCatalog = () => {
    if (route !== 'store') {
      navigate('store');
    }
    window.setTimeout(() => {
      document.getElementById('catalog-section')?.scrollIntoView({ behavior: 'smooth' });
    }, 60);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setMobileOpen(false);
    scrollToCatalog();
  };

  const handleNav = (col?: string) => {
    setMobileOpen(false);
    if (onSelectCollection && col) {
      onSelectCollection(col);
    }
    scrollToCatalog();
  };

  const handleAccountClick = () => {
    setMobileOpen(false);
    if (!user) {
      openAuthModal('customer');
    } else if (canAccessAdmin(user)) {
      navigate('admin');
    } else {
      navigate('account');
    }
  };

  return (
    <header className="sticky top-0 z-40 bg-[var(--surface)] border-b border-[var(--border)] no-print">
      <div className="max-w-[1320px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 lg:gap-6">
        {/* Zone 1: Brand Mark + Single-Line Wordmark */}
        <button
          type="button"
          onClick={() => {
            onSelectCategory('all');
            onSelectCollection?.('all');
            onSearchChange('');
            navigate('store');
          }}
          className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 cursor-pointer"
        >
          {settings?.logoUrl ? (
            <img
              src={settings.logoUrl}
              alt=""
              referrerPolicy="no-referrer"
              className="h-9 w-auto max-w-[150px] object-contain shrink-0"
            />
          ) : (
            <span
              aria-hidden="true"
              className="h-8 w-8 rounded-md bg-[var(--accent)] text-[var(--btn-accent-text)] inline-flex items-center justify-center text-xs font-bold tracking-tight shrink-0"
            >
              {brandInitials}
            </span>
          )}
          <span className="text-lg font-bold tracking-[-0.02em] text-[var(--text-primary)] whitespace-nowrap">
            {brandName}
          </span>
        </button>

        {/* Zone 2: Signature Marketplace Search Bar (Desktop) */}
        <form
          onSubmit={handleSearchSubmit}
          className="hidden md:flex flex-1 max-w-xl items-stretch border border-[var(--border)] rounded-md overflow-hidden bg-[var(--surface-subtle)] focus-within:border-[var(--accent)] transition-colors"
        >
          <select
            aria-label={t('categories')}
            value={selectedCategory}
            onChange={(e) => {
              onSelectCategory(e.target.value);
              if (route !== 'store') navigate('store');
            }}
            className="hidden lg:block px-3 text-xs text-[var(--text-secondary)] bg-transparent border-r border-[var(--border)] focus:outline-none cursor-pointer max-w-[140px] truncate"
          >
            <option value="all" className="bg-[var(--surface)] text-[var(--text-primary)]">
              {t('all')}
            </option>
            {categories.map((cat) => (
              <option
                key={cat.id}
                value={cat.id}
                className="bg-[var(--surface)] text-[var(--text-primary)]"
              >
                {lang === 'km' && cat.nameKm ? cat.nameKm : cat.nameEn}
              </option>
            ))}
          </select>
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={t('searchPlaceholder')}
            aria-label={t('searchPlaceholder')}
            className="flex-1 min-w-0 px-3.5 py-2 text-sm bg-transparent text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none"
          />
          <button
            type="submit"
            aria-label={t('filter')}
            className="px-4 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--btn-accent-text)] inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <Search className="h-4 w-4" />
          </button>
        </form>

        {/* Zone 3: Compact Utility Actions */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 text-xs">
          <button
            type="button"
            onClick={() => setCurrency(currency === 'USD' ? 'KHR' : 'USD')}
            aria-label="Switch currency"
            className="hidden sm:inline-flex items-center px-2.5 h-9 rounded-md border border-[var(--border)] font-store-mono text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {currency === 'USD' ? 'USD $' : 'KHR ៛'}
          </button>

          <button
            type="button"
            onClick={() => setLang(lang === 'en' ? 'km' : 'en')}
            aria-label="Switch language"
            className="hidden sm:inline-flex items-center px-2.5 h-9 rounded-md border border-[var(--border)] text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {lang === 'en' ? 'ខ្មែរ' : 'EN'}
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? t('lightMode') : t('darkMode')}
            className="hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-md border border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer shrink-0"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={handleAccountClick}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 h-9 rounded-md border border-[var(--border)] text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <User className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
            <span className="max-w-[90px] truncate">{user ? user.name.split(' ')[0] : t('signIn')}</span>
          </button>

          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 h-9 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--btn-accent-text)] text-[12px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ShoppingCart className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{t('cart')}</span>
            <span className="font-store-mono">({cartCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((o) => !o)}
            aria-label="Toggle menu"
            className="md:hidden inline-flex items-center justify-center w-9 h-9 rounded-md border border-[var(--border)] text-[var(--text-primary)] cursor-pointer shrink-0"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer (with Search inside) */}
      {mobileOpen && (
        <div className="md:hidden border-t border-[var(--border)] bg-[var(--surface)] px-4 py-4 space-y-4">
          <form
            onSubmit={handleSearchSubmit}
            className="flex items-stretch border border-[var(--border)] rounded-md overflow-hidden bg-[var(--surface-subtle)]"
          >
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={t('searchPlaceholder')}
              aria-label={t('searchPlaceholder')}
              className="flex-1 min-w-0 px-3 py-2 text-sm bg-transparent text-[var(--text-primary)] focus:outline-none"
            />
            <button
              type="submit"
              aria-label={t('filter')}
              className="px-4 bg-[var(--accent)] text-[var(--btn-accent-text)] inline-flex items-center justify-center cursor-pointer"
            >
              <Search className="h-4 w-4" />
            </button>
          </form>

          <div className="flex flex-col divide-y divide-[var(--border)] text-sm">
            {[
              { id: 'all', label: t('allProducts') },
              { id: 'featured', label: t('featuredProducts') },
              { id: 'new_arrival', label: t('newArrivals') },
              { id: 'special_offer', label: t('offers') },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className="py-2.5 text-left font-medium text-[var(--text-primary)] cursor-pointer"
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border)] text-xs">
            <button
              type="button"
              onClick={() => setLang(lang === 'en' ? 'km' : 'en')}
              className="px-3 py-2 rounded-md border border-[var(--border)] text-[var(--text-primary)] cursor-pointer"
            >
              {lang === 'en' ? 'ភាសាខ្មែរ' : 'English'}
            </button>
            <button
              type="button"
              onClick={() => setCurrency(currency === 'USD' ? 'KHR' : 'USD')}
              className="px-3 py-2 rounded-md border border-[var(--border)] font-store-mono text-[var(--text-primary)] cursor-pointer"
            >
              {currency === 'USD' ? 'USD ($)' : 'KHR (៛)'}
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[var(--border)] text-[var(--text-primary)] cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              {theme === 'dark' ? t('lightMode') : t('darkMode')}
            </button>
            <button
              type="button"
              onClick={handleAccountClick}
              className="px-3 py-2 rounded-md border border-[var(--border)] text-[var(--text-primary)] cursor-pointer"
            >
              {user ? user.name : t('signIn')}
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                if (canAccessAdmin(user)) navigate('admin');
                else openAuthModal('staff');
              }}
              className="px-3 py-2 rounded-md border border-[var(--border)] text-[var(--accent-text)] font-medium cursor-pointer"
            >
              {t('adminPortal')}
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
