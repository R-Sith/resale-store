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
  const socials = settings?.socialLinks;
  const brandInitials = (settings?.businessNameEn || 'SN')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('') || 'SN';

  return (
    <footer className="border-t border-[var(--border)] bg-[var(--surface)] no-print">
      <div className="max-w-[1320px] mx-auto px-4 sm:px-6 py-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-8 text-sm">
        <div className="space-y-3 lg:col-span-5">
          <div className="flex items-center gap-2.5">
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
                className="h-7 w-7 rounded-md bg-[var(--accent)] text-[var(--btn-accent-text)] inline-flex items-center justify-center text-xs font-bold shrink-0"
              >
                {brandInitials}
              </span>
            )}
            <span className="text-lg font-bold tracking-[-0.02em] text-[var(--text-primary)]">
              {brandName}
            </span>
          </div>
          <p className="text-xs text-[var(--text-secondary)] max-w-sm leading-relaxed">{desc}</p>
        </div>

        <div className="space-y-2.5 lg:col-span-3">
          <h3 className="text-xs font-semibold text-[var(--text-primary)]">{t('contactUs')}</h3>
          <div className="text-xs text-[var(--text-secondary)] space-y-1.5">
            {settings?.phone && <p className="font-store-mono">{settings.phone}</p>}
            {settings?.email && <p>{settings.email}</p>}
            {settings?.address && <p>{settings.address}</p>}
          </div>
        </div>

        <div className="space-y-2.5 lg:col-span-2">
          <h3 className="text-xs font-semibold text-[var(--text-primary)]">{t('followUs')}</h3>
          <div className="flex flex-col items-start gap-1.5 text-xs text-[var(--text-secondary)]">
            {socials?.facebook && (
              <a
                href={socials.facebook}
                target="_blank"
                rel="noreferrer"
                className="hover:text-[var(--accent-text)] transition-colors"
              >
                Facebook
              </a>
            )}
            {socials?.telegram && (
              <a
                href={socials.telegram}
                target="_blank"
                rel="noreferrer"
                className="hover:text-[var(--accent-text)] transition-colors"
              >
                Telegram
              </a>
            )}
            {socials?.instagram && (
              <a
                href={socials.instagram}
                target="_blank"
                rel="noreferrer"
                className="hover:text-[var(--accent-text)] transition-colors"
              >
                Instagram
              </a>
            )}
            {socials?.tiktok && (
              <a
                href={socials.tiktok}
                target="_blank"
                rel="noreferrer"
                className="hover:text-[var(--accent-text)] transition-colors"
              >
                TikTok
              </a>
            )}
          </div>
        </div>

        <div className="space-y-2.5 lg:col-span-2">
          <h3 className="text-xs font-semibold text-[var(--text-primary)]">{lang === 'km' ? 'ហាង' : 'Store'}</h3>
          <div className="flex flex-col items-start gap-1.5 text-xs text-[var(--text-secondary)]">
            <button
              type="button"
              onClick={() => setCurrency(currency === 'USD' ? 'KHR' : 'USD')}
              className="font-store-mono hover:text-[var(--accent-text)] transition-colors cursor-pointer"
            >
              {currency === 'USD' ? 'USD ($)' : 'KHR (៛)'} · {settings?.exchangeRateKhr?.toLocaleString() || '4,100'}
            </button>
            <button
              type="button"
              onClick={() => setLang(lang === 'en' ? 'km' : 'en')}
              className="hover:text-[var(--accent-text)] transition-colors cursor-pointer"
            >
              {lang === 'en' ? 'ភាសាខ្មែរ' : 'English'}
            </button>
            <button
              type="button"
              onClick={() => {
                if (canAccessAdmin(user)) navigate('admin');
                else openAuthModal('staff');
              }}
              className="pt-1 text-xs font-medium text-[var(--accent-text)] hover:underline underline-offset-4 cursor-pointer"
            >
              {t('adminPortal')}
            </button>
          </div>
        </div>
      </div>

      <div className="border-t border-[var(--border)] bg-[var(--bg)]">
        <div className="max-w-[1320px] mx-auto py-4 px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
          <span>© {new Date().getFullYear()} {brandName}. {t('rightsReserved')}</span>
          <span>{settings?.address || ''}</span>
        </div>
      </div>
    </footer>
  );
}
