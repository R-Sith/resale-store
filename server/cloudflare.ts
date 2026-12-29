import type { DatabaseState } from '../src/shared/types.ts';

const CF_API_BASE = 'https://api.cloudflare.com/client/v4';
const REQUEST_TIMEOUT_MS = 15000;

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{8,128}$/;
const SAFE_BUCKET_RE = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/;
const SAFE_OBJECT_KEY_RE = /^[a-f0-9-]+\.(jpg|png|webp)$/i;

interface CloudflareConfig {
  accountId: string;
  apiToken: string;
  d1DatabaseId: string;
  kvNamespaceId: string;
  r2BucketName: string;
}

function readConfig(): CloudflareConfig {
  const accountId = (process.env.CLOUDFLARE_ACCOUNT_ID || '').trim();
  const apiToken = (process.env.CLOUDFLARE_API_TOKEN || '').trim();
  const d1DatabaseId = (process.env.CLOUDFLARE_D1_DATABASE_ID || '').trim();
  const kvNamespaceId = (process.env.CLOUDFLARE_KV_NAMESPACE_ID || '').trim();
  const r2BucketName = (process.env.CLOUDFLARE_R2_BUCKET_NAME || '').trim();
  return { accountId, apiToken, d1DatabaseId, kvNamespaceId, r2BucketName };
}

export function getCloudflareStatus() {
  const cfg = readConfig();
  const hasAuth = SAFE_ID_RE.test(cfg.accountId) && cfg.apiToken.length > 0;
  return {
    d1Connected: hasAuth && SAFE_ID_RE.test(cfg.d1DatabaseId),
    kvConnected: hasAuth && SAFE_ID_RE.test(cfg.kvNamespaceId),
    r2Connected: hasAuth && SAFE_BUCKET_RE.test(cfg.r2BucketName),
  };
}

export function isCloudflareD1Configured(): boolean {
  return getCloudflareStatus().d1Connected;
}

export function isCloudflareKvConfigured(): boolean {
  return getCloudflareStatus().kvConnected;
}

export function isCloudflareR2Configured(): boolean {
  return getCloudflareStatus().r2Connected;
}

interface D1QueryResponse<T = Record<string, unknown>> {
  success: boolean;
  errors?: { code?: number; message?: string }[];
  result?: { results?: T[]; success?: boolean }[];
}

export async function executeD1Query<T = Record<string, unknown>>(
  sql: string,
  params: (string | number | null)[] = [],
): Promise<T[]> {
  const cfg = readConfig();
  if (!isCloudflareD1Configured()) {
    throw new Error('Cloudflare D1 is not configured.');
  }
  const url = `${CF_API_BASE}/accounts/${encodeURIComponent(cfg.accountId)}/d1/database/${encodeURIComponent(cfg.d1DatabaseId)}/query`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.apiToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ sql, params }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`Cloudflare D1 request failed with status ${res.status}.`);
  }
  const data = (await res.json()) as D1QueryResponse<T>;
  if (!data.success) {
    const msg = data.errors?.[0]?.message || 'Cloudflare D1 query error.';
    throw new Error(msg);
  }
  return data.result?.[0]?.results ?? [];
}

const SCHEMA_STATEMENTS: string[] = [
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

let d1SchemaReady = false;

export async function ensureD1Schema(): Promise<void> {
  if (d1SchemaReady || !isCloudflareD1Configured()) return;
  for (const stmt of SCHEMA_STATEMENTS) {
    await executeD1Query(stmt);
  }
  d1SchemaReady = true;
}

export async function loadStateFromD1(): Promise<DatabaseState | null> {
  if (!isCloudflareD1Configured()) return null;
  await ensureD1Schema();
  const rows = await executeD1Query<{ state_json: string }>(
    'SELECT state_json FROM app_state_snapshot WHERE id = 1',
  );
  const raw = rows[0]?.state_json;
  if (!raw) return null;
  return JSON.parse(raw) as DatabaseState;
}

export async function saveStateToD1(state: DatabaseState): Promise<void> {
  if (!isCloudflareD1Configured()) return;
  await ensureD1Schema();
  const now = new Date().toISOString();

  // Persist atomic snapshot first so reads are always strongly consistent
  await executeD1Query(
    `INSERT INTO app_state_snapshot (id, state_json, updated_at)
     VALUES (1, ?, ?)
     ON CONFLICT(id) DO UPDATE SET state_json = excluded.state_json, updated_at = excluded.updated_at`,
    [JSON.stringify(state), now],
  );

  // Sync normalized SQL tables so data is directly queryable via Cloudflare D1 SQL
  await executeD1Query(
    `INSERT INTO settings (id, business_name_en, business_name_km, default_currency, exchange_rate_khr, data_json, updated_at)
     VALUES (1, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       business_name_en = excluded.business_name_en,
       business_name_km = excluded.business_name_km,
       default_currency = excluded.default_currency,
       exchange_rate_khr = excluded.exchange_rate_khr,
       data_json = excluded.data_json,
       updated_at = excluded.updated_at`,
    [
      state.settings.businessNameEn,
      state.settings.businessNameKm,
      state.settings.defaultCurrency,
      state.settings.exchangeRateKhr,
      JSON.stringify(state.settings),
      now,
    ],
  );

  await executeD1Query(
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
    [
      state.workingCapital.cashOnHand,
      state.workingCapital.bankBalance,
      state.workingCapital.accountsReceivable,
      state.workingCapital.accountsPayable,
      state.workingCapital.shortTermLiabilities,
      state.workingCapital.reservedForExpenses,
      JSON.stringify(state.workingCapital),
      now,
    ],
  );

  await executeD1Query(
    `INSERT INTO store_meta (meta_key, meta_value, updated_at)
     VALUES ('admin_claimed', ?, ?)
     ON CONFLICT(meta_key) DO UPDATE SET meta_value = excluded.meta_value, updated_at = excluded.updated_at`,
    [state.adminClaimed ? '1' : '0', now],
  );

  for (const cat of state.categories) {
    await executeD1Query(
      `INSERT INTO categories (id, slug, name_en, name_km, sort_order, data_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         slug = excluded.slug,
         name_en = excluded.name_en,
         name_km = excluded.name_km,
         sort_order = excluded.sort_order,
         data_json = excluded.data_json`,
      [cat.id, cat.slug, cat.nameEn, cat.nameKm, cat.sortOrder, JSON.stringify(cat), cat.createdAt],
    );
  }

  for (const prod of state.products) {
    await executeD1Query(
      `INSERT INTO products (id, sku, name, brand, category_id, condition, status, purchase_price, selling_price, discount_price, stock_qty, low_stock_alert, data_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         sku = excluded.sku,
         name = excluded.name,
         brand = excluded.brand,
         category_id = excluded.category_id,
         condition = excluded.condition,
         status = excluded.status,
         purchase_price = excluded.purchase_price,
         selling_price = excluded.selling_price,
         discount_price = excluded.discount_price,
         stock_qty = excluded.stock_qty,
         low_stock_alert = excluded.low_stock_alert,
         data_json = excluded.data_json,
         updated_at = excluded.updated_at`,
      [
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
      ],
    );
  }

  for (const order of state.orders) {
    await executeD1Query(
      `INSERT INTO orders (id, order_number, user_id, customer_name, status, payment_status, total_amount, total_cogs, data_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         status = excluded.status,
         payment_status = excluded.payment_status,
         total_amount = excluded.total_amount,
         total_cogs = excluded.total_cogs,
         data_json = excluded.data_json,
         updated_at = excluded.updated_at`,
      [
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
      ],
    );
  }

  for (const user of state.users) {
    await executeD1Query(
      `INSERT INTO users (id, email, name, role, active, data_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         email = excluded.email,
         name = excluded.name,
         role = excluded.role,
         active = excluded.active,
         data_json = excluded.data_json`,
      [user.id, user.email, user.name, user.role, user.active ? 1 : 0, JSON.stringify(user), user.createdAt],
    );
  }

  for (const exp of state.expenses) {
    await executeD1Query(
      `INSERT INTO expenses (id, category, amount, expense_date, status, data_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET status = excluded.status, data_json = excluded.data_json`,
      [exp.id, exp.category, exp.amount, exp.date, exp.status, JSON.stringify(exp), exp.createdAt],
    );
  }

  for (const cap of state.capitalTransactions) {
    await executeD1Query(
      `INSERT INTO capital_transactions (id, tx_type, amount, tx_date, status, data_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET status = excluded.status, data_json = excluded.data_json`,
      [cap.id, cap.type, cap.amount, cap.date, cap.status, JSON.stringify(cap), cap.createdAt],
    );
  }

  for (const sup of state.suppliers) {
    await executeD1Query(
      `INSERT INTO suppliers (id, name, phone, email, data_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name = excluded.name, phone = excluded.phone, email = excluded.email, data_json = excluded.data_json`,
      [sup.id, sup.name, sup.phone ?? null, sup.email ?? null, JSON.stringify(sup), sup.createdAt],
    );
  }

  for (const pur of state.purchases) {
    await executeD1Query(
      `INSERT INTO purchases (id, purchase_number, supplier_id, total_cost, status, purchase_date, data_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET status = excluded.status, data_json = excluded.data_json`,
      [pur.id, pur.purchaseNumber, pur.supplierId ?? null, pur.totalCost, pur.status, pur.purchaseDate, JSON.stringify(pur), pur.createdAt],
    );
  }

  // Append-only ledgers (insert ignore existing rows)
  for (const sm of state.stockMovements.slice(0, 200)) {
    await executeD1Query(
      `INSERT OR IGNORE INTO stock_movements (id, product_id, movement_type, quantity_delta, unit_cost, total_value, reference_id, data_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [sm.id, sm.productId, sm.type, sm.quantityDelta, sm.unitCost, sm.totalValue, sm.referenceId ?? null, JSON.stringify(sm), sm.createdAt],
    );
  }

  for (const ft of state.financialTransactions.slice(0, 200)) {
    await executeD1Query(
      `INSERT OR IGNORE INTO financial_transactions (id, tx_type, amount, signed_amount, reference_type, reference_id, tx_date, data_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [ft.id, ft.type, ft.amount, ft.signedAmount, ft.referenceType, ft.referenceId, ft.date, JSON.stringify(ft), ft.createdAt],
    );
  }

  for (const log of state.activityLogs.slice(0, 100)) {
    await executeD1Query(
      `INSERT OR IGNORE INTO activity_logs (id, actor_id, action, entity_type, entity_id, data_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [log.id, log.actorId, log.action, log.entityType, log.entityId, JSON.stringify(log), log.createdAt],
    );
  }
}

// ---------------------------------------------------------------------------
// Cloudflare KV (edge cache for settings & public catalog snapshot)
// ---------------------------------------------------------------------------
export async function kvPutJson(key: string, value: unknown, expirationTtlSeconds?: number): Promise<void> {
  const cfg = readConfig();
  if (!isCloudflareKvConfigured()) return;
  const qs = expirationTtlSeconds ? `?expiration_ttl=${Math.max(60, Math.floor(expirationTtlSeconds))}` : '';
  const url = `${CF_API_BASE}/accounts/${encodeURIComponent(cfg.accountId)}/storage/kv/namespaces/${encodeURIComponent(cfg.kvNamespaceId)}/values/${encodeURIComponent(key)}${qs}`;
  const res = await fetch(url, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${cfg.apiToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(value),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`Cloudflare KV write failed with status ${res.status}.`);
  }
}

export async function kvGetJson<T>(key: string): Promise<T | null> {
  const cfg = readConfig();
  if (!isCloudflareKvConfigured()) return null;
  const url = `${CF_API_BASE}/accounts/${encodeURIComponent(cfg.accountId)}/storage/kv/namespaces/${encodeURIComponent(cfg.kvNamespaceId)}/values/${encodeURIComponent(key)}`;
  const res = await fetch(url, {
    method: 'GET',
    headers: { Authorization: `Bearer ${cfg.apiToken}` },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`Cloudflare KV read failed with status ${res.status}.`);
  }
  return (await res.json()) as T;
}

// ---------------------------------------------------------------------------
// Cloudflare R2 (object storage for uploaded product images & payment proofs)
// ---------------------------------------------------------------------------
export async function r2PutObject(filename: string, buffer: Buffer, contentType: string): Promise<void> {
  const cfg = readConfig();
  if (!isCloudflareR2Configured()) {
    throw new Error('Cloudflare R2 is not configured.');
  }
  if (!SAFE_OBJECT_KEY_RE.test(filename)) {
    throw new Error('Invalid object key.');
  }
  const url = `${CF_API_BASE}/accounts/${encodeURIComponent(cfg.accountId)}/r2/buckets/${encodeURIComponent(cfg.r2BucketName)}/objects/${encodeURIComponent(filename)}`;
  const res = await fetch(url, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${cfg.apiToken}`,
      'Content-Type': contentType,
    },
    body: new Uint8Array(buffer),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`Cloudflare R2 upload failed with status ${res.status}.`);
  }
}

export async function r2GetObject(filename: string): Promise<Buffer | null> {
  const cfg = readConfig();
  if (!isCloudflareR2Configured()) return null;
  if (!SAFE_OBJECT_KEY_RE.test(filename)) return null;
  const url = `${CF_API_BASE}/accounts/${encodeURIComponent(cfg.accountId)}/r2/buckets/${encodeURIComponent(cfg.r2BucketName)}/objects/${encodeURIComponent(filename)}`;
  const res = await fetch(url, {
    method: 'GET',
    headers: { Authorization: `Bearer ${cfg.apiToken}` },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`Cloudflare R2 fetch failed with status ${res.status}.`);
  }
  return Buffer.from(await res.arrayBuffer());
}
