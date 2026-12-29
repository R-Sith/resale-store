import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAppHash, parseAppHash } from './routing';

test('parses root and empty hashes as store route', () => {
  assert.deepEqual(parseAppHash(''), { route: 'store', productId: null });
  assert.deepEqual(parseAppHash('#'), { route: 'store', productId: null });
  assert.deepEqual(parseAppHash('#unknown'), { route: 'store', productId: null });
});

test('parses standard static routes', () => {
  assert.deepEqual(parseAppHash('#admin'), { route: 'admin', productId: null });
  assert.deepEqual(parseAppHash('#checkout'), { route: 'checkout', productId: null });
  assert.deepEqual(parseAppHash('#account'), { route: 'account', productId: null });
});

test('parses valid product detail hashes and decodes IDs', () => {
  assert.deepEqual(parseAppHash('#product/prod-123'), { route: 'product', productId: 'prod-123' });
  assert.deepEqual(parseAppHash('#product/sku%2001'), { route: 'product', productId: 'sku 01' });
});

test('falls back safely on empty or malformed product hashes', () => {
  assert.deepEqual(parseAppHash('#product/'), { route: 'store', productId: null });
  assert.deepEqual(parseAppHash('#product/%E0%A4%A'), { route: 'store', productId: null });
});

test('builds canonical hashes for all routes', () => {
  assert.equal(buildAppHash('store'), '');
  assert.equal(buildAppHash('admin'), '#admin');
  assert.equal(buildAppHash('checkout'), '#checkout');
  assert.equal(buildAppHash('account'), '#account');
  assert.equal(buildAppHash('product', 'prod-42'), '#product/prod-42');
  assert.equal(buildAppHash('product', 'item 1/2'), '#product/item%201%2F2');
  assert.equal(buildAppHash('product', null), '');
});
