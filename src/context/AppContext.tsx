import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { apiRequest, setAuthToken } from '../lib/api';
import { formatMoney, getEffectiveSellingPrice } from '../shared/accounting';
import { t as translate, type TranslationKey } from '../shared/i18n';
import { buildAppHash, parseAppHash, type AppRoute } from '../shared/routing';
import type {
  BusinessSettings,
  Category,
  CurrencyCode,
  Language,
  Product,
  PublicUser,
  ThemeMode,
} from '../shared/types';

export interface CartItem {
  productId: string;
  name: string;
  nameKm?: string;
  sku: string;
  image?: string;
  unitPrice: number;
  quantity: number;
  maxStock: number;
  variationLabel?: string;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
}

interface AppContextValue {
  lang: Language;
  setLang: (lang: Language) => void;
  t: (key: TranslationKey) => string;
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  currency: CurrencyCode;
  setCurrency: (currency: CurrencyCode) => void;
  money: (amountUsd: number, opts?: { compact?: boolean }) => string;
  settings: BusinessSettings | null;
  categories: Category[];
  products: Product[];
  heroImage: string;
  catalogLoading: boolean;
  catalogError: string | null;
  refreshCatalog: () => Promise<void>;
  user: PublicUser | null;
  adminClaimed: boolean;
  requiresSetupPasscode: boolean;
  setSession: (token: string | null, user: PublicUser | null) => void;
  logout: () => Promise<void>;
  refreshAuthStatus: () => Promise<void>;
  cart: CartItem[];
  cartCount: number;
  cartSubtotal: number;
  addToCart: (product: Product, qty?: number, variationLabel?: string, priceDelta?: number) => void;
  updateCartQty: (productId: string, qty: number, variationLabel?: string) => void;
  removeFromCart: (productId: string, variationLabel?: string) => void;
  clearCart: () => void;
  cartOpen: boolean;
  setCartOpen: (open: boolean) => void;
  authModalOpen: boolean;
  authModalMode: 'customer' | 'staff' | 'setup';
  openAuthModal: (mode: 'customer' | 'staff' | 'setup') => void;
  closeAuthModal: () => void;
  route: AppRoute;
  activeProductId: string | null;
  navigate: (route: Exclude<AppRoute, 'product'>) => void;
  openProduct: (productId: string) => void;
  pushToast: (text: string, type?: 'success' | 'error' | 'info') => void;
  dismissToast: (id: string) => void;
  toasts: ToastMessage[];
}

const AppContext = createContext<AppContextValue | null>(null);

const LANG_KEY = 'resale_pref_lang';
const THEME_KEY = 'resale_pref_theme';
const CURRENCY_KEY = 'resale_pref_currency';
const CART_KEY = 'resale_shopping_cart';

function readStored<T extends string>(key: string, allowed: T[], fallback: T): T {
  try {
    const val = localStorage.getItem(key) as T | null;
    return val && allowed.includes(val) ? val : fallback;
  } catch {
    return fallback;
  }
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Language>(() => readStored(LANG_KEY, ['en', 'km'], 'en'));
  const [theme, setThemeState] = useState<ThemeMode>(() => readStored(THEME_KEY, ['dark', 'light'], 'light'));
  const [currency, setCurrencyState] = useState<CurrencyCode>(() => readStored(CURRENCY_KEY, ['USD', 'KHR'], 'USD'));

  const [settings, setSettings] = useState<BusinessSettings | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [heroImage, setHeroImage] = useState<string>('');
  const [catalogLoading, setCatalogLoading] = useState<boolean>(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [user, setUser] = useState<PublicUser | null>(null);
  const [adminClaimed, setAdminClaimed] = useState<boolean>(true);
  const [requiresSetupPasscode, setRequiresSetupPasscode] = useState<boolean>(false);

  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const raw = localStorage.getItem(CART_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [cartOpen, setCartOpen] = useState(false);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'customer' | 'staff' | 'setup'>('customer');

  const initialRoute = useMemo(() => parseAppHash(window.location.hash), []);
  const [route, setRoute] = useState<AppRoute>(initialRoute.route);
  const [activeProductId, setActiveProductId] = useState<string | null>(initialRoute.productId);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback((text: string, type: 'success' | 'error' | 'info' = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3600);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  // Apply dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore storage failure
    }
  }, [theme]);

  // Apply lang attribute for Khmer typography
  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      localStorage.setItem(LANG_KEY, lang);
    } catch {
      // ignore storage failure
    }
  }, [lang]);

  useEffect(() => {
    try {
      localStorage.setItem(CURRENCY_KEY, currency);
    } catch {
      // ignore
    }
  }, [currency]);

  // Persist cart only (never sensitive auth tokens)
  useEffect(() => {
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(cart));
    } catch {
      // ignore
    }
  }, [cart]);

  // Sync dynamic branding (title + favicon) from Admin Settings
  useEffect(() => {
    if (!settings) return;
    const brandName = lang === 'km' && settings.businessNameKm ? settings.businessNameKm : settings.businessNameEn;
    document.title = `${brandName} — ${lang === 'km' ? settings.taglineKm : settings.taglineEn}`;
    if (settings.faviconUrl) {
      let link = document.querySelector<HTMLLinkElement>("link[rel='icon']");
      if (!link) {
        link = document.createElement('link');
        link.rel = 'icon';
        document.head.appendChild(link);
      }
      link.href = settings.faviconUrl;
    }
  }, [settings, lang]);

  const setLang = useCallback((next: Language) => setLangState(next), []);
  const setTheme = useCallback((next: ThemeMode) => setThemeState(next), []);
  const toggleTheme = useCallback(() => setThemeState((p) => (p === 'dark' ? 'light' : 'dark')), []);
  const setCurrency = useCallback((next: CurrencyCode) => setCurrencyState(next), []);

  const refreshCatalog = useCallback(async () => {
    setCatalogLoading(true);
    setCatalogError(null);
    try {
      const data = await apiRequest<{
        heroImage?: string;
        settings?: BusinessSettings;
        categories?: Category[];
        products?: Product[];
        adminClaimed?: boolean;
      } | null>('/api/public/catalog');
      if (!data || typeof data !== 'object' || !data.settings) {
        throw new Error('Could not load store settings from the server.');
      }
      setSettings(data.settings);
      setCategories(Array.isArray(data.categories) ? data.categories : []);
      setProducts(Array.isArray(data.products) ? data.products : []);
      setHeroImage(typeof data.heroImage === 'string' ? data.heroImage : '');
      setAdminClaimed(Boolean(data.adminClaimed));
    } catch (err) {
      setCatalogError(err instanceof Error ? err.message : 'Failed to load catalog.');
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  const refreshAuthStatus = useCallback(async () => {
    try {
      const status = await apiRequest<{
        adminClaimed?: boolean;
        requiresSetupPasscode?: boolean;
        user?: PublicUser | null;
      } | null>('/api/auth/status');
      if (!status || typeof status !== 'object') return;
      if (typeof status.adminClaimed === 'boolean') {
        setAdminClaimed(status.adminClaimed);
      }
      setRequiresSetupPasscode(Boolean(status.requiresSetupPasscode));
      if (status.user) {
        setUser(status.user);
      }
    } catch {
      // ignore initial check failures
    }
  }, []);

  useEffect(() => {
    void refreshCatalog();
    void refreshAuthStatus();
  }, [refreshCatalog, refreshAuthStatus]);

  useEffect(() => {
    const onHash = () => {
      const parsed = parseAppHash(window.location.hash);
      setRoute(parsed.route);
      setActiveProductId(parsed.productId);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const navigate = useCallback((next: Exclude<AppRoute, 'product'>) => {
    setRoute(next);
    setActiveProductId(null);
    window.location.hash = buildAppHash(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const openProduct = useCallback((productId: string) => {
    setRoute('product');
    setActiveProductId(productId);
    window.location.hash = buildAppHash('product', productId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const setSession = useCallback((token: string | null, nextUser: PublicUser | null) => {
    setAuthToken(token);
    setUser(nextUser);
    if (nextUser?.preferredLanguage) {
      setLangState(nextUser.preferredLanguage);
    }
    if (nextUser && nextUser.role === 'super_admin') {
      setAdminClaimed(true);
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setAuthToken(null);
    setUser(null);
    if (route === 'admin' || route === 'account') {
      navigate('store');
    }
  }, [route, navigate]);

  const t = useCallback((key: TranslationKey) => translate(lang, key), [lang]);

  const money = useCallback(
    (amountUsd: number, opts?: { compact?: boolean }) =>
      formatMoney(amountUsd, currency, settings?.exchangeRateKhr || 4100, opts),
    [currency, settings?.exchangeRateKhr],
  );

  const addToCart = useCallback(
    (product: Product, qty = 1, variationLabel?: string, priceDelta = 0) => {
      if (product.stockQty <= 0) {
        pushToast(t('outOfStock'), 'error');
        return;
      }
      const unitPrice = getEffectiveSellingPrice(product) + priceDelta;
      setCart((prev) => {
        const idx = prev.findIndex(
          (i) => i.productId === product.id && (i.variationLabel || '') === (variationLabel || ''),
        );
        if (idx >= 0) {
          const next = [...prev];
          const updatedQty = Math.min(product.stockQty, next[idx].quantity + qty);
          next[idx] = { ...next[idx], quantity: updatedQty, maxStock: product.stockQty, unitPrice };
          return next;
        }
        return [
          ...prev,
          {
            productId: product.id,
            name: product.name,
            nameKm: product.nameKm,
            sku: product.sku,
            image: product.images[0],
            unitPrice,
            quantity: Math.min(product.stockQty, Math.max(1, qty)),
            maxStock: product.stockQty,
            variationLabel,
          },
        ];
      });
      pushToast(`${t('addedToCart')}: ${lang === 'km' && product.nameKm ? product.nameKm : product.name}`, 'success');
    },
    [lang, pushToast, t],
  );

  const updateCartQty = useCallback((productId: string, qty: number, variationLabel?: string) => {
    setCart((prev) =>
      prev
        .map((i) => {
          if (i.productId === productId && (i.variationLabel || '') === (variationLabel || '')) {
            return { ...i, quantity: Math.max(0, Math.min(i.maxStock, qty)) };
          }
          return i;
        })
        .filter((i) => i.quantity > 0),
    );
  }, []);

  const removeFromCart = useCallback((productId: string, variationLabel?: string) => {
    setCart((prev) =>
      prev.filter((i) => !(i.productId === productId && (i.variationLabel || '') === (variationLabel || ''))),
    );
  }, []);

  const clearCart = useCallback(() => setCart([]), []);

  const cartCount = useMemo(() => cart.reduce((sum, item) => sum + item.quantity, 0), [cart]);
  const cartSubtotal = useMemo(() => cart.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0), [cart]);

  const openAuthModal = useCallback(
    (mode: 'customer' | 'staff' | 'setup') => {
      if (mode === 'staff' && !adminClaimed) {
        setAuthModalMode('setup');
      } else {
        setAuthModalMode(mode);
      }
      setAuthModalOpen(true);
    },
    [adminClaimed],
  );

  const closeAuthModal = useCallback(() => setAuthModalOpen(false), []);

  const value = useMemo<AppContextValue>(
    () => ({
      lang,
      setLang,
      t,
      theme,
      setTheme,
      toggleTheme,
      currency,
      setCurrency,
      money,
      settings,
      categories,
      products,
      heroImage,
      catalogLoading,
      catalogError,
      refreshCatalog,
      user,
      adminClaimed,
      requiresSetupPasscode,
      setSession,
      logout,
      refreshAuthStatus,
      cart,
      cartCount,
      cartSubtotal,
      addToCart,
      updateCartQty,
      removeFromCart,
      clearCart,
      cartOpen,
      setCartOpen,
      authModalOpen,
      authModalMode,
      openAuthModal,
      closeAuthModal,
      route,
      activeProductId,
      navigate,
      openProduct,
      pushToast,
      dismissToast,
      toasts,
    }),
    [
      lang, setLang, t, theme, setTheme, toggleTheme, currency, setCurrency, money,
      settings, categories, products, heroImage, catalogLoading, catalogError, refreshCatalog,
      user, adminClaimed, requiresSetupPasscode, setSession, logout, refreshAuthStatus,
      cart, cartCount, cartSubtotal, addToCart, updateCartQty, removeFromCart, clearCart,
      cartOpen, authModalOpen, authModalMode, openAuthModal, closeAuthModal,
      route, activeProductId, navigate, openProduct, pushToast, dismissToast, toasts,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
