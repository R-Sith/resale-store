import type { DatabaseState, UserRole } from '../src/shared/types.ts';
import type { Env } from './types.ts';
import { createInitialWorkerState, HERO_BANNER_IMAGE } from './seed.ts';

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS store_meta (meta_key TEXT PRIMARY KEY, meta_value TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY CHECK (id = 1), business_name_en TEXT NOT NULL, business_name_km TEXT NOT NULL, default_currency TEXT NOT NULL, exchange_rate_khr REAL NOT NULL, data_json TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS working_capital (id INTEGER PRIMARY KEY CHECK (id = 1), cash_on_hand REAL NOT NULL, bank_balance REAL NOT NULL, accounts_receivable REAL NOT NULL, accounts_payable REAL NOT NULL, short_term_liabilities REAL NOT NULL, reserved_for_expenses REAL NOT NULL, data_json TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, role TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, data_json TEXT NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires_at TEXT NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS categories (id TEXT PRIMARY KEY, slug TEXT NOT NULL UNIQUE, name_en TEXT NOT NULL, name_km TEXT NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0, data_json TEXT NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS products (id TEXT PRIMARY KEY, sku TEXT NOT NULL UNIQUE, name TEXT NOT NULL, brand TEXT NOT NULL, category_id TEXT NOT NULL, condition TEXT NOT NULL, status TEXT NOT NULL, purchase_price REAL NOT NULL, selling_price REAL NOT NULL, discount_price REAL, stock_qty INTEGER NOT NULL DEFAULT 0, low_stock_alert INTEGER NOT NULL DEFAULT 2, data_json TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS stock_movements (id TEXT PRIMARY KEY, product_id TEXT NOT NULL, movement_type TEXT NOT NULL, quantity_delta INTEGER NOT NULL, unit_cost REAL NOT NULL, total_value REAL NOT NULL, reference_id TEXT, data_json TEXT NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS suppliers (id TEXT PRIMARY KEY, name TEXT NOT NULL, phone TEXT, email TEXT, data_json TEXT NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS purchases (id TEXT PRIMARY KEY, purchase_number TEXT NOT NULL UNIQUE, supplier_id TEXT, total_cost REAL NOT NULL, status TEXT NOT NULL, purchase_date TEXT NOT NULL, data_json TEXT NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY, order_number TEXT NOT NULL UNIQUE, user_id TEXT, customer_name TEXT NOT NULL, status TEXT NOT NULL, payment_status TEXT NOT NULL, total_amount REAL NOT NULL, total_cogs REAL NOT NULL, data_json TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS capital_transactions (id TEXT PRIMARY KEY, tx_type TEXT NOT NULL, amount REAL NOT NULL, tx_date TEXT NOT NULL, status TEXT NOT NULL, data_json TEXT NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS expenses (id TEXT PRIMARY KEY, category TEXT NOT NULL, amount REAL NOT NULL, expense_date TEXT NOT NULL, status TEXT NOT NULL, data_json TEXT NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS financial_transactions (id TEXT PRIMARY KEY, tx_type TEXT NOT NULL, amount REAL NOT NULL, signed_amount REAL NOT NULL, reference_type TEXT NOT NULL, reference_id TEXT NOT NULL, tx_date TEXT NOT NULL, data_json TEXT NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS activity_logs (id TEXT PRIMARY KEY, actor_id TEXT NOT NULL, action TEXT NOT NULL, entity_type TEXT NOT NULL, entity_id TEXT NOT NULL, data_json TEXT NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS app_state_snapshot (id INTEGER PRIMARY KEY CHECK (id = 1), state_json TEXT NOT NULL, updated_at TEXT NOT NULL)`,
];

let schemaInitialized = false;

export async function ensureWorkerD1Schema(env: Env): Promise<void> {
  if (schemaInitialized) return;
  await env.DB.batch(SCHEMA_STATEMENTS.map((sql) => env.DB.prepare(sql)));
  schemaInitialized = true;
}

export async function clearWorkerBusinessTables(env: Env): Promise<void> {
  await ensureWorkerD1Schema(env);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM categories'),
    env.DB.prepare('DELETE FROM products'),
    env.DB.prepare('DELETE FROM stock_movements'),
    env.DB.prepare('DELETE FROM suppliers'),
    env.DB.prepare('DELETE FROM purchases'),
    env.DB.prepare('DELETE FROM orders'),
    env.DB.prepare('DELETE FROM capital_transactions'),
    env.DB.prepare('DELETE FROM expenses'),
    env.DB.prepare('DELETE FROM financial_transactions'),
    env.DB.prepare('DELETE FROM activity_logs'),
  ]);
}

export async function readWorkerState(env: Env): Promise<DatabaseState> {
  await ensureWorkerD1Schema(env);
  const row = await env.DB.prepare('SELECT state_json FROM app_state_snapshot WHERE id = 1').first<{
    state_json: string;
  }>();
  if (row?.state_json) {
    return JSON.parse(row.state_json) as DatabaseState;
  }
  const initial = createInitialWorkerState();
  await saveWorkerState(env, initial);
  return initial;
}

export async function saveWorkerState(env: Env, state: DatabaseState): Promise<void> {
  await ensureWorkerD1Schema(env);
  const now = new Date().toISOString();

  // Single atomic D1 batch: snapshot + normalized SQL tables
  const stmts = [
    env.DB.prepare(
      `INSERT INTO app_state_snapshot (id, state_json, updated_at)
       VALUES (1, ?, ?)
       ON CONFLICT(id) DO UPDATE SET state_json = excluded.state_json, updated_at = excluded.updated_at`,
    ).bind(JSON.stringify(state), now),
    env.DB.prepare(
      `INSERT INTO settings (id, business_name_en, business_name_km, default_currency, exchange_rate_khr, data_json, updated_at)
       VALUES (1, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         business_name_en = excluded.business_name_en,
         business_name_km = excluded.business_name_km,
         default_currency = excluded.default_currency,
         exchange_rate_khr = excluded.exchange_rate_khr,
         data_json = excluded.data_json,
         updated_at = excluded.updated_at`,
    ).bind(
      state.settings.businessNameEn,
      state.settings.businessNameKm,
      state.settings.defaultCurrency,
      state.settings.exchangeRateKhr,
      JSON.stringify(state.settings),
      now,
    ),
    env.DB.prepare(
      `INSERT INTO working_capital (id, cash_on_hand, bank_balance, accounts_receivable, accounts_payable, short_term_liabilities, reserved_for_expenses, data_json, updated_at)
       VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         cash_on_hand = excluded.cash_on_hand,
         bank_balance = excluded.bank_balance,
         accounts_receivable = excluded.accounts_receivable,
         accounts_payable = excluded.accounts_payable,
         short_term_liabilities = excluded.short_term_liabilities,
         reserved_for_expenses = excluded.reserved_for_expenses,
         data_json = excluded.data_json,
         updated_at = excluded.updated_at`,
    ).bind(
      state.workingCapital.cashOnHand,
      state.workingCapital.bankBalance,
      state.workingCapital.accountsReceivable,
      state.workingCapital.accountsPayable,
      state.workingCapital.shortTermLiabilities,
      state.workingCapital.reservedForExpenses,
      JSON.stringify(state.workingCapital),
      now,
    ),
    env.DB.prepare(
      `INSERT INTO store_meta (meta_key, meta_value, updated_at)
       VALUES ('admin_claimed', ?, ?)
       ON CONFLICT(meta_key) DO UPDATE SET meta_value = excluded.meta_value, updated_at = excluded.updated_at`,
    ).bind(state.adminClaimed ? '1' : '0', now),
  ];

  for (const cat of state.categories) {
    stmts.push(
      env.DB.prepare(
        `INSERT INTO categories (id, slug, name_en, name_km, sort_order, data_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET slug = excluded.slug, name_en = excluded.name_en, name_km = excluded.name_km, sort_order = excluded.sort_order, data_json = excluded.data_json`,
      ).bind(cat.id, cat.slug, cat.nameEn, cat.nameKm, cat.sortOrder, JSON.stringify(cat), cat.createdAt),
    );
  }

  for (const prod of state.products) {
    stmts.push(
      env.DB.prepare(
        `INSERT INTO products (id, sku, name, brand, category_id, condition, status, purchase_price, selling_price, discount_price, stock_qty, low_stock_alert, data_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET sku = excluded.sku, name = excluded.name, brand = excluded.brand, category_id = excluded.category_id, condition = excluded.condition, status = excluded.status, purchase_price = excluded.purchase_price, selling_price = excluded.selling_price, discount_price = excluded.discount_price, stock_qty = excluded.stock_qty, low_stock_alert = excluded.low_stock_alert, data_json = excluded.data_json, updated_at = excluded.updated_at`,
      ).bind(
        prod.id,
        prod.sku,
        prod.name,
        prod.brand,
        prod.categoryId,
        prod.condition,
        prod.status,
        prod.purchasePrice,
        prod.sellingPrice,
        prod.discountPrice ?? null,
        prod.stockQty,
        prod.lowStockAlert,
        JSON.stringify(prod),
        prod.createdAt,
        prod.updatedAt,
      ),
    );
  }

  for (const order of state.orders) {
    stmts.push(
      env.DB.prepare(
        `INSERT INTO orders (id, order_number, user_id, customer_name, status, payment_status, total_amount, total_cogs, data_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET status = excluded.status, payment_status = excluded.payment_status, total_amount = excluded.total_amount, total_cogs = excluded.total_cogs, data_json = excluded.data_json, updated_at = excluded.updated_at`,
      ).bind(
        order.id,
        order.orderNumber,
        order.customerId ?? null,
        order.customerName,
        order.status,
        order.paymentStatus,
        order.totalAmount,
        order.totalCogs,
        JSON.stringify(order),
        order.createdAt,
        order.updatedAt,
      ),
    );
  }

  for (const user of state.users) {
    stmts.push(
      env.DB.prepare(
        `INSERT INTO users (id, email, name, role, active, data_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET email = excluded.email, name = excluded.name, role = excluded.role, active = excluded.active, data_json = excluded.data_json`,
      ).bind(user.id, user.email, user.name, user.role, user.active ? 1 : 0, JSON.stringify(user), user.createdAt),
    );
  }

  for (const exp of state.expenses) {
    stmts.push(
      env.DB.prepare(
        `INSERT INTO expenses (id, category, amount, expense_date, status, data_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET status = excluded.status, data_json = excluded.data_json`,
      ).bind(exp.id, exp.category, exp.amount, exp.date, exp.status, JSON.stringify(exp), exp.createdAt),
    );
  }

  for (const cap of state.capitalTransactions) {
    stmts.push(
      env.DB.prepare(
        `INSERT INTO capital_transactions (id, tx_type, amount, tx_date, status, data_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET status = excluded.status, data_json = excluded.data_json`,
      ).bind(cap.id, cap.type, cap.amount, cap.date, cap.status, JSON.stringify(cap), cap.createdAt),
    );
  }

  for (const sup of state.suppliers) {
    stmts.push(
      env.DB.prepare(
        `INSERT INTO suppliers (id, name, phone, email, data_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, phone = excluded.phone, email = excluded.email, data_json = excluded.data_json`,
      ).bind(sup.id, sup.name, sup.phone ?? null, sup.email ?? null, JSON.stringify(sup), sup.createdAt),
    );
  }

  for (const pur of state.purchases) {
    stmts.push(
      env.DB.prepare(
        `INSERT INTO purchases (id, purchase_number, supplier_id, total_cost, status, purchase_date, data_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET status = excluded.status, data_json = excluded.data_json`,
      ).bind(pur.id, pur.purchaseNumber, pur.supplierId ?? null, pur.totalCost, pur.status, pur.purchaseDate, JSON.stringify(pur), pur.createdAt),
    );
  }

  for (const sm of state.stockMovements.slice(0, 100)) {
    stmts.push(
      env.DB.prepare(
        `INSERT OR IGNORE INTO stock_movements (id, product_id, movement_type, quantity_delta, unit_cost, total_value, reference_id, data_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(sm.id, sm.productId, sm.type, sm.quantityDelta, sm.unitCost, sm.totalValue, sm.referenceId ?? null, JSON.stringify(sm), sm.createdAt),
    );
  }

  for (const ft of state.financialTransactions.slice(0, 100)) {
    stmts.push(
      env.DB.prepare(
        `INSERT OR IGNORE INTO financial_transactions (id, tx_type, amount, signed_amount, reference_type, reference_id, tx_date, data_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(ft.id, ft.type, ft.amount, ft.signedAmount, ft.referenceType, ft.referenceId, ft.date, JSON.stringify(ft), ft.createdAt),
    );
  }

  for (const log of state.activityLogs.slice(0, 50)) {
    stmts.push(
      env.DB.prepare(
        `INSERT OR IGNORE INTO activity_logs (id, actor_id, action, entity_type, entity_id, data_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).bind(log.id, log.actorId, log.action, log.entityType, log.entityId, JSON.stringify(log), log.createdAt),
    );
  }

  // Execute in chunks of 50 statements to stay comfortably within D1 batch limits
  const chunkSize = 50;
  for (let i = 0; i < stmts.length; i += chunkSize) {
    await env.DB.batch(stmts.slice(i, i + chunkSize));
  }

  // Refresh KV edge caches when bound
  if (env.STORE_KV) {
    const publicCatalog = buildPublicCatalogPayload(state);
    await Promise.allSettled([
      env.STORE_KV.put('store:settings', JSON.stringify(state.settings), { expirationTtl: 3600 }),
      env.STORE_KV.put('public:catalog', JSON.stringify(publicCatalog), { expirationTtl: 300 }),
    ]);
  }
}

export function buildPublicCatalogPayload(state: DatabaseState) {
  return {
    heroImage: HERO_BANNER_IMAGE,
    settings: state.settings,
    categories: [...state.categories].sort((a, b) => a.sortOrder - b.sortOrder),
    products: state.products
      .filter((p) => p.status !== 'hidden')
      .map((p) => ({
        ...p,
        status: p.stockQty > 0 ? p.status : 'out_of_stock',
        purchasePrice: 0,
      })),
    adminClaimed: state.adminClaimed,
  };
}

export function appendWorkerActivityLog(
  db: DatabaseState,
  entry: {
    actorId: string;
    actorName: string;
    actorRole: UserRole;
    action: string;
    entityType: string;
    entityId: string;
    previousValue?: unknown;
    newValue?: unknown;
    ipAddress: string;
  },
) {
  const stringify = (val: unknown): string | null => {
    if (val === undefined || val === null) return null;
    if (typeof val === 'string') return val.slice(0, 600);
    return JSON.stringify(val).slice(0, 600);
  };
  db.activityLogs.unshift({
    id: crypto.randomUUID(),
    actorId: entry.actorId,
    actorName: entry.actorName,
    actorRole: entry.actorRole,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    previousValue: stringify(entry.previousValue),
    newValue: stringify(entry.newValue),
    ipAddress: entry.ipAddress,
    createdAt: new Date().toISOString(),
  });
  if (db.activityLogs.length > 2000) {
    db.activityLogs = db.activityLogs.slice(0, 2000);
  }
}
