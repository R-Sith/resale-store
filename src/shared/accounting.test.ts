import test from 'node:test';
import assert from 'node:assert/strict';
import {
  allocatePurchaseLandedCosts,
  buildCsvContent,
  buildExcelXml,
  calculateCapitalSummary,
  calculateFinancialSummary,
  calculateInventoryValuation,
  calculateOrderTotals,
  calculateWeightedAverageCost,
  calculateWorkingCapital,
  convertFromUsd,
  convertToUsd,
  formatMoney,
} from './accounting';
import { hasPermission, ROLE_DEFAULT_PERMISSIONS } from './permissions';
import type { CapitalTransaction, Expense, Order, Product, Purchase, StockMovement } from './types';

test('currency conversion and formatting handle USD and KHR accurately', () => {
  assert.equal(convertToUsd(41000, 'KHR', 4100), 10);
  assert.equal(convertFromUsd(12.5, 'KHR', 4100), 51300);
  assert.equal(formatMoney(125.5, 'USD', 4100), '$125.50');
  assert.equal(formatMoney(10, 'KHR', 4100), '41,000 ៛');
});

test('weighted average cost updates correctly across purchases', () => {
  const wac = calculateWeightedAverageCost(10, 100, 10, 140);
  assert.equal(wac, 120);

  const fromZero = calculateWeightedAverageCost(0, 50, 4, 85);
  assert.equal(fromZero, 85);
});

test('purchase landed cost allocation distributes shipping and extras proportionally', () => {
  const allocated = allocatePurchaseLandedCosts(
    [
      { quantity: 2, unitPurchaseCost: 100 }, // 200 (2/3)
      { quantity: 1, unitPurchaseCost: 100 }, // 100 (1/3)
    ],
    20,
    10,
  );
  assert.equal(allocated[0].landedUnitCost, 110);
  assert.equal(allocated[0].lineTotal, 220);
  assert.equal(allocated[1].landedUnitCost, 110);
  assert.equal(allocated[1].lineTotal, 110);
});

test('order totals apply discount, tax, and free delivery threshold correctly', () => {
  const paidShipping = calculateOrderTotals(
    [{ unitPrice: 40, quantity: 1 }],
    5,
    { taxEnabled: true, taxRatePercent: 10, deliveryFeeUsd: 5, freeDeliveryThresholdUsd: 100 },
  );
  assert.equal(paidShipping.subtotal, 40);
  assert.equal(paidShipping.discountAmount, 5);
  assert.equal(paidShipping.taxAmount, 3.5);
  assert.equal(paidShipping.deliveryFee, 5);
  assert.equal(paidShipping.totalAmount, 43.5);

  const freeShipping = calculateOrderTotals(
    [{ unitPrice: 120, quantity: 1 }],
    0,
    { taxEnabled: false, taxRatePercent: 0, deliveryFeeUsd: 5, freeDeliveryThresholdUsd: 100 },
  );
  assert.equal(freeShipping.deliveryFee, 0);
  assert.equal(freeShipping.totalAmount, 120);
});

test('financial summary excludes pending/cancelled orders and reversed expenses', () => {
  const baseOrder: Omit<Order, 'id' | 'orderNumber' | 'status' | 'subtotal' | 'totalCogs'> = {
    customerName: 'A',
    customerPhone: '012',
    deliveryAddress: 'PP',
    items: [],
    discountAmount: 0,
    taxAmount: 0,
    deliveryFee: 0,
    totalAmount: 0,
    currency: 'USD',
    exchangeRate: 4100,
    paymentMethod: 'cash_on_delivery',
    paymentStatus: 'paid',
    stockDeducted: true,
    createdAt: '2026-12-01T10:00:00Z',
    completedAt: '2026-12-01T12:00:00Z',
    updatedAt: '2026-12-01T12:00:00Z',
  };
  const orders: Order[] = [
    { ...baseOrder, id: '1', orderNumber: 'ORD-1', status: 'completed', subtotal: 500, totalCogs: 300 },
    { ...baseOrder, id: '2', orderNumber: 'ORD-2', status: 'pending', subtotal: 200, totalCogs: 100 },
    { ...baseOrder, id: '3', orderNumber: 'ORD-3', status: 'cancelled', subtotal: 999, totalCogs: 400 },
  ];
  const expenses: Expense[] = [
    {
      id: 'e1', name: 'Rent', amount: 80, originalAmount: 80, currency: 'USD', exchangeRate: 4100,
      category: 'rent', paymentMethod: 'bank_transfer', date: '2026-12-02', description: '',
      status: 'active', actorId: 'u1', actorName: 'Admin', createdAt: '2026-12-02T00:00:00Z',
    },
    {
      id: 'e2', name: 'Mistake', amount: 150, originalAmount: 150, currency: 'USD', exchangeRate: 4100,
      category: 'other', paymentMethod: 'cash', date: '2026-12-02', description: '',
      status: 'reversed', actorId: 'u1', actorName: 'Admin', createdAt: '2026-12-02T00:00:00Z',
    },
  ];
  const purchases: Purchase[] = [];
  const summary = calculateFinancialSummary(orders, expenses, purchases, '2026-12-01', '2026-12-31');
  assert.equal(summary.totalRevenue, 500);
  assert.equal(summary.totalCogs, 300);
  assert.equal(summary.grossProfit, 200);
  assert.equal(summary.totalExpenses, 80);
  assert.equal(summary.netProfit, 120);
  assert.equal(summary.pendingOrders, 1);
  assert.equal(summary.cancelledOrders, 1);
});

test('capital summary keeps contributions separate from revenue and excludes reversed items', () => {
  const tx: CapitalTransaction[] = [
    {
      id: 'c1', type: 'initial_capital', amount: 5000, originalAmount: 5000, currency: 'USD', exchangeRate: 4100,
      date: '2026-11-01', description: '', reference: 'CAP-1', status: 'active', actorId: 'u1', actorName: 'Admin', createdAt: '',
    },
    {
      id: 'c2', type: 'partner_investment', amount: 2000, originalAmount: 2000, currency: 'USD', exchangeRate: 4100,
      date: '2026-11-15', description: '', reference: 'CAP-2', status: 'active', actorId: 'u1', actorName: 'Admin', createdAt: '',
    },
    {
      id: 'c3', type: 'capital_withdrawal', amount: 500, originalAmount: 500, currency: 'USD', exchangeRate: 4100,
      date: '2026-12-01', description: '', reference: 'CAP-3', status: 'active', actorId: 'u1', actorName: 'Admin', createdAt: '',
    },
    {
      id: 'c4', type: 'additional_capital', amount: 900, originalAmount: 900, currency: 'USD', exchangeRate: 4100,
      date: '2026-12-02', description: '', reference: 'CAP-4', status: 'reversed', actorId: 'u1', actorName: 'Admin', createdAt: '',
    },
  ];
  const summary = calculateCapitalSummary(tx, 1200);
  assert.equal(summary.totalInitialCapital, 5000);
  assert.equal(summary.totalAdditionalInvestment, 2000);
  assert.equal(summary.totalWithdrawals, 500);
  assert.equal(summary.totalContributedCapital, 6500);
  assert.equal(summary.currentBusinessEquity, 7700);
});

test('inventory valuation and working capital formulas match spec', () => {
  const products: Product[] = [
    {
      id: 'p1', name: 'Cam', sku: 'C1', brand: 'B', categoryId: 'cat1', condition: 'used', status: 'available',
      purchasePrice: 200, sellingPrice: 350, stockQty: 2, lowStockAlert: 2, description: '',
      images: [], specifications: [], variations: [], collections: [], createdAt: '', updatedAt: '',
    },
    {
      id: 'p2', name: 'Watch', sku: 'W1', brand: 'B', categoryId: 'cat1', condition: 'new', status: 'out_of_stock',
      purchasePrice: 100, sellingPrice: 200, stockQty: 0, lowStockAlert: 1, description: '',
      images: [], specifications: [], variations: [], collections: [], createdAt: '', updatedAt: '',
    },
  ];
  const movements: StockMovement[] = [
    {
      id: 'm1', productId: 'p1', productName: 'Cam', sku: 'C1', type: 'damaged', previousQty: 3, newQty: 2,
      quantityDelta: -1, unitCost: 200, totalValue: -200, reason: 'Drop', actorId: 'u1', actorName: 'A', createdAt: '',
    },
  ];
  const val = calculateInventoryValuation(products, movements, 2);
  assert.equal(val.totalQuantity, 2);
  assert.equal(val.totalPurchaseValue, 400);
  assert.equal(val.totalPotentialSalesValue, 700);
  assert.equal(val.estimatedPotentialGrossProfit, 300);
  assert.equal(val.lowStockCount, 1);
  assert.equal(val.outOfStockCount, 1);
  assert.equal(val.damagedValue, 200);

  const wc = calculateWorkingCapital(
    {
      cashOnHand: 500,
      bankBalance: 2500,
      accountsReceivable: 300,
      accountsPayable: 600,
      shortTermLiabilities: 400,
      reservedForExpenses: 700,
      updatedAt: '',
      updatedBy: 'Admin',
    },
    val.totalPurchaseValue,
  );
  assert.equal(wc.availableCash, 3000);
  assert.equal(wc.currentAssets, 3700);
  assert.equal(wc.currentLiabilities, 1000);
  assert.equal(wc.workingCapital, 2700);
  assert.equal(wc.availableForNewStock, 1700);
});

test('exports sanitize formula injection and role permissions restrict sensitive modules', () => {
  const csv = buildCsvContent(['Name', 'Amount'], [['=SUM(A1:A2)', 10]]);
  assert.ok(csv.includes('"\'=SUM(A1:A2)"'));

  const xls = buildExcelXml('P&L', ['Item', 'USD'], [['Net Profit', 120]]);
  assert.ok(xls.includes('<Worksheet ss:Name="P&amp;L">'));

  assert.equal(hasPermission({ role: 'sales_staff', permissions: ROLE_DEFAULT_PERMISSIONS.sales_staff }, 'capital.manage'), false);
  assert.equal(hasPermission({ role: 'inventory_manager', permissions: ROLE_DEFAULT_PERMISSIONS.inventory_manager }, 'reports.financial'), false);
  assert.equal(hasPermission({ role: 'accountant', permissions: ROLE_DEFAULT_PERMISSIONS.accountant }, 'expenses.manage'), true);
  assert.equal(hasPermission({ role: 'super_admin', permissions: [] }, 'settings.manage'), true);
});
