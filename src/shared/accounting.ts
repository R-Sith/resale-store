import type {
  BusinessSettings,
  CapitalTransaction,
  CurrencyCode,
  Expense,
  Order,
  Product,
  Purchase,
  StockMovement,
  WorkingCapitalSnapshot,
} from './types';

export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function convertToUsd(
  amount: number,
  currency: CurrencyCode,
  exchangeRateKhr: number,
): number {
  if (currency === 'USD') return roundMoney(amount);
  const rate = exchangeRateKhr > 0 ? exchangeRateKhr : 4100;
  return roundMoney(amount / rate);
}

export function convertFromUsd(
  amountUsd: number,
  targetCurrency: CurrencyCode,
  exchangeRateKhr: number,
): number {
  if (targetCurrency === 'USD') return roundMoney(amountUsd);
  const rate = exchangeRateKhr > 0 ? exchangeRateKhr : 4100;
  return Math.round((amountUsd * rate) / 100) * 100;
}

export function formatMoney(
  amountUsd: number,
  currency: CurrencyCode,
  exchangeRateKhr: number,
  options?: { compact?: boolean },
): string {
  const safeAmount = Number.isFinite(amountUsd) ? amountUsd : 0;
  if (currency === 'KHR') {
    const khrVal = convertFromUsd(safeAmount, 'KHR', exchangeRateKhr);
    const sign = khrVal < 0 ? '-' : '';
    const abs = Math.abs(khrVal);
    if (options?.compact && abs >= 1_000_000) {
      return `${sign}${(abs / 1_000_000).toFixed(1)}M ៛`;
    }
    return `${sign}${abs.toLocaleString('en-US')} ៛`;
  }
  const sign = safeAmount < 0 ? '-' : '';
  const abs = Math.abs(safeAmount);
  if (options?.compact && abs >= 10_000) {
    return `${sign}$${(abs / 1000).toFixed(1)}k`;
  }
  return `${sign}$${abs.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function getEffectiveSellingPrice(product: Pick<Product, 'sellingPrice' | 'discountPrice'>): number {
  if (
    typeof product.discountPrice === 'number' &&
    product.discountPrice > 0 &&
    product.discountPrice < product.sellingPrice
  ) {
    return roundMoney(product.discountPrice);
  }
  return roundMoney(product.sellingPrice);
}

/**
 * Weighted Average Cost (WAC) calculation when adding purchased stock.
 */
export function calculateWeightedAverageCost(
  existingQty: number,
  existingUnitCost: number,
  addedQty: number,
  addedLandedUnitCost: number,
): number {
  const safeExistingQty = Math.max(0, existingQty);
  const safeAddedQty = Math.max(0, addedQty);
  const totalQty = safeExistingQty + safeAddedQty;
  if (totalQty <= 0) return roundMoney(addedLandedUnitCost);
  const totalValue = safeExistingQty * existingUnitCost + safeAddedQty * addedLandedUnitCost;
  return roundMoney(totalValue / totalQty);
}

/**
 * Allocates purchase shipping & other costs proportionally across line items by subtotal share.
 */
export function allocatePurchaseLandedCosts(
  items: { quantity: number; unitPurchaseCost: number }[],
  shippingCost: number,
  otherCost: number,
): { landedUnitCost: number; lineTotal: number }[] {
  const safeShipping = Math.max(0, shippingCost);
  const safeOther = Math.max(0, otherCost);
  const extraTotal = safeShipping + safeOther;
  const subtotal = items.reduce((acc, item) => acc + item.quantity * item.unitPurchaseCost, 0);

  return items.map((item) => {
    const qty = Math.max(1, item.quantity);
    const baseLine = item.quantity * item.unitPurchaseCost;
    const share = subtotal > 0 ? baseLine / subtotal : 1 / Math.max(1, items.length);
    const allocatedExtra = extraTotal * share;
    const landedLine = baseLine + allocatedExtra;
    return {
      landedUnitCost: roundMoney(landedLine / qty),
      lineTotal: roundMoney(landedLine),
    };
  });
}

export function calculateOrderTotals(
  items: { unitPrice: number; quantity: number }[],
  discountAmount: number,
  settings: Pick<BusinessSettings, 'taxEnabled' | 'taxRatePercent' | 'deliveryFeeUsd' | 'freeDeliveryThresholdUsd'>,
) {
  const subtotal = roundMoney(
    items.reduce((sum, item) => sum + Math.max(0, item.unitPrice) * Math.max(0, item.quantity), 0),
  );
  const clampedDiscount = roundMoney(Math.min(Math.max(0, discountAmount), subtotal));
  const taxableBase = roundMoney(subtotal - clampedDiscount);
  const taxAmount = settings.taxEnabled
    ? roundMoney(taxableBase * (Math.max(0, settings.taxRatePercent) / 100))
    : 0;
  const deliveryFee =
    taxableBase === 0 || (settings.freeDeliveryThresholdUsd > 0 && taxableBase >= settings.freeDeliveryThresholdUsd)
      ? 0
      : roundMoney(Math.max(0, settings.deliveryFeeUsd));
  const totalAmount = roundMoney(taxableBase + taxAmount + deliveryFee);

  return {
    subtotal,
    discountAmount: clampedDiscount,
    taxAmount,
    deliveryFee,
    totalAmount,
  };
}

export function isDateInRange(isoDate: string, startDate?: string, endDate?: string): boolean {
  const day = isoDate.slice(0, 10);
  if (startDate && day < startDate) return false;
  if (endDate && day > endDate) return false;
  return true;
}

export interface FinancialSummary {
  totalRevenue: number;
  totalCogs: number;
  grossProfit: number;
  grossMarginPercent: number;
  totalExpenses: number;
  netProfit: number;
  netMarginPercent: number;
  totalOrders: number;
  pendingOrders: number;
  completedOrders: number;
  cancelledOrders: number;
  returnedOrders: number;
  totalPurchasesCost: number;
  totalReturnsValue: number;
}

export function calculateFinancialSummary(
  orders: Order[],
  expenses: Expense[],
  purchases: Purchase[],
  startDate?: string,
  endDate?: string,
): FinancialSummary {
  const filteredOrders = orders.filter((o) => isDateInRange(o.completedAt || o.createdAt, startDate, endDate));
  const allRangeOrders = orders.filter((o) => isDateInRange(o.createdAt, startDate, endDate));

  // CRITICAL: Only completed orders count as revenue & COGS. Pending/cancelled never count.
  const completed = filteredOrders.filter((o) => o.status === 'completed');
  const returned = filteredOrders.filter((o) => o.status === 'returned');

  const totalRevenue = roundMoney(
    completed.reduce((sum, o) => sum + Math.max(0, o.subtotal - o.discountAmount), 0),
  );
  const totalCogs = roundMoney(completed.reduce((sum, o) => sum + Math.max(0, o.totalCogs), 0));
  const totalReturnsValue = roundMoney(
    returned.reduce((sum, o) => sum + Math.max(0, o.subtotal - o.discountAmount), 0),
  );

  // Only active expenses (reversed expenses are excluded from operating totals)
  const totalExpenses = roundMoney(
    expenses
      .filter((e) => e.status === 'active' && isDateInRange(e.date, startDate, endDate))
      .reduce((sum, e) => sum + e.amount, 0),
  );

  const totalPurchasesCost = roundMoney(
    purchases
      .filter((p) => p.status === 'confirmed' && isDateInRange(p.purchaseDate, startDate, endDate))
      .reduce((sum, p) => sum + p.totalCost, 0),
  );

  const grossProfit = roundMoney(totalRevenue - totalCogs);
  const netProfit = roundMoney(grossProfit - totalExpenses);
  const grossMarginPercent = totalRevenue > 0 ? roundMoney((grossProfit / totalRevenue) * 100) : 0;
  const netMarginPercent = totalRevenue > 0 ? roundMoney((netProfit / totalRevenue) * 100) : 0;

  return {
    totalRevenue,
    totalCogs,
    grossProfit,
    grossMarginPercent,
    totalExpenses,
    netProfit,
    netMarginPercent,
    totalOrders: allRangeOrders.length,
    pendingOrders: allRangeOrders.filter((o) => o.status === 'pending' || o.status === 'confirmed' || o.status === 'shipped').length,
    completedOrders: allRangeOrders.filter((o) => o.status === 'completed').length,
    cancelledOrders: allRangeOrders.filter((o) => o.status === 'cancelled').length,
    returnedOrders: allRangeOrders.filter((o) => o.status === 'returned').length,
    totalPurchasesCost,
    totalReturnsValue,
  };
}

export interface CapitalSummary {
  totalInitialCapital: number;
  totalAdditionalInvestment: number;
  totalWithdrawals: number;
  totalContributedCapital: number;
  currentBusinessEquity: number;
}

/**
 * Separates business capital contributions strictly from sales revenue.
 */
export function calculateCapitalSummary(
  capitalTransactions: CapitalTransaction[],
  retainedNetProfit: number,
): CapitalSummary {
  const active = capitalTransactions.filter((c) => c.status === 'active');

  const totalInitialCapital = roundMoney(
    active
      .filter((c) => c.type === 'initial_capital')
      .reduce((sum, c) => sum + c.amount, 0),
  );

  const totalAdditionalInvestment = roundMoney(
    active
      .filter(
        (c) =>
          c.type === 'owner_investment' ||
          c.type === 'additional_capital' ||
          c.type === 'partner_investment',
      )
      .reduce((sum, c) => sum + c.amount, 0),
  );

  const totalWithdrawals = roundMoney(
    active
      .filter((c) => c.type === 'capital_withdrawal')
      .reduce((sum, c) => sum + c.amount, 0),
  );

  const totalContributedCapital = roundMoney(
    totalInitialCapital + totalAdditionalInvestment - totalWithdrawals,
  );
  const currentBusinessEquity = roundMoney(totalContributedCapital + retainedNetProfit);

  return {
    totalInitialCapital,
    totalAdditionalInvestment,
    totalWithdrawals,
    totalContributedCapital,
    currentBusinessEquity,
  };
}

export interface InventoryValuation {
  totalProducts: number;
  totalQuantity: number;
  totalPurchaseValue: number;
  totalPotentialSalesValue: number;
  estimatedPotentialGrossProfit: number;
  lowStockCount: number;
  lowStockValue: number;
  outOfStockCount: number;
  damagedValue: number;
  lostValue: number;
}

export function calculateInventoryValuation(
  products: Product[],
  stockMovements: StockMovement[],
  defaultLowStockThreshold: number,
): InventoryValuation {
  let totalQuantity = 0;
  let totalPurchaseValue = 0;
  let totalPotentialSalesValue = 0;
  let lowStockCount = 0;
  let lowStockValue = 0;
  let outOfStockCount = 0;

  for (const p of products) {
    const qty = Math.max(0, p.stockQty);
    const threshold = p.lowStockAlert > 0 ? p.lowStockAlert : defaultLowStockThreshold;
    const costVal = qty * p.purchasePrice;
    const salesVal = qty * getEffectiveSellingPrice(p);

    totalQuantity += qty;
    totalPurchaseValue += costVal;
    totalPotentialSalesValue += salesVal;

    if (qty === 0) {
      outOfStockCount += 1;
    } else if (qty <= threshold) {
      lowStockCount += 1;
      lowStockValue += costVal;
    }
  }

  const damagedValue = stockMovements
    .filter((m) => m.type === 'damaged')
    .reduce((sum, m) => sum + Math.abs(m.totalValue), 0);

  const lostValue = stockMovements
    .filter((m) => m.type === 'lost')
    .reduce((sum, m) => sum + Math.abs(m.totalValue), 0);

  const roundedPurchase = roundMoney(totalPurchaseValue);
  const roundedSales = roundMoney(totalPotentialSalesValue);

  return {
    totalProducts: products.length,
    totalQuantity,
    totalPurchaseValue: roundedPurchase,
    totalPotentialSalesValue: roundedSales,
    estimatedPotentialGrossProfit: roundMoney(roundedSales - roundedPurchase),
    lowStockCount,
    lowStockValue: roundMoney(lowStockValue),
    outOfStockCount,
    damagedValue: roundMoney(damagedValue),
    lostValue: roundMoney(lostValue),
  };
}

export interface WorkingCapitalMetrics {
  availableCash: number;
  cashOnHand: number;
  bankBalance: number;
  inventoryInvestment: number;
  accountsReceivable: number;
  currentAssets: number;
  accountsPayable: number;
  shortTermLiabilities: number;
  currentLiabilities: number;
  workingCapital: number; // Current Assets - Current Liabilities
  reservedForExpenses: number;
  availableForNewStock: number;
}

export function calculateWorkingCapital(
  snapshot: WorkingCapitalSnapshot,
  inventoryPurchaseValue: number,
): WorkingCapitalMetrics {
  const cashOnHand = roundMoney(Math.max(0, snapshot.cashOnHand));
  const bankBalance = roundMoney(Math.max(0, snapshot.bankBalance));
  const availableCash = roundMoney(cashOnHand + bankBalance);
  const inventoryInvestment = roundMoney(Math.max(0, inventoryPurchaseValue));
  const accountsReceivable = roundMoney(Math.max(0, snapshot.accountsReceivable));
  const accountsPayable = roundMoney(Math.max(0, snapshot.accountsPayable));
  const shortTermLiabilities = roundMoney(Math.max(0, snapshot.shortTermLiabilities));
  const reservedForExpenses = roundMoney(Math.max(0, snapshot.reservedForExpenses));

  const currentAssets = roundMoney(availableCash + inventoryInvestment + accountsReceivable);
  const currentLiabilities = roundMoney(accountsPayable + shortTermLiabilities);
  const workingCapital = roundMoney(currentAssets - currentLiabilities);
  const availableForNewStock = roundMoney(
    Math.max(0, availableCash - reservedForExpenses - accountsPayable),
  );

  return {
    availableCash,
    cashOnHand,
    bankBalance,
    inventoryInvestment,
    accountsReceivable,
    currentAssets,
    accountsPayable,
    shortTermLiabilities,
    currentLiabilities,
    workingCapital,
    reservedForExpenses,
    availableForNewStock,
  };
}

/**
 * Protects CSV exports against spreadsheet formula injection and escapes quotes cleanly.
 */
export function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const sanitized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${sanitized.replaceAll('"', '""')}"`;
}

export function buildCsvContent(headers: string[], rows: unknown[][]): string {
  const headerLine = headers.map(escapeCsvCell).join(',');
  const bodyLines = rows.map((row) => row.map(escapeCsvCell).join(','));
  return '\uFEFF' + [headerLine, ...bodyLines].join('\n');
}

function escapeXml(value: unknown): string {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

/**
 * Generates an Excel-compatible SpreadsheetML (.xls) document without extra dependencies.
 */
export function buildExcelXml(sheetName: string, headers: string[], rows: unknown[][]): string {
  const safeSheet = escapeXml(sheetName.slice(0, 31));
  const renderRow = (cells: unknown[], isHeader = false) =>
    `<Row>${cells
      .map((cell) => {
        const isNum = !isHeader && typeof cell === 'number' && Number.isFinite(cell);
        const type = isNum ? 'Number' : 'String';
        const val = isNum ? String(cell) : escapeXml(/^[=+\-@\t\r]/.test(String(cell ?? '')) ? `'${String(cell ?? '')}` : cell);
        const styleAttr = isHeader ? ' ss:StyleID="Header"' : '';
        return `<Cell${styleAttr}><Data ss:Type="${type}">${val}</Data></Cell>`;
      })
      .join('')}</Row>`;

  return `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Styles>
    <Style ss:ID="Header">
      <Font ss:Bold="1"/>
      <Interior ss:Color="#EFEFEF" ss:Pattern="Solid"/>
    </Style>
  </Styles>
  <Worksheet ss:Name="${safeSheet}">
    <Table>
      ${renderRow(headers, true)}
      ${rows.map((r) => renderRow(r)).join('\n      ')}
    </Table>
  </Worksheet>
</Workbook>`;
}

export function triggerFileDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
