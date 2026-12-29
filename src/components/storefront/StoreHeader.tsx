import React, { useState } from 'react';
import { Menu, Moon, Sun, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { canAccessAdmin } from '../../shared/permissions';

export function StoreHeader({
  onSelectCollection,
}: {
  onSelectCollection?: (col: string) => void;
}) {
  const {
    settings,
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

  const handleNav = (col?: string) => {
    setMobileOpen(false);
    if (route !== 'store') {
      navigate('store');
    }
    if (onSelectCollection && col) {
      onSelectCollection(col);
    }
    window.setTimeout(() => {
      document.getElementById('catalog-section')?.scrollIntoView({ behavior: 'smooth' });
    }, 60);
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
    <header className="sticky top-0 z-40 bg-[var(--bg)]/95 backdrop-blur-sm border-b border-[var(--border)] no-print">
      <div className="max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-12 h-16 flex items-center justify-between gap-6">
        {/* Zone 1: Pure typographic wordmark (or uploaded custom logo) */}
        <button
          type="button"
          onClick={() => navigate('store')}
          className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 cursor-pointer"
        >
          {settings?.logoUrl && (
            <img
              src={settings.logoUrl}
              alt=""
              referrerPolicy="no-referrer"
              className="h-6 w-6 object-contain shrink-0"
            />
          )}
          <span className="font-editorial text-xl sm:text-[22px] font-medium tracking-[-0.02em] text-[var(--text-primary)] whitespace-nowrap">
            {brandName}
          </span>
        </button>

        {/* Zone 2: Quiet single-line navigation links */}
        <nav className="hidden lg:flex items-center gap-8 text-[13px] text-[var(--text-secondary)]">
          {[
            { id: 'all', label: t('shop') },
            { id: 'featured', label: t('featuredProducts') },
            { id: 'new_arrival', label: t('newArrivals') },
            { id: 'special_offer', label: t('offers') },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNav(item.id)}
              className="py-1 border-b border-transparent hover:border-[var(--text-primary)] hover:text-[var(--text-primary)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {item.label}
            </button>
          ))}
        </nav>

        {/* Zone 3: Minimal editorial utility & Bag link */}
        <div className="flex items-center gap-4 sm:gap-5 shrink-0 text-[13px]">
          <button
            type="button"
            onClick={() => setLang(lang === 'en' ? 'km' : 'en')}
            aria-label="Switch language"
            className="hidden sm:inline-block text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {lang === 'en' ? 'ខ្មែរ' : 'EN'}
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? t('lightMode') : t('darkMode')}
            className="hidden sm:inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer shrink-0"
          >
            {theme === 'dark' ? <Sun className="h-[15px] w-[15px]" /> : <Moon className="h-[15px] w-[15px]" />}
          </button>

          <button
            type="button"
            onClick={handleAccountClick}
            className="hidden sm:inline-block text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {user ? user.name.split(' ')[0] : t('account')}
          </button>

          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="text-[var(--text-primary)] font-medium hover:opacity-70 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>{t('cart')}</span>
            <span className="font-store-mono ml-1.5 text-[12px]">({cartCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((o) => !o)}
            aria-label="Toggle menu"
            className="lg:hidden inline-flex items-center justify-center p-1 text-[var(--text-primary)] cursor-pointer shrink-0"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Minimal Mobile Drawer */}
      {mobileOpen && (
        <div className="lg:hidden border-t border-[var(--border)] bg-[var(--bg)] px-5 py-6 space-y-5">
          <div className="flex flex-col divide-y divide-[var(--border)]">
            {[
              { id: 'all', label: t('shop') },
              { id: 'featured', label: t('featuredProducts') },
              { id: 'new_arrival', label: t('newArrivals') },
              { id: 'special_offer', label: t('offers') },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className="py-3 text-left font-editorial text-lg text-[var(--text-primary)] cursor-pointer"
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-3 pt-4 border-t border-[var(--border)] text-xs text-[var(--text-secondary)]">
            <button
              type="button"
              onClick={() => setLang(lang === 'en' ? 'km' : 'en')}
              className="hover:text-[var(--text-primary)] cursor-pointer"
            >
              {lang === 'en' ? 'ភាសាខ្មែរ' : 'English'}
            </button>
            <button
              type="button"
              onClick={() => setCurrency(currency === 'USD' ? 'KHR' : 'USD')}
              className="font-store-mono hover:text-[var(--text-primary)] cursor-pointer"
            >
              {currency === 'USD' ? 'USD ($)' : 'KHR (៛)'}
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex items-center gap-1.5 hover:text-[var(--text-primary)] cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              {theme === 'dark' ? t('lightMode') : t('darkMode')}
            </button>
            <button
              type="button"
              onClick={handleAccountClick}
              className="hover:text-[var(--text-primary)] cursor-pointer"
            >
              {user ? user.name : t('account')}
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                if (canAccessAdmin(user)) navigate('admin');
                else openAuthModal('staff');
              }}
              className="text-[var(--text-primary)] underline underline-offset-4 cursor-pointer"
            >
              {t('adminPortal')}
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
