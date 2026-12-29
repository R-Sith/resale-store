import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Boxes,
  FolderKanban,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Package,
  Receipt,
  Settings,
  Shield,
  ShoppingBag,
  Store,
  Sun,
  Truck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiRequest } from '../../lib/api';
import { canAccessAdmin, hasPermission } from '../../shared/permissions';
import type { PermissionKey } from '../../shared/types';
import { BrandLogoMark, EmptyState, SkeletonRows } from '../common/UI';
import type { AdminBootstrapData, AdminTabId } from './adminTypes';
import { DashboardView } from './DashboardView';
import { ProductsView } from './ProductsView';
import { InventoryView } from './InventoryView';
import { CategoriesView } from './CategoriesView';
import { CustomersView, OrdersView } from './OrdersCustomersViews';
import { PurchasesView } from './PurchasesView';
import { CapitalView, ExpensesView, WorkingCapitalView } from './CapitalExpensesViews';
import { ReportsView } from './ReportsView';
import { ActivityLogsView, SettingsView, UsersRolesView } from './GovernanceViews';

const NAV_ITEMS: { id: AdminTabId; icon: React.ComponentType<{ className?: string }>; perm?: PermissionKey; labelKey: string }[] = [
  { id: 'dashboard', icon: LayoutDashboard, perm: 'dashboard.view', labelKey: 'navDashboard' },
  { id: 'products', icon: Package, perm: 'products.manage', labelKey: 'navProducts' },
  { id: 'categories', icon: FolderKanban, perm: 'categories.manage', labelKey: 'navCategories' },
  { id: 'inventory', icon: Boxes, perm: 'inventory.manage', labelKey: 'navInventory' },
  { id: 'orders', icon: ShoppingBag, perm: 'orders.manage', labelKey: 'navOrders' },
  { id: 'customers', icon: Users, perm: 'customers.view', labelKey: 'navCustomers' },
  { id: 'purchases', icon: Truck, perm: 'purchases.manage', labelKey: 'navPurchases' },
  { id: 'capital', icon: Landmark, perm: 'capital.manage', labelKey: 'navCapital' },
  { id: 'working_capital', icon: Wallet, perm: 'working_capital.manage', labelKey: 'navWorkingCapital' },
  { id: 'expenses', icon: Receipt, perm: 'expenses.manage', labelKey: 'navExpenses' },
  { id: 'reports', icon: BarChart3, labelKey: 'navReports' },
  { id: 'users', icon: Shield, perm: 'users.manage', labelKey: 'navUsers' },
  { id: 'activity_logs', icon: Activity, perm: 'activity_logs.view', labelKey: 'navActivityLogs' },
  { id: 'settings', icon: Settings, perm: 'settings.manage', labelKey: 'navSettings' },
];

export function AdminLayout() {
  const {
    user,
    lang,
    setLang,
    theme,
    toggleTheme,
    currency,
    setCurrency,
    settings,
    t,
    logout,
    navigate,
    openAuthModal,
    refreshCatalog,
  } = useApp();

  const [tab, setTab] = useState<AdminTabId>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [data, setData] = useState<AdminBootstrapData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createProductSignal, setCreateProductSignal] = useState(false);

  const loadData = useCallback(async () => {
    if (!user || !canAccessAdmin(user)) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<AdminBootstrapData | null>('/api/admin/bootstrap');
      if (!res || typeof res !== 'object' || !res.settings) {
        throw new Error('Invalid admin response received from the server.');
      }
      setData(res);
      void refreshCatalog();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('errorGeneric'));
    } finally {
      setLoading(false);
    }
  }, [user, refreshCatalog, t]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const allowedNav = useMemo(() => {
    if (!user) return [];
    return NAV_ITEMS.filter((item) => {
      if (item.id === 'reports') {
        return hasPermission(user, 'reports.financial') || hasPermission(user, 'reports.inventory');
      }
      return !item.perm || hasPermission(user, item.perm);
    });
  }, [user]);

  if (!user || !canAccessAdmin(user)) {
    return (
      <main className="min-h-screen flex items-center justify-center p-4 bg-[var(--bg)]">
        <div className="max-w-md w-full bg-[var(--surface)] border border-[var(--border)] rounded-xl p-8 text-center space-y-5">
          <BrandLogoMark logoUrl={settings?.logoUrl} name={settings?.businessNameEn || 'Store Name'} />
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold">{t('adminPortal')}</h1>
            <p className="text-xs text-[var(--text-secondary)]">{t('adminSetupDesc')}</p>
          </div>
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => openAuthModal('staff')}
              className="w-full py-3 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-black text-sm font-semibold cursor-pointer"
            >
              {t('staffSignIn')}
            </button>
            <button
              type="button"
              onClick={() => navigate('store')}
              className="w-full py-2.5 rounded-lg border border-[var(--border)] text-xs font-medium cursor-pointer"
            >
              {t('backToStore')}
            </button>
          </div>
        </div>
      </main>
    );
  }

  const brandName =
    lang === 'km' && settings?.businessNameKm
      ? settings.businessNameKm
      : settings?.businessNameEn || 'Store Name';

  const selectTab = (next: AdminTabId) => {
    setTab(next);
    setSidebarOpen(false);
  };

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text-primary)] flex">
      {/* Mobile Sidebar Overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`no-print fixed lg:sticky lg:self-start lg:shrink-0 top-0 left-0 z-50 h-screen w-64 bg-[var(--surface)] border-r border-[var(--border)] flex flex-col transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-16 px-5 border-b border-[var(--border)] flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={() => navigate('store')}
            className="flex items-center gap-2.5 min-w-0 cursor-pointer"
          >
            <BrandLogoMark logoUrl={settings?.logoUrl} name={brandName} />
            <span className="font-bold text-sm truncate">{brandName}</span>
          </button>
          <button
            type="button"
            aria-label="Close sidebar"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 text-[var(--text-secondary)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-0.5">
          {allowedNav.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectTab(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[var(--accent)] text-black font-semibold'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-subtle)]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{t(item.labelKey as never)}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[var(--border)] space-y-2 shrink-0">
          <div className="px-2 py-1 text-xs">
            <p className="font-medium truncate">{user.name}</p>
            <p className="text-[var(--text-secondary)] truncate">{user.email}</p>
          </div>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => navigate('store')}
              className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-lg border border-[var(--border)] text-xs hover:bg-[var(--surface-subtle)] cursor-pointer"
            >
              <Store className="h-3.5 w-3.5" />
              {t('backToStore')}
            </button>
            <button
              type="button"
              aria-label={t('signOut')}
              onClick={() => void logout()}
              className="px-3 py-2 rounded-lg border border-[var(--border)] text-[var(--text-secondary)] hover:text-red-500 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="no-print sticky top-0 z-30 h-16 bg-[var(--bg)]/95 backdrop-blur-sm border-b border-[var(--border)] px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open menu"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg border border-[var(--border)] cursor-pointer"
            >
              <Menu className="h-4 w-4" />
            </button>
            <h1 className="text-sm font-semibold truncate">
              {t((allowedNav.find((n) => n.id === tab)?.labelKey || 'navDashboard') as never)}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setCurrency(currency === 'USD' ? 'KHR' : 'USD')}
              className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] text-xs font-mono cursor-pointer"
            >
              {currency === 'USD' ? '$' : '៛'} {currency}
            </button>
            <button
              type="button"
              onClick={() => setLang(lang === 'en' ? 'km' : 'en')}
              className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] text-xs font-medium cursor-pointer"
            >
              {lang === 'en' ? 'ខ្មែរ' : 'EN'}
            </button>
            <button
              type="button"
              aria-label={theme === 'dark' ? t('lightMode') : t('darkMode')}
              onClick={toggleTheme}
              className="p-2 rounded-lg border border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {loading && !data ? (
            <SkeletonRows rows={6} />
          ) : error ? (
            <EmptyState title={error} actionLabel={t('reset')} onAction={() => void loadData()} />
          ) : data ? (
            <>
              {tab === 'dashboard' && (
                <DashboardView
                  data={data}
                  onNavigateTab={selectTab}
                  onQuickAddProduct={() => {
                    setCreateProductSignal(true);
                    selectTab('products');
                  }}
                  onQuickAdjustStock={() => selectTab('inventory')}
                />
              )}
              {tab === 'products' && (
                <ProductsView
                  data={data}
                  onReload={loadData}
                  openCreateSignal={createProductSignal}
                  onClearCreateSignal={() => setCreateProductSignal(false)}
                />
              )}
              {tab === 'categories' && <CategoriesView data={data} onReload={loadData} />}
              {tab === 'inventory' && <InventoryView data={data} onReload={loadData} />}
              {tab === 'orders' && <OrdersView data={data} onReload={loadData} />}
              {tab === 'customers' && <CustomersView data={data} />}
              {tab === 'purchases' && <PurchasesView data={data} onReload={loadData} />}
              {tab === 'capital' && <CapitalView data={data} onReload={loadData} />}
              {tab === 'working_capital' && <WorkingCapitalView data={data} onReload={loadData} />}
              {tab === 'expenses' && <ExpensesView data={data} onReload={loadData} />}
              {tab === 'reports' && <ReportsView data={data} />}
              {tab === 'users' && <UsersRolesView data={data} onReload={loadData} />}
              {tab === 'activity_logs' && <ActivityLogsView data={data} />}
              {tab === 'settings' && <SettingsView data={data} onReload={loadData} />}
            </>
          ) : null}
        </main>
      </div>
    </div>
  );
}
