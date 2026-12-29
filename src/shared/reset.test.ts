import test from 'node:test';
import assert from 'node:assert/strict';
import { resetBusinessDataToZero } from './reset';
import type { DatabaseState } from './types';

test('resetBusinessDataToZero clears all business records and keeps users and settings', () => {
  const sample = {
    users: [{ id: 'u1', name: 'Admin', email: 'a@b.com', role: 'super_admin', active: true, permissions: [], passwordHash: 'hash', createdAt: '2026-01-01' }],
    sessions: [{ tokenHash: 'tok', userId: 'u1', createdAt: '2026-01-01', expiresAt: '2026-02-01' }],
    categories: [{ id: 'c1' }],
    products: [{ id: 'p1' }],
    stockMovements: [{ id: 'sm1' }],
    suppliers: [{ id: 's1' }],
    purchases: [{ id: 'pu1' }],
    orders: [{ id: 'o1' }],
    capitalTransactions: [{ id: 'cap1' }],
    expenses: [{ id: 'ex1' }],
    workingCapital: {
      cashOnHand: 500,
      bankBalance: 1200,
      accountsReceivable: 100,
      accountsPayable: 50,
      shortTermLiabilities: 20,
      reservedForExpenses: 200,
      updatedAt: '2026-01-01',
    },
    financialTransactions: [{ id: 'ft1' }],
    activityLogs: [{ id: 'log1' }],
    settings: { businessNameEn: 'TheFlipHouse' },
    adminClaimed: true,
    counters: { orderSeq: 1050, purchaseSeq: 1020, capitalSeq: 1009 },
  } as unknown as DatabaseState;

  const cleared = resetBusinessDataToZero(sample, '2026-12-29T00:00:00.000Z');

  assert.equal(cleared.categories.length, 0);
  assert.equal(cleared.products.length, 0);
  assert.equal(cleared.stockMovements.length, 0);
  assert.equal(cleared.suppliers.length, 0);
  assert.equal(cleared.purchases.length, 0);
  assert.equal(cleared.orders.length, 0);
  assert.equal(cleared.capitalTransactions.length, 0);
  assert.equal(cleared.expenses.length, 0);
  assert.equal(cleared.financialTransactions.length, 0);
  assert.equal(cleared.activityLogs.length, 0);

  assert.equal(cleared.workingCapital.cashOnHand, 0);
  assert.equal(cleared.workingCapital.bankBalance, 0);
  assert.equal(cleared.workingCapital.accountsReceivable, 0);
  assert.equal(cleared.workingCapital.accountsPayable, 0);
  assert.equal(cleared.workingCapital.shortTermLiabilities, 0);
  assert.equal(cleared.workingCapital.reservedForExpenses, 0);

  assert.deepEqual(cleared.counters, { orderSeq: 1001, purchaseSeq: 1001, capitalSeq: 1001 });
  assert.equal(cleared.users.length, 1);
  assert.equal(cleared.sessions.length, 1);
  assert.equal(cleared.adminClaimed, true);
  assert.equal(cleared.settings.businessNameEn, 'TheFlipHouse');
});
