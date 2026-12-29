import React from 'react';
import { useApp } from '../../context/AppContext';
import { canAccessAdmin } from '../../shared/permissions';

export function StoreFooter() {
  const { settings, lang, setLang, currency, setCurrency, t, user, openAuthModal, navigate } = useApp();
  const brandName =
    lang === 'km' && settings?.businessNameKm
      ? settings.businessNameKm
      : settings?.businessNameEn || 'Store Name';
  const desc =
    lang === 'km' && settings?.descriptionKm
      ? settings.descriptionKm
      : settings?.descriptionEn || '';

  return (
    <footer className="border-t border-[var(--border)] bg-[var(--surface)] no-print">
      <div className="max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-12 py-14 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-10 text-[13px]">
        <div className="space-y-3 lg:col-span-5">
          <div className="flex items-center gap-2.5">
            {settings?.logoUrl && (
              <img
                src={settings.logoUrl}
                alt=""
                referrerPolicy="no-referrer"
                className="h-6 w-6 object-contain shrink-0"
              />
            )}
            <span className="font-editorial text-2xl font-normal tracking-[-0.02em] text-[var(--text-primary)]">
              {brandName}
            </span>
          </div>
          <p className="text-[13px] text-[var(--text-secondary)] max-w-sm leading-relaxed">{desc}</p>
        </div>

        <div className="space-y-3 lg:col-span-3">
          <h3 className="text-[12px] font-medium text-[var(--text-primary)]">{t('contactUs')}</h3>
          <div className="text-[13px] text-[var(--text-secondary)] space-y-1.5">
            {settings?.phone && <p className="font-store-mono">{settings.phone}</p>}
            {settings?.email && <p>{settings.email}</p>}
            {settings?.address && <p>{settings.address}</p>}
          </div>
        </div>

        <div className="space-y-3 lg:col-span-2">
          <h3 className="text-[12px] font-medium text-[var(--text-primary)]">{t('followUs')}</h3>
          <div className="flex flex-col items-start gap-1.5 text-[13px] text-[var(--text-secondary)]">
            {settings?.socialLinks.facebook && (
              <a
                href={settings.socialLinks.facebook}
                target="_blank"
                rel="noreferrer"
                className="hover:text-[var(--text-primary)] transition-colors"
              >
                Facebook
              </a>
            )}
            {settings?.socialLinks.telegram && (
              <a
                href={settings.socialLinks.telegram}
                target="_blank"
                rel="noreferrer"
                className="hover:text-[var(--text-primary)] transition-colors"
              >
                Telegram
              </a>
            )}
            {settings?.socialLinks.instagram && (
              <a
                href={settings.socialLinks.instagram}
                target="_blank"
                rel="noreferrer"
                className="hover:text-[var(--text-primary)] transition-colors"
              >
                Instagram
              </a>
            )}
          </div>
        </div>

        <div className="space-y-3 lg:col-span-2">
          <h3 className="text-[12px] font-medium text-[var(--text-primary)]">Store</h3>
          <div className="flex flex-col items-start gap-1.5 text-[13px] text-[var(--text-secondary)]">
            <button
              type="button"
              onClick={() => setCurrency(currency === 'USD' ? 'KHR' : 'USD')}
              className="font-store-mono hover:text-[var(--text-primary)] transition-colors cursor-pointer"
            >
              {currency === 'USD' ? 'USD ($)' : 'KHR (៛)'} · {settings?.exchangeRateKhr.toLocaleString() || '4,100'}
            </button>
            <button
              type="button"
              onClick={() => setLang(lang === 'en' ? 'km' : 'en')}
              className="hover:text-[var(--text-primary)] transition-colors cursor-pointer"
            >
              {lang === 'en' ? 'ភាសាខ្មែរ' : 'English'}
            </button>
            <button
              type="button"
              onClick={() => {
                if (canAccessAdmin(user)) navigate('admin');
                else openAuthModal('staff');
              }}
              className="pt-2 text-[12px] text-[var(--text-primary)] underline underline-offset-4 hover:opacity-70 transition-opacity cursor-pointer"
            >
              {t('adminPortal')}
            </button>
          </div>
        </div>
      </div>

      <div className="border-t border-[var(--border)] py-5 px-5 sm:px-8 lg:px-12 max-w-[1440px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-[12px] text-[var(--text-secondary)]">
        <span>© {new Date().getFullYear()} {brandName}. {t('rightsReserved')}</span>
        <span>{settings?.address || ''}</span>
      </div>
    </footer>
  );
}
