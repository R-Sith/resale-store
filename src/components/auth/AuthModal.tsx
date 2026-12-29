import React, { useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { apiRequest } from '../../lib/api';
import type { PublicUser } from '../../shared/types';
import { Modal } from '../common/UI';

export function AuthModal() {
  const {
    authModalOpen,
    authModalMode,
    closeAuthModal,
    adminClaimed,
    requiresSetupPasscode,
    setSession,
    navigate,
    pushToast,
    t,
  } = useApp();

  const [tab, setTab] = useState<'login' | 'register' | 'setup'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [passcode, setPasscode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!authModalOpen) return;
    setError(null);
    if (authModalMode === 'setup' && !adminClaimed) {
      setTab('setup');
    } else {
      setTab('login');
    }
  }, [authModalOpen, authModalMode, adminClaimed]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (tab === 'setup') {
        const res = await apiRequest<{ token: string; user: PublicUser }>('/api/auth/setup-admin', {
          method: 'POST',
          body: JSON.stringify({ name, email, password, passcode: passcode || undefined }),
        });
        setSession(res.token, res.user);
        pushToast(t('successSaved'), 'success');
        closeAuthModal();
        navigate('admin');
      } else if (tab === 'register') {
        const res = await apiRequest<{ token: string; user: PublicUser }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({ name, email, password, phone }),
        });
        setSession(res.token, res.user);
        pushToast(t('successSaved'), 'success');
        closeAuthModal();
      } else {
        const res = await apiRequest<{ token: string; user: PublicUser }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        setSession(res.token, res.user);
        closeAuthModal();
        if (authModalMode === 'staff' && res.user.role !== 'customer') {
          navigate('admin');
        } else if (authModalMode === 'customer' && res.user.role !== 'customer') {
          navigate('admin');
        }
      }
      setPassword('');
      setPasscode('');
    } catch (err) {
      setError(err instanceof Error ? err.message : t('errorGeneric'));
    } finally {
      setSubmitting(false);
    }
  };

  const title =
    tab === 'setup'
      ? t('adminSetupTitle')
      : authModalMode === 'staff'
        ? t('staffSignIn')
        : tab === 'register'
          ? t('register')
          : t('signIn');

  return (
    <Modal open={authModalOpen} onClose={closeAuthModal} title={title} size="sm">
      <div className="space-y-5">
        {authModalMode === 'customer' && tab !== 'setup' && (
          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[var(--surface-subtle)] border border-[var(--border)]">
            <button
              type="button"
              onClick={() => {
                setTab('login');
                setError(null);
              }}
              className={`py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                tab === 'login'
                  ? 'bg-[var(--surface)] text-[var(--text-primary)] border border-[var(--border)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {t('signIn')}
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('register');
                setError(null);
              }}
              className={`py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                tab === 'register'
                  ? 'bg-[var(--surface)] text-[var(--text-primary)] border border-[var(--border)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {t('register')}
            </button>
          </div>
        )}

        {tab === 'setup' && (
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            {t('adminSetupDesc')}
          </p>
        )}

        {!adminClaimed && authModalMode === 'staff' && tab === 'login' && (
          <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] flex items-center justify-between gap-3">
            <span className="text-xs text-[var(--text-secondary)]">{t('adminSetupTitle')}</span>
            <button
              type="button"
              onClick={() => setTab('setup')}
              className="text-xs font-semibold text-[var(--accent-text)] whitespace-nowrap cursor-pointer"
            >
              {t('createAdminBtn')}
            </button>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="p-3 rounded-lg border border-red-500/50 bg-red-500/10 text-red-500 text-xs"
          >
            {error}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {(tab === 'register' || tab === 'setup') && (
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[var(--text-secondary)]">{t('fullName')}</span>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm text-[var(--text-primary)] focus:border-[var(--accent-text)]"
                placeholder="Sokha Dara"
              />
            </label>
          )}

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[var(--text-secondary)]">{t('email')}</span>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm text-[var(--text-primary)] focus:border-[var(--accent-text)]"
              placeholder="you@example.com"
            />
          </label>

          {tab === 'register' && (
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[var(--text-secondary)]">{t('phone')}</span>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm text-[var(--text-primary)] focus:border-[var(--accent-text)]"
                placeholder="+855 12 345 678"
              />
            </label>
          )}

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[var(--text-secondary)]">{t('password')}</span>
            <input
              type="password"
              required
              minLength={tab === 'login' ? 1 : 6}
              autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm text-[var(--text-primary)] focus:border-[var(--accent-text)]"
              placeholder="••••••"
            />
          </label>

          {tab === 'setup' && requiresSetupPasscode && (
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[var(--text-secondary)]">{t('adminPasscode')}</span>
              <input
                type="password"
                required
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-sm text-[var(--text-primary)]"
              />
            </label>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--btn-accent-text)] text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
          >
            {submitting
              ? t('loading')
              : tab === 'setup'
                ? t('createAdminBtn')
                : tab === 'register'
                  ? t('register')
                  : t('signIn')}
          </button>
        </form>
      </div>
    </Modal>
  );
}
