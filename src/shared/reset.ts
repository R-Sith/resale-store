import type { DatabaseState } from './types.ts';

export function createZeroWorkingCapital(now = new Date().toISOString()): DatabaseState['workingCapital'] {
  return {
    cashOnHand: 0,
    bankBalance: 0,
    accountsReceivable: 0,
    accountsPayable: 0,
    shortTermLiabilities: 0,
    reservedForExpenses: 0,
    updatedAt: now,
    updatedBy: 'System',
  };
}

/**
 * Resets all business/inventory/order/accounting data back to zero.
 * Keeps user accounts, active sessions, adminClaimed, and business settings intact.
 */
export function resetBusinessDataToZero(
  state: DatabaseState,
  now = new Date().toISOString(),
): DatabaseState {
  return {
    ...state,
    categories: [],
    products: [],
    stockMovements: [],
    suppliers: [],
    purchases: [],
    orders: [],
    capitalTransactions: [],
    expenses: [],
    workingCapital: createZeroWorkingCapital(now),
    financialTransactions: [],
    activityLogs: [],
    counters: {
      orderSeq: 1001,
      purchaseSeq: 1001,
      capitalSeq: 1001,
    },
  };
}
