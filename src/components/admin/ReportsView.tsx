import React, { useMemo, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  buildCsvContent,
  buildExcelXml,
  calculateCapitalSummary,
  calculateFinancialSummary,
  triggerFileDownload,
} from '../../shared/accounting';
import { hasPermission } from '../../shared/permissions';
import { EXPENSE_CATEGORY_LABELS } from '../../shared/i18n';
import type { AdminBootstrapData } from './adminTypes';

type ReportType =
  | 'daily'
  | 'weekly'
  | 'monthly'
  | 'annual'
  | 'pnl'
  | 'cashflow'
  | 'inventory'
  | 'expense'
  | 'capital'
  | 'sales';

export function ReportsView({ data }: { data: AdminBootstrapData }) {
  const { lang, t, money, user } = useApp();
  const canFinancial = hasPermission(user, 'reports.financial');
  const [reportType, setReportType] = useState<ReportType>(canFinancial ? 'pnl' : 'inventory');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const availableReports: { id: ReportType; label: string; financialOnly?: boolean }[] = [
    { id: 'daily', label: t('repDaily'), financialOnly: true },
    { id: 'weekly', label: t('repWeekly'), financialOnly: true },
    { id: 'monthly', label: t('repMonthly'), financialOnly: true },
    { id: 'annual', label: t('repAnnual'), financialOnly: true },
    { id: 'pnl', label: t('repPnl'), financialOnly: true },
    { id: 'cashflow', label: t('repCashFlow'), financialOnly: true },
    { id: 'inventory', label: t('repInventory') },
    { id: 'expense', label: t('repExpense'), financialOnly: true },
    { id: 'capital', label: t('repCapital'), financialOnly: true },
    { id: 'sales', label: t('repSales') },
  ];

  const visibleReports = availableReports.filter((r) => !r.financialOnly || canFinancial);

  const fin = useMemo(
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

  const cap = useMemo(
    () => calculateCapitalSummary(data.capitalTransactions, fin.netProfit),
    [data.capitalTransactions, fin.netProfit],
  );

  const { headers, rows } = useMemo(() => {
    if (reportType === 'inventory') {
      return {
        headers: ['SKU', 'Product', 'Stock Qty', 'WAC Unit Cost (USD)', 'Inventory Value (USD)', 'Selling Price (USD)', 'Potential Revenue (USD)'],
        rows: data.products.map((p) => [
          p.sku,
          p.name,
          p.stockQty,
          p.purchasePrice,
          Number((p.stockQty * p.purchasePrice).toFixed(2)),
          p.sellingPrice,
          Number((p.stockQty * p.sellingPrice).toFixed(2)),
        ]),
      };
    }

    if (reportType === 'expense') {
      const list = data.expenses.filter((e) => {
        if (e.status !== 'active') return false;
        if (startDate && e.date < startDate) return false;
        if (endDate && e.date > endDate) return false;
        return true;
      });
      return {
        headers: ['Date', 'Expense Name', 'Category', 'Method', 'Amount (USD)', 'Employee'],
        rows: list.map((e) => [
          e.date,
          e.name,
          EXPENSE_CATEGORY_LABELS[e.category]?.[lang] || e.category,
          e.paymentMethod,
          e.amount,
          e.actorName,
        ]),
      };
    }

    if (reportType === 'capital') {
      return {
        headers: ['Reference', 'Date', 'Type', 'Investor', 'Amount (USD)', 'Status', 'Description'],
        rows: data.capitalTransactions.map((c) => [
          c.reference,
          c.date,
          c.type,
          c.investorName || '',
          c.type === 'capital_withdrawal' ? -c.amount : c.amount,
          c.status,
          c.description,
        ]),
      };
    }

    if (reportType === 'sales') {
      const list = data.orders.filter((o) => {
        if (o.status !== 'completed') return false;
        const d = (o.completedAt || o.createdAt).slice(0, 10);
        if (startDate && d < startDate) return false;
        if (endDate && d > endDate) return false;
        return true;
      });
      return {
        headers: ['Order #', 'Date', 'Customer', 'Subtotal (USD)', 'Discount (USD)', 'COGS (USD)', 'Gross Profit (USD)'],
        rows: list.map((o) => [
          o.orderNumber,
          (o.completedAt || o.createdAt).slice(0, 10),
          o.customerName,
          o.subtotal,
          o.discountAmount,
          o.totalCogs,
          Number((o.subtotal - o.discountAmount - o.totalCogs).toFixed(2)),
        ]),
      };
    }

    if (reportType === 'cashflow') {
      const list = data.financialTransactions.filter((f) => {
        if (startDate && f.date < startDate) return false;
        if (endDate && f.date > endDate) return false;
        return true;
      });
      return {
        headers: ['Date', 'Type', 'Reference', 'Description', 'Signed Cash Flow (USD)'],
        rows: list.map((f) => [f.date, f.type, f.referenceType, f.description, f.signedAmount]),
      };
    }

    // Default P&L / Daily / Weekly / Monthly / Annual financial statement
    return {
      headers: ['Line Item', 'Amount (USD)', 'Notes'],
      rows: [
        ['Total Sales Revenue (Completed Orders)', fin.totalRevenue, `${fin.completedOrders} completed orders`],
        ['Less: Cost of Goods Sold (COGS)', -fin.totalCogs, 'Weighted average unit cost at sale'],
        ['Gross Profit', fin.grossProfit, `${fin.grossMarginPercent}% gross margin`],
        ['Less: Operating Expenses', -fin.totalExpenses, 'Active expenses only (reversals excluded)'],
        ['Net Profit / (Loss)', fin.netProfit, `${fin.netMarginPercent}% net margin`],
        ['--- Capital Summary (Separate from Revenue) ---', 0, ''],
        ['Total Contributed Capital', cap.totalContributedCapital, `Initial ${money(cap.totalInitialCapital)}`],
        ['Current Business Equity', cap.currentBusinessEquity, 'Contributed Capital + Retained Net Profit'],
        ['--- Inventory Position ---', 0, ''],
        ['Total Inventory Purchase Value', data.summary.inventory.totalPurchaseValue, `${data.summary.inventory.totalQuantity} units`],
        ['Confirmed Purchases Cost (Period)', fin.totalPurchasesCost, 'Includes shipping & landed costs'],
      ],
    };
  }, [reportType, data, fin, cap, startDate, endDate, lang, money]);

  const activeTitle = visibleReports.find((r) => r.id === reportType)?.label || t('reportsTitle');

  const handleExportCsv = () => {
    const csv = buildCsvContent(headers, rows);
    triggerFileDownload(csv, `${reportType}-report.csv`, 'text/csv;charset=utf-8;');
  };

  const handleExportExcel = () => {
    const xls = buildExcelXml(activeTitle, headers, rows);
    triggerFileDownload(xls, `${reportType}-report.xls`, 'application/vnd.ms-excel;charset=utf-8;');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
        <h2 className="text-lg font-bold">{t('reportsTitle')}</h2>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs font-medium cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            {t('exportCsv')}
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs font-medium cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            {t('exportExcel')}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-black text-xs font-semibold cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" />
            {t('printReport')}
          </button>
        </div>
      </div>

      {/* Report Selector & Date Filter */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 no-print">
        <select
          aria-label="Select report"
          value={reportType}
          onChange={(e) => setReportType(e.target.value as ReportType)}
          className="px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm w-full lg:w-72"
        >
          {visibleReports.map((r) => (
            <option key={r.id} value={r.id}>{r.label}</option>
          ))}
        </select>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input
            type="date"
            aria-label={t('fromDate')}
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="px-2.5 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] font-mono"
          />
          <span className="text-[var(--text-secondary)]">→</span>
          <input
            type="date"
            aria-label={t('toDate')}
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="px-2.5 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] font-mono"
          />
        </div>
      </div>

      {/* Printable Report Surface */}
      <div className="print-surface border border-[var(--border)] rounded-xl bg-[var(--surface)] overflow-hidden">
        <div className="p-5 border-b border-[var(--border)] flex flex-wrap justify-between gap-2">
          <div>
            <h3 className="text-base font-bold">{activeTitle}</h3>
            <p className="text-xs text-[var(--text-secondary)]">
              {data.settings.businessNameEn} · {startDate || 'All Time'} — {endDate || 'Present'}
            </p>
          </div>
          <span className="text-xs font-mono text-[var(--text-secondary)]">
            1 USD = {data.settings.exchangeRateKhr.toLocaleString()} KHR
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs min-w-[600px]">
            <thead className="border-b border-[var(--border)] text-[var(--text-secondary)]">
              <tr>
                {headers.map((h) => (
                  <th key={h} className="py-3 px-4 font-medium whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {rows.map((row, idx) => (
                <tr key={idx}>
                  {row.map((cell, cIdx) => {
                    const isNum = typeof cell === 'number';
                    return (
                      <td
                        key={cIdx}
                        className={`py-3 px-4 ${isNum ? 'font-mono tabular-nums font-medium' : ''} ${
                          isNum && cell < 0 ? 'text-red-500' : ''
                        }`}
                      >
                        {isNum && headers[cIdx]?.includes('USD') ? money(cell) : String(cell)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
