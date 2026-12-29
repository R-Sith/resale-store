import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../../context/AppContext';
import {
  calculateCapitalSummary,
  calculateFinancialSummary,
  roundMoney,
} from '../../shared/accounting';
import { hasPermission } from '../../shared/permissions';
import { StatTile } from '../common/UI';
import type { AdminBootstrapData, AdminTabId } from './adminTypes';

type PeriodBucket = 'daily' | 'weekly' | 'monthly' | 'yearly';

function bucketKey(dateStr: string, period: PeriodBucket): string {
  const day = dateStr.slice(0, 10);
  if (period === 'daily') return day.slice(5); // MM-DD
  if (period === 'yearly') return day.slice(0, 4);
  if (period === 'monthly') return day.slice(0, 7);
  // Weekly ISO-ish bucket
  const d = new Date(`${day}T00:00:00Z`);
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() - dayNum + 1);
  return d.toISOString().slice(5, 10);
}

export function DashboardView({
  data,
  onNavigateTab,
  onQuickAddProduct,
  onQuickAdjustStock,
}: {
  data: AdminBootstrapData;
  onNavigateTab: (tab: AdminTabId) => void;
  onQuickAddProduct: () => void;
  onQuickAdjustStock: () => void;
}) {
  const { lang, t, theme, money, user } = useApp();
  const [period, setPeriod] = useState<PeriodBucket>('daily');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const canFinancial =
    hasPermission(user, 'reports.financial') ||
    hasPermission(user, 'capital.manage') ||
    hasPermission(user, 'expenses.manage');

  const accentHex = theme === 'dark' ? '#2BFF00' : '#16A34A';
  const mutedHex = theme === 'dark' ? '#A3A3A3' : '#525252';
  const gridHex = theme === 'dark' ? '#262626' : '#E5E7EB';
  const tooltipBg = theme === 'dark' ? '#141414' : '#FFFFFF';
  const textHex = theme === 'dark' ? '#FFFFFF' : '#0A0A0A';
  const barCursor = { fill: theme === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(10,10,10,0.05)' };
  const tooltipContentStyle = {
    backgroundColor: tooltipBg,
    borderColor: gridHex,
    borderRadius: 8,
    fontSize: 12,
    color: textHex,
  };
  const tooltipItemStyle = { color: accentHex };
  const tooltipLabelStyle = { color: mutedHex, marginBottom: 4 };

  const finSummary = useMemo(
    () =>
      calculateFinancialSummary(
        data.orders,
        data.expenses,
        data.purchases,
        startDate || undefined,
        endDate || undefined,
      ),
    [data.orders, data.expenses, data.purchases, startDate, endDate],
  );

  const capSummary = useMemo(
    () => calculateCapitalSummary(data.capitalTransactions, finSummary.netProfit),
    [data.capitalTransactions, finSummary.netProfit],
  );

  const timeSeries = useMemo(() => {
    const map = new Map<string, { label: string; revenue: number; expenses: number; cogs: number; profit: number }>();

    const ensure = (k: string) => {
      let item = map.get(k);
      if (!item) {
        item = { label: k, revenue: 0, expenses: 0, cogs: 0, profit: 0 };
        map.set(k, item);
      }
      return item;
    };

    for (const o of data.orders) {
      if (o.status !== 'completed') continue;
      const d = (o.completedAt || o.createdAt).slice(0, 10);
      if (startDate && d < startDate) continue;
      if (endDate && d > endDate) continue;
      const b = ensure(bucketKey(d, period));
      b.revenue = roundMoney(b.revenue + Math.max(0, o.subtotal - o.discountAmount));
      b.cogs = roundMoney(b.cogs + o.totalCogs);
    }

    for (const e of data.expenses) {
      if (e.status !== 'active') continue;
      if (startDate && e.date < startDate) continue;
      if (endDate && e.date > endDate) continue;
      const b = ensure(bucketKey(e.date, period));
      b.expenses = roundMoney(b.expenses + e.amount);
    }

    return Array.from(map.values())
      .sort((a, b) => a.label.localeCompare(b.label))
      .map((row) => ({
        ...row,
        profit: roundMoney(row.revenue - row.cogs - row.expenses),
      }));
  }, [data.orders, data.expenses, period, startDate, endDate]);

  const bestSelling = useMemo(() => {
    const map = new Map<string, { name: string; qty: number; revenue: number }>();
    for (const o of data.orders) {
      if (o.status !== 'completed') continue;
      const d = (o.completedAt || o.createdAt).slice(0, 10);
      if (startDate && d < startDate) continue;
      if (endDate && d > endDate) continue;
      for (const item of o.items) {
        const cur = map.get(item.productId) || { name: item.productName, qty: 0, revenue: 0 };
        cur.qty += item.quantity;
        cur.revenue = roundMoney(cur.revenue + item.lineTotal);
        map.set(item.productId, cur);
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5)
      .map((x) => ({ ...x, shortName: x.name.length > 16 ? `${x.name.slice(0, 15).trim()}…` : x.name }));
  }, [data.orders, startDate, endDate]);

  const salesByCategory = useMemo(() => {
    const prodCat = new Map<string, string>();
    for (const p of data.products) prodCat.set(p.id, p.categoryId);
    const catName = new Map<string, string>();
    for (const c of data.categories) catName.set(c.id, lang === 'km' && c.nameKm ? c.nameKm : c.nameEn);

    const map = new Map<string, number>();
    for (const o of data.orders) {
      if (o.status !== 'completed') continue;
      const d = (o.completedAt || o.createdAt).slice(0, 10);
      if (startDate && d < startDate) continue;
      if (endDate && d > endDate) continue;
      for (const item of o.items) {
        const cid = prodCat.get(item.productId) || '';
        const cname = catName.get(cid) || 'Other';
        map.set(cname, roundMoney((map.get(cname) || 0) + item.lineTotal));
      }
    }
    return Array.from(map.entries()).map(([name, value]) => ({ name, value }));
  }, [data.orders, data.products, data.categories, lang, startDate, endDate]);

  const inventoryByCategory = useMemo(() => {
    const catName = new Map<string, string>();
    for (const c of data.categories) catName.set(c.id, lang === 'km' && c.nameKm ? c.nameKm : c.nameEn);
    const map = new Map<string, number>();
    for (const p of data.products) {
      const cname = catName.get(p.categoryId) || 'Other';
      map.set(cname, roundMoney((map.get(cname) || 0) + p.stockQty * p.purchasePrice));
    }
    return Array.from(map.entries()).map(([name, value]) => ({ name, value }));
  }, [data.products, data.categories, lang]);

  return (
    <div className="space-y-6">
      {/* Quick Actions Strip (Mobile-First Touch Targets) */}
      <section className="space-y-2">
        <p className="text-xs font-medium text-[var(--text-secondary)]">{t('quickActions')}</p>
        <div className="flex flex-wrap gap-2">
          {hasPermission(user, 'products.manage') && (
            <button
              type="button"
              onClick={onQuickAddProduct}
              className="px-4 py-2.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-black text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              {t('qaAddProduct')}
            </button>
          )}
          {hasPermission(user, 'inventory.manage') && (
            <button
              type="button"
              onClick={onQuickAdjustStock}
              className="px-4 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-subtle)] text-xs font-medium cursor-pointer whitespace-nowrap"
            >
              {t('qaAddStock')}
            </button>
          )}
          {hasPermission(user, 'expenses.manage') && (
            <button
              type="button"
              onClick={() => onNavigateTab('expenses')}
              className="px-4 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-subtle)] text-xs font-medium cursor-pointer whitespace-nowrap"
            >
              {t('qaRecordExpense')}
            </button>
          )}
          {hasPermission(user, 'capital.manage') && (
            <button
              type="button"
              onClick={() => onNavigateTab('capital')}
              className="px-4 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-subtle)] text-xs font-medium cursor-pointer whitespace-nowrap"
            >
              {t('qaAddCapital')}
            </button>
          )}
          {hasPermission(user, 'purchases.manage') && (
            <button
              type="button"
              onClick={() => onNavigateTab('purchases')}
              className="px-4 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-subtle)] text-xs font-medium cursor-pointer whitespace-nowrap"
            >
              {t('qaRecordPurchase')}
            </button>
          )}
          {hasPermission(user, 'orders.manage') && (
            <button
              type="button"
              onClick={() => onNavigateTab('orders')}
              className="px-4 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-subtle)] text-xs font-medium cursor-pointer whitespace-nowrap"
            >
              {t('qaViewOrders')}
            </button>
          )}
        </div>
      </section>

      {/* Date Range & Period Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-2 border-t border-[var(--border)]">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--surface)] border border-[var(--border)] w-fit">
          {(['daily', 'weekly', 'monthly', 'yearly'] as PeriodBucket[]).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPeriod(p)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                period === p
                  ? 'bg-[var(--text-primary)] text-[var(--bg)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {t(
                p === 'daily'
                  ? 'periodDaily'
                  : p === 'weekly'
                    ? 'periodWeekly'
                    : p === 'monthly'
                      ? 'periodMonthly'
                      : 'periodYearly',
              )}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label className="flex items-center gap-1.5 text-[var(--text-secondary)]">
            <span>{t('fromDate')}</span>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] font-mono"
            />
          </label>
          <label className="flex items-center gap-1.5 text-[var(--text-secondary)]">
            <span>{t('toDate')}</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] font-mono"
            />
          </label>
          {(startDate || endDate) && (
            <button
              type="button"
              onClick={() => {
                setStartDate('');
                setEndDate('');
              }}
              className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              {t('reset')}
            </button>
          )}
        </div>
      </div>

      {/* Primary KPIs (all calculated live from DB records) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatTile label={t('kpiRevenue')} value={money(finSummary.totalRevenue)} accent />
        {canFinancial && <StatTile label={t('kpiExpenses')} value={money(finSummary.totalExpenses)} />}
        {canFinancial && <StatTile label={t('kpiCogs')} value={money(finSummary.totalCogs)} />}
        {canFinancial && (
          <StatTile
            label={t('kpiGrossProfit')}
            value={money(finSummary.grossProfit)}
            subtext={`${finSummary.grossMarginPercent}% margin`}
            accent={finSummary.grossProfit >= 0}
            danger={finSummary.grossProfit < 0}
          />
        )}
        {canFinancial && (
          <StatTile
            label={t('kpiNetProfit')}
            value={money(finSummary.netProfit)}
            subtext={`${finSummary.netMarginPercent}% margin`}
            accent={finSummary.netProfit >= 0}
            danger={finSummary.netProfit < 0}
          />
        )}
        <StatTile label={t('kpiInventoryValue')} value={money(data.summary.inventory.totalPurchaseValue)} />
        {canFinancial && (
          <StatTile label={t('kpiBusinessCapital')} value={money(capSummary.totalContributedCapital)} />
        )}
        {data.summary.workingCapital && (
          <StatTile
            label={t('kpiWorkingCapital')}
            value={money(data.summary.workingCapital.workingCapital)}
            accent
          />
        )}
        <StatTile label={t('kpiTotalProducts')} value={String(data.summary.inventory.totalProducts)} />
        <StatTile label={t('kpiTotalStock')} value={String(data.summary.inventory.totalQuantity)} />
        <StatTile
          label={t('kpiLowStock')}
          value={String(data.summary.inventory.lowStockCount)}
          danger={data.summary.inventory.lowStockCount > 0}
        />
        <StatTile
          label={t('kpiOutOfStock')}
          value={String(data.summary.inventory.outOfStockCount)}
          danger={data.summary.inventory.outOfStockCount > 0}
        />
        <StatTile label={t('kpiTotalOrders')} value={String(finSummary.totalOrders)} />
        <StatTile label={t('kpiPendingOrders')} value={String(finSummary.pendingOrders)} />
        <StatTile label={t('kpiCompletedOrders')} value={String(finSummary.completedOrders)} />
        <StatTile label={t('kpiTotalCustomers')} value={String(data.summary.totalCustomers)} />
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Sales Trend */}
        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-semibold">{t('chartSalesTrend')}</h3>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={timeSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridHex} />
                <XAxis dataKey="label" tick={{ fill: mutedHex, fontSize: 11 }} />
                <YAxis tick={{ fill: mutedHex, fontSize: 11 }} />
                <Tooltip
                  contentStyle={tooltipContentStyle}
                  itemStyle={tooltipItemStyle}
                  labelStyle={tooltipLabelStyle}
                  cursor={{ stroke: gridHex, strokeWidth: 1 }}
                  formatter={(value) => money(Number(value))}
                />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  name={t('kpiRevenue')}
                  stroke={accentHex}
                  fill={accentHex}
                  fillOpacity={0.14}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Revenue vs Expenses */}
        {canFinancial && (
          <div className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-semibold">{t('chartRevVsExp')}</h3>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={timeSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridHex} />
                  <XAxis dataKey="label" tick={{ fill: mutedHex, fontSize: 11 }} />
                  <YAxis tick={{ fill: mutedHex, fontSize: 11 }} />
                  <Tooltip
                    contentStyle={tooltipContentStyle}
                    itemStyle={tooltipItemStyle}
                    labelStyle={tooltipLabelStyle}
                    cursor={barCursor}
                    formatter={(value) => money(Number(value))}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="revenue" name={t('kpiRevenue')} fill={accentHex} radius={[4, 4, 0, 0]} />
                  <Bar dataKey="expenses" name={t('kpiExpenses')} fill="#737373" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* Profit & Loss */}
        {canFinancial && (
          <div className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-semibold">{t('chartProfitLoss')}</h3>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={timeSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridHex} />
                  <XAxis dataKey="label" tick={{ fill: mutedHex, fontSize: 11 }} />
                  <YAxis tick={{ fill: mutedHex, fontSize: 11 }} />
                  <Tooltip
                    contentStyle={tooltipContentStyle}
                    itemStyle={tooltipItemStyle}
                    labelStyle={tooltipLabelStyle}
                    cursor={barCursor}
                    formatter={(value) => money(Number(value))}
                  />
                  <Bar dataKey="profit" name={t('kpiNetProfit')} radius={[4, 4, 0, 0]}>
                    {timeSeries.map((entry, idx) => (
                      <Cell key={idx} fill={entry.profit >= 0 ? accentHex : '#EF4444'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* Best-Selling Products */}
        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-semibold">{t('chartBestSelling')}</h3>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={bestSelling} layout="vertical" margin={{ left: 4, right: 12 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridHex} />
                <XAxis type="number" tick={{ fill: mutedHex, fontSize: 11 }} />
                <YAxis type="category" dataKey="shortName" width={140} tick={{ fill: mutedHex, fontSize: 11 }} />
                <Tooltip
                  contentStyle={tooltipContentStyle}
                  itemStyle={tooltipItemStyle}
                  labelStyle={tooltipLabelStyle}
                  cursor={barCursor}
                  formatter={(value) => money(Number(value))}
                />
                <Bar dataKey="revenue" name={t('kpiRevenue')} fill={accentHex} radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Sales by Category */}
        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-semibold">{t('chartSalesByCategory')}</h3>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={salesByCategory}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridHex} />
                <XAxis dataKey="name" tick={{ fill: mutedHex, fontSize: 11 }} />
                <YAxis tick={{ fill: mutedHex, fontSize: 11 }} />
                <Tooltip
                  contentStyle={tooltipContentStyle}
                  itemStyle={tooltipItemStyle}
                  labelStyle={tooltipLabelStyle}
                  cursor={barCursor}
                  formatter={(value) => money(Number(value))}
                />
                <Bar dataKey="value" name={t('kpiRevenue')} fill={accentHex} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Inventory Value by Category */}
        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-semibold">{t('chartInventoryByCategory')}</h3>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={inventoryByCategory}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridHex} />
                <XAxis dataKey="name" tick={{ fill: mutedHex, fontSize: 11 }} />
                <YAxis tick={{ fill: mutedHex, fontSize: 11 }} />
                <Tooltip
                  contentStyle={tooltipContentStyle}
                  itemStyle={tooltipItemStyle}
                  labelStyle={tooltipLabelStyle}
                  cursor={barCursor}
                  formatter={(value) => money(Number(value))}
                />
                <Bar dataKey="value" name={t('kpiInventoryValue')} fill={accentHex} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
