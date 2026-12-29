import React, { useRef, useState } from 'react';
import { Eraser, Plus, Trash2, Upload } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiRequest, uploadImageFile } from '../../lib/api';
import { stripLogoBackgroundToPngBlob } from '../../lib/removeBg';
import { ALL_PERMISSIONS, ROLE_DEFAULT_PERMISSIONS, STAFF_ROLES } from '../../shared/permissions';
import { PERMISSION_LABELS, ROLE_LABELS } from '../../shared/i18n';
import type { BusinessSettings, CurrencyCode, Language, PermissionKey, ThemeMode, UserRole } from '../../shared/types';
import { BrandLogoMark, Modal } from '../common/UI';
import type { AdminBootstrapData } from './adminTypes';

export function UsersRolesView({
  data,
  onReload,
}: {
  data: AdminBootstrapData;
  onReload: () => Promise<void>;
}) {
  const { lang, t, pushToast } = useApp();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('inventory_manager');
  const [perms, setPerms] = useState<PermissionKey[]>(ROLE_DEFAULT_PERMISSIONS.inventory_manager);
  const [saving, setSaving] = useState(false);

  const togglePerm = (perm: PermissionKey) => {
    setPerms((prev) => (prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]));
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({ name, email, password, role, permissions: perms }),
      });
      await onReload();
      setOpen(false);
      setName('');
      setEmail('');
      setPassword('');
      pushToast(t('successSaved'), 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : t('errorGeneric'), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">{t('navUsers')}</h2>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-black text-xs font-semibold cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          {t('createStaffUser')}
        </button>
      </div>

      <div className="overflow-x-auto border border-[var(--border)] rounded-xl bg-[var(--surface)]">
        <table className="w-full text-left text-xs min-w-[640px]">
          <thead className="border-b border-[var(--border)] text-[var(--text-secondary)]">
            <tr>
              <th className="py-3 px-4 font-medium">{t('fullName')}</th>
              <th className="py-3 px-3 font-medium">{t('email')}</th>
              <th className="py-3 px-3 font-medium">{t('role')}</th>
              <th className="py-3 px-3 font-medium">{t('permissions')}</th>
              <th className="py-3 px-4 font-medium">{t('status')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {data.users.map((u) => (
              <tr key={u.id}>
                <td className="py-3 px-4 font-medium">{u.name}</td>
                <td className="py-3 px-3 text-[var(--text-secondary)]">{u.email}</td>
                <td className="py-3 px-3">{ROLE_LABELS[u.role]?.[lang] || u.role}</td>
                <td className="py-3 px-3 font-mono text-[var(--text-secondary)]">{u.permissions.length} granted</td>
                <td className="py-3 px-4">{u.active ? t('active') : t('hidden')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title={t('createStaffUser')} size="md">
        <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              placeholder={t('fullName')}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
            />
            <input
              type="email"
              required
              placeholder={t('email')}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
            />
            <input
              type="password"
              required
              minLength={6}
              placeholder={t('password')}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
            />
            <select
              value={role}
              onChange={(e) => {
                const nextRole = e.target.value as UserRole;
                setRole(nextRole);
                setPerms([...ROLE_DEFAULT_PERMISSIONS[nextRole]]);
              }}
              className="px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
            >
              {STAFF_ROLES.map((r) => (
                <option key={r} value={r}>{ROLE_LABELS[r]?.[lang] || r}</option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <span className="text-xs font-medium text-[var(--text-secondary)]">{t('permissions')}</span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-52 overflow-y-auto p-3 rounded-lg border border-[var(--border)] bg-[var(--bg)]">
              {ALL_PERMISSIONS.map((perm) => (
                <label key={perm} className="flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={role === 'super_admin' || perms.includes(perm)}
                    disabled={role === 'super_admin'}
                    onChange={() => togglePerm(perm)}
                  />
                  <span>{PERMISSION_LABELS[perm]?.[lang] || perm}</span>
                </label>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 rounded-lg bg-[var(--accent)] text-black text-xs font-semibold cursor-pointer"
          >
            {saving ? t('loading') : t('save')}
          </button>
        </form>
      </Modal>
    </div>
  );
}

export function ActivityLogsView({ data }: { data: AdminBootstrapData }) {
  const { t } = useApp();
  return (
    <div className="space-y-5">
      <h2 className="text-lg font-bold">{t('activityLogsTitle')}</h2>
      <div className="overflow-x-auto border border-[var(--border)] rounded-xl bg-[var(--surface)]">
        <table className="w-full text-left text-xs min-w-[720px]">
          <thead className="border-b border-[var(--border)] text-[var(--text-secondary)]">
            <tr>
              <th className="py-3 px-4 font-medium">{t('date')}</th>
              <th className="py-3 px-3 font-medium">{t('employee')}</th>
              <th className="py-3 px-3 font-medium">{t('actions')}</th>
              <th className="py-3 px-3 font-medium">Entity</th>
              <th className="py-3 px-3 font-medium">Details</th>
              <th className="py-3 px-4 font-medium">IP</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {data.activityLogs.map((log) => (
              <tr key={log.id}>
                <td className="py-3 px-4 font-mono text-[var(--text-secondary)] whitespace-nowrap">
                  {log.createdAt.slice(0, 19).replace('T', ' ')}
                </td>
                <td className="py-3 px-3 font-medium">{log.actorName}</td>
                <td className="py-3 px-3 font-mono text-[#16A34A] dark:text-[#2BFF00]">{log.action}</td>
                <td className="py-3 px-3 font-mono text-[var(--text-secondary)]">{log.entityType}:{log.entityId}</td>
                <td className="py-3 px-3 text-[var(--text-secondary)] max-w-[260px] truncate">
                  {log.newValue || log.previousValue || '-'}
                </td>
                <td className="py-3 px-4 font-mono text-[var(--text-secondary)]">{log.ipAddress}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function SettingsView({
  data,
  onReload,
}: {
  data: AdminBootstrapData;
  onReload: () => Promise<void>;
}) {
  const { t, user, refreshCatalog, setLang, setTheme, setCurrency, pushToast } = useApp();
  const [form, setForm] = useState<BusinessSettings>(data.settings);
  const [saving, setSaving] = useState(false);
  const [removingBg, setRemovingBg] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetConfirm, setResetConfirm] = useState('');
  const [resetting, setResetting] = useState(false);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  const handleUploadLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const url = await uploadImageFile(file, false, {
        preserveTransparency: true,
        maxDimension: 640,
      });
      setForm((prev) => ({ ...prev, logoUrl: url }));
      pushToast(t('successSaved'), 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : t('errorGeneric'), 'error');
    }
  };

  const handleRemoveLogoBg = async () => {
    if (!form.logoUrl) return;
    setRemovingBg(true);
    try {
      const transparentBlob = await stripLogoBackgroundToPngBlob(form.logoUrl, 46);
      const url = await uploadImageFile(transparentBlob, false, {
        preserveTransparency: true,
        maxDimension: 640,
      });
      setForm((prev) => ({ ...prev, logoUrl: url }));
      pushToast('Background removed! Click Save Settings to apply.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : t('errorGeneric'), 'error');
    } finally {
      setRemovingBg(false);
    }
  };

  const handleResetData = async () => {
    if (resetConfirm.trim() !== 'RESET') {
      pushToast('Please type RESET to confirm.', 'error');
      return;
    }
    setResetting(true);
    try {
      await apiRequest('/api/admin/reset-data', {
        method: 'POST',
        body: JSON.stringify({ confirm: 'RESET' }),
      });
      setResetOpen(false);
      setResetConfirm('');
      await onReload();
      await refreshCatalog();
      pushToast('All store data has been reset to 0.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : t('errorGeneric'), 'error');
    } finally {
      setResetting(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify(form),
      });
      await onReload();
      await refreshCatalog();
      pushToast(t('successSaved'), 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : t('errorGeneric'), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSave(e)} className="space-y-6 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">{t('settingsTitle')}</h2>
        <button
          type="submit"
          disabled={saving}
          className="px-6 py-2.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-black text-xs font-semibold cursor-pointer"
        >
          {saving ? t('loading') : t('saveSettings')}
        </button>
      </div>

      {/* Branding (editable temporary business name, logo, favicon!) */}
      <section className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-5 space-y-4">
        <h3 className="text-sm font-semibold">{t('brandingSection')}</h3>
        <div className="flex flex-wrap items-center gap-3">
          <BrandLogoMark logoUrl={form.logoUrl} name={form.businessNameEn} />
          <button
            type="button"
            onClick={() => logoInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-[var(--border)] text-xs cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" />
            {t('uploadPhoto')} ({t('logoUrl')})
          </button>
          {form.logoUrl && (
            <>
              <button
                type="button"
                disabled={removingBg}
                onClick={() => void handleRemoveLogoBg()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--border)] text-xs font-medium hover:border-[var(--accent)] disabled:opacity-50 cursor-pointer"
              >
                <Eraser className="h-3.5 w-3.5" />
                {removingBg ? t('loading') : 'Remove Background'}
              </button>
              <button
                type="button"
                onClick={() => setForm((p) => ({ ...p, logoUrl: '' }))}
                className="text-xs text-red-500 cursor-pointer"
              >
                {t('reset')}
              </button>
            </>
          )}
          <input
            ref={logoInputRef}
            type="file"
            accept="image/png,image/webp,image/jpeg"
            className="hidden"
            onChange={(e) => void handleUploadLogo(e)}
          />
        </div>
        <p className="text-[11px] text-[var(--text-secondary)]">
          PNG or WebP transparent logos keep no background automatically. For logos with a solid black or white box, click Remove Background then Save Settings.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block space-y-1">
            <span className="text-xs text-[var(--text-secondary)]">{t('businessNameEn')}</span>
            <input
              type="text"
              value={form.businessNameEn}
              onChange={(e) => setForm((p) => ({ ...p, businessNameEn: e.target.value }))}
              className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[var(--text-secondary)]">{t('businessNameKm')}</span>
            <input
              type="text"
              value={form.businessNameKm}
              onChange={(e) => setForm((p) => ({ ...p, businessNameKm: e.target.value }))}
              className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[var(--text-secondary)]">{t('taglineEn')}</span>
            <input
              type="text"
              value={form.taglineEn}
              onChange={(e) => setForm((p) => ({ ...p, taglineEn: e.target.value }))}
              className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[var(--text-secondary)]">{t('taglineKm')}</span>
            <input
              type="text"
              value={form.taglineKm}
              onChange={(e) => setForm((p) => ({ ...p, taglineKm: e.target.value }))}
              className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[var(--text-secondary)]">{t('phone')}</span>
            <input
              type="text"
              value={form.phone}
              onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
              className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm font-mono"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[var(--text-secondary)]">{t('email')}</span>
            <input
              type="text"
              value={form.email}
              onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
              className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
            />
          </label>
          <label className="block space-y-1 sm:col-span-2">
            <span className="text-xs text-[var(--text-secondary)]">{t('address')}</span>
            <input
              type="text"
              value={form.address}
              onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))}
              className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
            />
          </label>
          <label className="block space-y-1 sm:col-span-2">
            <span className="text-xs text-[var(--text-secondary)]">{t('faviconUrl')}</span>
            <input
              type="text"
              value={form.faviconUrl}
              onChange={(e) => setForm((p) => ({ ...p, faviconUrl: e.target.value }))}
              placeholder="https://... or /api/uploads/..."
              className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm font-mono"
            />
          </label>
        </div>
      </section>

      {/* Currency, Exchange Rate, Tax & Delivery */}
      <section className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-5 space-y-4">
        <h3 className="text-sm font-semibold">{t('currencySection')}</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <label className="block space-y-1">
            <span className="text-xs text-[var(--text-secondary)]">{t('defaultCurrency')}</span>
            <select
              value={form.defaultCurrency}
              onChange={(e) => {
                const c = e.target.value as CurrencyCode;
                setForm((p) => ({ ...p, defaultCurrency: c }));
                setCurrency(c);
              }}
              className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm font-mono"
            >
              <option value="USD">USD ($)</option>
              <option value="KHR">KHR (៛)</option>
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[var(--text-secondary)]">{t('exchangeRateLabel')}</span>
            <input
              type="number"
              min="1000"
              max="20000"
              value={form.exchangeRateKhr}
              onChange={(e) => setForm((p) => ({ ...p, exchangeRateKhr: Number(e.target.value) || 4100 }))}
              className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm font-mono"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[var(--text-secondary)]">{t('invoicePrefix')}</span>
            <input
              type="text"
              value={form.invoicePrefix}
              onChange={(e) => setForm((p) => ({ ...p, invoicePrefix: e.target.value }))}
              className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm font-mono"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[var(--text-secondary)]">{t('defaultDeliveryFee')}</span>
            <input
              type="number"
              step="0.5"
              min="0"
              value={form.deliveryFeeUsd}
              onChange={(e) => setForm((p) => ({ ...p, deliveryFeeUsd: Number(e.target.value) || 0 }))}
              className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm font-mono"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[var(--text-secondary)]">{t('freeDeliveryThreshold')}</span>
            <input
              type="number"
              min="0"
              value={form.freeDeliveryThresholdUsd}
              onChange={(e) => setForm((p) => ({ ...p, freeDeliveryThresholdUsd: Number(e.target.value) || 0 }))}
              className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm font-mono"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[var(--text-secondary)]">{t('defaultLowStock')}</span>
            <input
              type="number"
              min="0"
              value={form.lowStockThreshold}
              onChange={(e) => setForm((p) => ({ ...p, lowStockThreshold: Number(e.target.value) || 0 }))}
              className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm font-mono"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-6 pt-2 border-t border-[var(--border)] text-xs">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={form.taxEnabled}
              onChange={(e) => setForm((p) => ({ ...p, taxEnabled: e.target.checked }))}
            />
            <span>{t('enableTax')}</span>
          </label>
          {form.taxEnabled && (
            <label className="flex items-center gap-2">
              <span className="text-[var(--text-secondary)]">{t('taxRate')}</span>
              <input
                type="number"
                step="0.1"
                min="0"
                max="50"
                value={form.taxRatePercent}
                onChange={(e) => setForm((p) => ({ ...p, taxRatePercent: Number(e.target.value) || 0 }))}
                className="w-20 px-2 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] font-mono"
              />
            </label>
          )}
        </div>
      </section>

      {/* Defaults */}
      <section className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-5 space-y-4">
        <h3 className="text-sm font-semibold">{t('defaultsSection')}</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block space-y-1">
            <span className="text-xs text-[var(--text-secondary)]">Language</span>
            <select
              value={form.defaultLanguage}
              onChange={(e) => {
                const l = e.target.value as Language;
                setForm((p) => ({ ...p, defaultLanguage: l }));
                setLang(l);
              }}
              className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
            >
              <option value="en">English</option>
              <option value="km">ខ្មែរ (Khmer)</option>
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[var(--text-secondary)]">Theme</span>
            <select
              value={form.defaultTheme}
              onChange={(e) => {
                const th = e.target.value as ThemeMode;
                setForm((p) => ({ ...p, defaultTheme: th }));
                setTheme(th);
              }}
              className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm"
            >
              <option value="dark">{t('darkMode')}</option>
              <option value="light">{t('lightMode')}</option>
            </select>
          </label>
        </div>
      </section>

      {/* Payment Methods */}
      <section className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-5 space-y-4">
        <h3 className="text-sm font-semibold">{t('paymentMethodsSection')}</h3>
        {(['cash_on_delivery', 'bank_transfer', 'manual_confirmation'] as const).map((key) => {
          const pm = form.paymentMethods[key];
          return (
            <div key={key} className="p-4 rounded-lg border border-[var(--border)] space-y-3">
              <label className="flex items-center gap-2 text-sm font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={pm.enabled}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      paymentMethods: {
                        ...p.paymentMethods,
                        [key]: { ...p.paymentMethods[key], enabled: e.target.checked },
                      },
                    }))
                  }
                />
                <span>{pm.labelEn}</span>
              </label>
              {key === 'bank_transfer' && (
                <input
                  type="text"
                  value={pm.accountInfo || ''}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      paymentMethods: {
                        ...p.paymentMethods,
                        [key]: { ...p.paymentMethods[key], accountInfo: e.target.value },
                      },
                    }))
                  }
                  placeholder="Account Name | Account #"
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-xs font-mono"
                />
              )}
            </div>
          );
        })}
      </section>

      {/* Read-only Cloudflare Database & Storage Status (configured via environment secrets, no key inputs in UI) */}
      <section className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-5 space-y-3">
        <div className="space-y-1">
          <h3 className="text-sm font-semibold">Cloudflare Storage (D1 SQL / KV / R2)</h3>
          <p className="text-xs text-[var(--text-secondary)]">
            Configure server environment secrets (<span className="font-mono">CLOUDFLARE_ACCOUNT_ID</span>, <span className="font-mono">CLOUDFLARE_API_TOKEN</span>, <span className="font-mono">CLOUDFLARE_D1_DATABASE_ID</span>, <span className="font-mono">CLOUDFLARE_KV_NAMESPACE_ID</span>, <span className="font-mono">CLOUDFLARE_R2_BUCKET_NAME</span>) to activate live Cloudflare storage. Until then, data saves to the built-in persistent server database.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] flex items-center justify-between gap-2">
            <span className="font-medium">D1 SQL Database</span>
            <span className={data.storageStatus?.d1Connected ? 'text-[#16A34A] dark:text-[#2BFF00] font-medium' : 'text-[var(--text-secondary)]'}>
              {data.storageStatus?.d1Connected ? 'Connected' : 'Local Fallback'}
            </span>
          </div>
          <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] flex items-center justify-between gap-2">
            <span className="font-medium">KV Edge Cache</span>
            <span className={data.storageStatus?.kvConnected ? 'text-[#16A34A] dark:text-[#2BFF00] font-medium' : 'text-[var(--text-secondary)]'}>
              {data.storageStatus?.kvConnected ? 'Connected' : 'Standby'}
            </span>
          </div>
          <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] flex items-center justify-between gap-2">
            <span className="font-medium">R2 Media Bucket</span>
            <span className={data.storageStatus?.r2Connected ? 'text-[#16A34A] dark:text-[#2BFF00] font-medium' : 'text-[var(--text-secondary)]'}>
              {data.storageStatus?.r2Connected ? 'Connected' : 'Local Disk'}
            </span>
          </div>
        </div>
      </section>

      {user?.role === 'super_admin' && (
        <section className="bg-[var(--surface)] border border-red-500/40 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-red-500">Reset All Data to 0</h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Clears all categories, products, stock movements, orders, purchases, suppliers, expenses, capital, working capital, and logs. Keeps your Admin account and store branding/settings.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setResetConfirm('');
              setResetOpen(true);
            }}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg border border-red-500/50 text-red-500 hover:bg-red-500/10 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Reset to 0
          </button>
        </section>
      )}

      <Modal open={resetOpen} onClose={() => setResetOpen(false)} title="Reset All Data to 0" size="sm">
        <div className="space-y-4">
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            This permanently deletes all products, categories, stock history, orders, purchases, suppliers, capital entries, expenses, working capital balances, and audit logs. Your Admin login and branding settings will be kept.
          </p>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[var(--text-primary)]">
              Type <span className="font-mono font-bold">RESET</span> to confirm
            </span>
            <input
              type="text"
              value={resetConfirm}
              onChange={(e) => setResetConfirm(e.target.value)}
              placeholder="RESET"
              className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm font-mono"
            />
          </label>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setResetOpen(false)}
              className="px-4 py-2 rounded-lg border border-[var(--border)] text-xs cursor-pointer"
            >
              {t('cancel')}
            </button>
            <button
              type="button"
              disabled={resetting || resetConfirm.trim() !== 'RESET'}
              onClick={() => void handleResetData()}
              className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-40 cursor-pointer"
            >
              {resetting ? t('loading') : 'Confirm Reset'}
            </button>
          </div>
        </div>
      </Modal>
    </form>
  );
}
