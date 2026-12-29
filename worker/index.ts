import { z } from 'zod';
import {
  allocatePurchaseLandedCosts,
  calculateCapitalSummary,
  calculateFinancialSummary,
  calculateInventoryValuation,
  calculateOrderTotals,
  calculateWeightedAverageCost,
  calculateWorkingCapital,
  convertToUsd,
  getEffectiveSellingPrice,
  roundMoney,
} from '../src/shared/accounting.ts';
import {
  ALL_PERMISSIONS,
  ROLE_DEFAULT_PERMISSIONS,
  hasPermission,
} from '../src/shared/permissions.ts';
import type {
  CurrencyCode,
  DatabaseState,
  OrderStatus,
  PermissionKey,
  ProductStatus,
  PublicUser,
  UserRole,
} from '../src/shared/types.ts';
import {
  SAFE_UPLOAD_KEY_RE,
  constantTimeEqual,
  getMimeFromFilename,
  hashPassword,
  randomTokenHex,
  sha256Hex,
  validateAndDecodeImage,
  verifyPassword,
} from './crypto.ts';
import { resetBusinessDataToZero } from '../src/shared/reset.ts';
import {
  appendWorkerActivityLog,
  buildPublicCatalogPayload,
  clearWorkerBusinessTables,
  readWorkerState,
  saveWorkerState,
} from './storage.ts';
import type { Env } from './types.ts';

const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};

const safeUrlSchema = z
  .string()
  .max(500)
  .refine(
    (v) =>
      v === '' ||
      v.startsWith('/api/uploads/') ||
      v.startsWith('/images/') ||
      v.startsWith('/src/assets/') ||
      /^https?:\/\//i.test(v),
    'Invalid URL',
  );

function json(data: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...SECURITY_HEADERS,
      ...extraHeaders,
    },
  });
}

async function readJsonBody(request: Request): Promise<{ ok: true; data: unknown } | { ok: false }> {
  try {
    const data = await request.json();
    return { ok: true, data };
  } catch {
    return { ok: false };
  }
}

function getClientIp(request: Request): string {
  const cfIp = request.headers.get('CF-Connecting-IP');
  if (cfIp && cfIp.trim()) return cfIp.trim();
  const forwarded = request.headers.get('X-Forwarded-For');
  if (forwarded && forwarded.trim()) return forwarded.split(',')[0].trim();
  return 'unknown';
}

function extractBearerToken(request: Request): string | null {
  const authHeader = request.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice('Bearer '.length).trim();
  return token.length > 0 ? token : null;
}

function toPublicUser(user: {
  id: string;
  name: string;
  email: string;
  phone?: string;
  defaultAddress?: string;
  role: PublicUser['role'];
  permissions: PermissionKey[];
  preferredLanguage: PublicUser['preferredLanguage'];
  active: boolean;
  createdAt: string;
}): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    defaultAddress: user.defaultAddress,
    role: user.role,
    permissions: user.permissions,
    preferredLanguage: user.preferredLanguage,
    active: user.active,
    createdAt: user.createdAt,
  };
}

async function getAuthUser(db: DatabaseState, request: Request): Promise<PublicUser | null> {
  const token = extractBearerToken(request);
  if (!token) return null;
  const tokenHash = await sha256Hex(token);
  const nowIso = new Date().toISOString();
  const session = db.sessions.find((s) => s.tokenHash === tokenHash && s.expiresAt > nowIso);
  if (!session) return null;
  const user = db.users.find((u) => u.id === session.userId && u.active);
  return user ? toPublicUser(user) : null;
}

async function addSession(db: DatabaseState, userId: string): Promise<string> {
  const token = randomTokenHex(32);
  const tokenHash = await sha256Hex(token);
  const now = new Date();
  const nowIso = now.toISOString();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();
  db.sessions = db.sessions.filter((s) => s.expiresAt > nowIso);
  db.sessions.push({ tokenHash, userId, createdAt: nowIso, expiresAt });
  return token;
}

function requirePermissionCheck(user: PublicUser | null, permission: PermissionKey): Response | null {
  if (!user) return json({ error: 'Authentication required. Please sign in.' }, 401);
  if (!hasPermission(user, permission)) {
    return json({ error: 'You do not have permission to perform this action.' }, 403);
  }
  return null;
}

function isStorageReady(env: Env) {
  return {
    mode: 'cloudflare-workers' as const,
    d1Connected: Boolean(env.DB),
    kvConnected: Boolean(env.STORE_KV),
    r2Connected: Boolean(env.STORE_R2),
  };
}

async function handleApi(request: Request, env: Env, url: URL): Promise<Response> {
  const method = request.method.toUpperCase();
  const pathname = url.pathname;

  if (!env.DB) {
    return json({ error: 'Cloudflare D1 database binding (DB) is not configured.' }, 503);
  }

  // ---------------------------------------------------------------------------
  // Uploads (Cloudflare R2 + magic-byte validation)
  // ---------------------------------------------------------------------------
  const uploadGetMatch = /^\/api\/uploads\/([^/]+)$/.exec(pathname);
  if (method === 'GET' && uploadGetMatch) {
    const filename = decodeURIComponent(uploadGetMatch[1]);
    if (!SAFE_UPLOAD_KEY_RE.test(filename)) {
      return json({ error: 'Invalid filename.' }, 400);
    }
    if (!env.STORE_R2) {
      return json({ error: 'Image storage (R2) is not configured.' }, 503);
    }
    const obj = await env.STORE_R2.get(filename);
    if (!obj) {
      return json({ error: 'Image not found.' }, 404);
    }
    const buf = await obj.arrayBuffer();
    return new Response(buf, {
      status: 200,
      headers: {
        'Content-Type': obj.httpMetadata?.contentType || getMimeFromFilename(filename),
        'Cache-Control': 'public, max-age=31536000, immutable',
        ...SECURITY_HEADERS,
      },
    });
  }

  if (method === 'POST' && (pathname === '/api/uploads/image' || pathname === '/api/public/upload-proof')) {
    if (pathname === '/api/uploads/image') {
      const db = await readWorkerState(env);
      const user = await getAuthUser(db, request);
      if (!user) return json({ error: 'Authentication required. Please sign in.' }, 401);
    }
    if (!env.STORE_R2) {
      return json({ error: 'Image storage (R2) is not bound in wrangler.toml.' }, 503);
    }
    const body = await readJsonBody(request);
    if (!body.ok) return json({ error: 'Invalid JSON request body.' }, 400);
    const parsed = z.object({ dataUrl: z.string().min(20) }).safeParse(body.data);
    if (!parsed.success) return json({ error: 'Valid image data is required.' }, 400);

    try {
      const { bytes, mime, ext } = validateAndDecodeImage(parsed.data.dataUrl);
      const filename = `${crypto.randomUUID()}${ext}`;
      await env.STORE_R2.put(filename, bytes, { httpMetadata: { contentType: mime } });
      return json({ url: `/api/uploads/${filename}` }, 201);
    } catch (err) {
      return json({ error: err instanceof Error ? err.message : 'Upload failed.' }, 400);
    }
  }

  // ---------------------------------------------------------------------------
  // Public Storefront Catalog (KV edge-cached, NO purchasePrice leaks)
  // ---------------------------------------------------------------------------
  if (method === 'GET' && pathname === '/api/public/catalog') {
    if (env.STORE_KV) {
      try {
        const cached = await env.STORE_KV.get<ReturnType<typeof buildPublicCatalogPayload>>(
          'public:catalog',
          'json',
        );
        if (cached && Array.isArray(cached.products) && cached.settings) {
          return json(cached, 200, { 'Cache-Control': 'public, max-age=30' });
        }
      } catch {
        // Fall back to D1 if KV cache read fails
      }
    }
    const db = await readWorkerState(env);
    const payload = buildPublicCatalogPayload(db);
    if (env.STORE_KV) {
      try {
        await env.STORE_KV.put('public:catalog', JSON.stringify(payload), { expirationTtl: 300 });
      } catch {
        // Ignore KV warm failure
      }
    }
    return json(payload, 200, { 'Cache-Control': 'public, max-age=30' });
  }

  // ---------------------------------------------------------------------------
  // Authentication (Web Crypto PBKDF2-SHA256 + D1 sessions)
  // ---------------------------------------------------------------------------
  if (method === 'GET' && pathname === '/api/auth/status') {
    const db = await readWorkerState(env);
    const user = await getAuthUser(db, request);
    const hasPasscodeEnv = Boolean((env.ADMIN_BOOTSTRAP_PASSCODE || '').trim());
    return json({
      adminClaimed: db.adminClaimed,
      requiresSetupPasscode: !db.adminClaimed && hasPasscodeEnv,
      user,
    });
  }

  if (method === 'POST' && pathname === '/api/auth/setup-admin') {
    const body = await readJsonBody(request);
    if (!body.ok) return json({ error: 'Invalid JSON request body.' }, 400);
    const parsed = z
      .object({
        name: z.string().trim().min(2).max(80),
        email: z.string().trim().email().max(120),
        password: z.string().min(6).max(128),
        passcode: z.string().optional(),
      })
      .safeParse(body.data);
    if (!parsed.success) {
      return json({ error: 'Please enter a valid name, email, and password (min 6 characters).' }, 400);
    }

    const envPasscode = (env.ADMIN_BOOTSTRAP_PASSCODE || '').trim();
    if (envPasscode && !constantTimeEqual((parsed.data.passcode || '').trim(), envPasscode)) {
      return json({ error: 'Invalid setup passcode.' }, 403);
    }

    const db = await readWorkerState(env);
    if (db.adminClaimed) {
      return json({ error: 'Super Admin account has already been set up. Please sign in.' }, 409);
    }
    const emailLower = parsed.data.email.toLowerCase();
    if (db.users.some((u) => u.email.toLowerCase() === emailLower)) {
      return json({ error: 'An account with this email already exists.' }, 409);
    }
    const user = {
      id: crypto.randomUUID(),
      name: parsed.data.name,
      email: emailLower,
      role: 'super_admin' as const,
      permissions: [...ALL_PERMISSIONS],
      preferredLanguage: db.settings.defaultLanguage,
      active: true,
      passwordHash: await hashPassword(parsed.data.password),
      createdAt: new Date().toISOString(),
    };
    db.users.push(user);
    db.adminClaimed = true;
    const token = await addSession(db, user.id);
    appendWorkerActivityLog(db, {
      actorId: user.id,
      actorName: user.name,
      actorRole: user.role,
      action: 'admin.setup_claimed',
      entityType: 'user',
      entityId: user.id,
      newValue: { email: user.email, role: user.role },
      ipAddress: getClientIp(request),
    });
    await saveWorkerState(env, db);
    return json({ token, user: toPublicUser(user) }, 201);
  }

  if (method === 'POST' && pathname === '/api/auth/register') {
    const body = await readJsonBody(request);
    if (!body.ok) return json({ error: 'Invalid JSON request body.' }, 400);
    const parsed = z
      .object({
        name: z.string().trim().min(2).max(80),
        email: z.string().trim().email().max(120),
        password: z.string().min(6).max(128),
        phone: z.string().trim().max(40).optional(),
        defaultAddress: z.string().trim().max(240).optional(),
      })
      .safeParse(body.data);
    if (!parsed.success) {
      return json({ error: 'Please provide valid name, email, and password (min 6 characters).' }, 400);
    }

    const db = await readWorkerState(env);
    const emailLower = parsed.data.email.toLowerCase();
    if (db.users.some((u) => u.email.toLowerCase() === emailLower)) {
      return json({ error: 'An account with this email already exists.' }, 409);
    }
    const next = {
      id: crypto.randomUUID(),
      name: parsed.data.name,
      email: emailLower,
      phone: parsed.data.phone || '',
      defaultAddress: parsed.data.defaultAddress || '',
      role: 'customer' as const,
      permissions: [] as PermissionKey[],
      preferredLanguage: db.settings.defaultLanguage,
      active: true,
      passwordHash: await hashPassword(parsed.data.password),
      createdAt: new Date().toISOString(),
    };
    db.users.push(next);
    const token = await addSession(db, next.id);
    await saveWorkerState(env, db);
    return json({ token, user: toPublicUser(next) }, 201);
  }

  if (method === 'POST' && pathname === '/api/auth/login') {
    const body = await readJsonBody(request);
    if (!body.ok) return json({ error: 'Invalid JSON request body.' }, 400);
    const parsed = z
      .object({
        email: z.string().trim().email(),
        password: z.string().min(1),
      })
      .safeParse(body.data);
    if (!parsed.success) {
      return json({ error: 'Please enter email and password.' }, 400);
    }

    const db = await readWorkerState(env);
    const emailLower = parsed.data.email.toLowerCase();
    const found = db.users.find((u) => u.email.toLowerCase() === emailLower && u.active);
    if (!found || !(await verifyPassword(parsed.data.password, found.passwordHash))) {
      return json({ error: 'Invalid email or password.' }, 401);
    }
    const token = await addSession(db, found.id);
    await saveWorkerState(env, db);
    return json({ token, user: toPublicUser(found) });
  }

  if (method === 'POST' && pathname === '/api/auth/logout') {
    const token = extractBearerToken(request);
    if (token) {
      const db = await readWorkerState(env);
      const tokenHash = await sha256Hex(token);
      db.sessions = db.sessions.filter((s) => s.tokenHash !== tokenHash);
      await saveWorkerState(env, db);
    }
    return json({ ok: true });
  }

  if (method === 'PATCH' && pathname === '/api/auth/profile') {
    const db = await readWorkerState(env);
    const authUser = await getAuthUser(db, request);
    if (!authUser) return json({ error: 'Authentication required. Please sign in.' }, 401);
    const body = await readJsonBody(request);
    if (!body.ok) return json({ error: 'Invalid JSON request body.' }, 400);
    const parsed = z
      .object({
        name: z.string().trim().min(2).max(80).optional(),
        phone: z.string().trim().max(40).optional(),
        defaultAddress: z.string().trim().max(240).optional(),
        preferredLanguage: z.enum(['en', 'km']).optional(),
      })
      .safeParse(body.data);
    if (!parsed.success) return json({ error: 'Invalid profile details.' }, 400);

    const user = db.users.find((u) => u.id === authUser.id);
    if (!user) return json({ error: 'User not found.' }, 404);
    if (parsed.data.name !== undefined) user.name = parsed.data.name;
    if (parsed.data.phone !== undefined) user.phone = parsed.data.phone;
    if (parsed.data.defaultAddress !== undefined) user.defaultAddress = parsed.data.defaultAddress;
    if (parsed.data.preferredLanguage !== undefined) user.preferredLanguage = parsed.data.preferredLanguage;
    await saveWorkerState(env, db);
    return json({ user: toPublicUser(user) });
  }

  // ---------------------------------------------------------------------------
  // Customer Order Checkout & History
  // ---------------------------------------------------------------------------
  if (method === 'POST' && pathname === '/api/orders') {
    const body = await readJsonBody(request);
    if (!body.ok) return json({ error: 'Invalid JSON request body.' }, 400);
    const parsed = z
      .object({
        customerName: z.string().trim().min(2).max(100),
        customerPhone: z.string().trim().min(5).max(40),
        customerEmail: z.string().trim().email().max(120).optional().or(z.literal('')),
        deliveryAddress: z.string().trim().min(4).max(280),
        deliveryNote: z.string().trim().max(280).optional(),
        paymentMethod: z.enum(['cash_on_delivery', 'bank_transfer', 'manual_confirmation']),
        paymentReference: z.string().trim().max(100).optional(),
        paymentProofUrl: safeUrlSchema.optional(),
        currency: z.enum(['USD', 'KHR']).default('USD'),
        items: z
          .array(
            z.object({
              productId: z.string().min(1),
              quantity: z.number().int().min(1).max(99),
              variationLabel: z.string().max(80).optional(),
            }),
          )
          .min(1),
      })
      .safeParse(body.data);
    if (!parsed.success) {
      return json({ error: 'Please complete all required delivery and cart details.' }, 400);
    }

    const db = await readWorkerState(env);
    const authUser = await getAuthUser(db, request);
    const methodCfg = db.settings.paymentMethods[parsed.data.paymentMethod];
    if (!methodCfg || !methodCfg.enabled) {
      return json({ error: 'Selected payment method is currently disabled.' }, 400);
    }

    const builtItems = [];
    let totalCogs = 0;
    for (const reqItem of parsed.data.items) {
      const product = db.products.find((p) => p.id === reqItem.productId && p.status !== 'hidden');
      if (!product) {
        return json({ error: 'One or more items in your cart are no longer available.' }, 400);
      }
      if (product.stockQty < reqItem.quantity) {
        return json({ error: `Insufficient stock for ${product.name} (${product.stockQty} left).` }, 400);
      }
      const variation = reqItem.variationLabel
        ? product.variations.find((v) => v.label === reqItem.variationLabel)
        : undefined;
      const unitPrice = roundMoney(getEffectiveSellingPrice(product) + (variation?.priceDelta || 0));
      const unitCost = roundMoney(product.purchasePrice);
      const lineTotal = roundMoney(unitPrice * reqItem.quantity);
      const lineCogs = roundMoney(unitCost * reqItem.quantity);
      totalCogs += lineCogs;

      builtItems.push({
        productId: product.id,
        productName: product.name,
        sku: product.sku,
        variationLabel: reqItem.variationLabel,
        quantity: reqItem.quantity,
        unitPrice,
        unitCost,
        lineTotal,
        lineCogs,
        image: product.images[0],
      });
    }

    const totals = calculateOrderTotals(builtItems, 0, db.settings);
    db.counters.orderSeq += 1;
    const orderNumber = `${db.settings.invoicePrefix || 'ORD'}-${db.counters.orderSeq}`;
    const now = new Date().toISOString();

    const nextOrder = {
      id: crypto.randomUUID(),
      orderNumber,
      customerId: authUser?.id,
      customerName: parsed.data.customerName,
      customerPhone: parsed.data.customerPhone,
      customerEmail: parsed.data.customerEmail || authUser?.email || undefined,
      deliveryAddress: parsed.data.deliveryAddress,
      deliveryNote: parsed.data.deliveryNote || undefined,
      items: builtItems,
      subtotal: totals.subtotal,
      discountAmount: totals.discountAmount,
      taxAmount: totals.taxAmount,
      deliveryFee: totals.deliveryFee,
      totalAmount: totals.totalAmount,
      totalCogs: roundMoney(totalCogs),
      currency: parsed.data.currency as CurrencyCode,
      exchangeRate: db.settings.exchangeRateKhr,
      paymentMethod: parsed.data.paymentMethod,
      paymentStatus: 'unpaid' as const,
      paymentReference: parsed.data.paymentReference || undefined,
      paymentProofUrl: parsed.data.paymentProofUrl || undefined,
      status: 'pending' as const,
      stockDeducted: false,
      createdAt: now,
      updatedAt: now,
    };

    db.orders.unshift(nextOrder);
    appendWorkerActivityLog(db, {
      actorId: authUser?.id || 'guest',
      actorName: authUser?.name || parsed.data.customerName,
      actorRole: authUser?.role || 'customer',
      action: 'order.created',
      entityType: 'order',
      entityId: nextOrder.orderNumber,
      newValue: { totalAmount: nextOrder.totalAmount, items: nextOrder.items.length },
      ipAddress: getClientIp(request),
    });
    await saveWorkerState(env, db);
    return json({ order: nextOrder }, 201);
  }

  if (method === 'GET' && pathname === '/api/orders/mine') {
    const db = await readWorkerState(env);
    const user = await getAuthUser(db, request);
    if (!user) return json({ error: 'Authentication required. Please sign in.' }, 401);
    const mine = db.orders
      .filter(
        (o) =>
          o.customerId === user.id ||
          (o.customerEmail && o.customerEmail.toLowerCase() === user.email.toLowerCase()),
      )
      .map((o) => ({
        ...o,
        totalCogs: 0,
        items: o.items.map((i) => ({ ...i, unitCost: 0, lineCogs: 0 })),
      }));
    return json({ orders: mine });
  }

  // ---------------------------------------------------------------------------
  // Admin API (all require authenticated active user)
  // ---------------------------------------------------------------------------
  if (pathname.startsWith('/api/admin/')) {
    const db = await readWorkerState(env);
    const authUser = await getAuthUser(db, request);
    if (!authUser) {
      return json({ error: 'Authentication required. Please sign in.' }, 401);
    }

    if (method === 'GET' && pathname === '/api/admin/bootstrap') {
      if (authUser.role === 'customer') {
        return json({ error: 'Staff access required.' }, 403);
      }
      const canFinancial =
        hasPermission(authUser, 'reports.financial') ||
        hasPermission(authUser, 'capital.manage') ||
        hasPermission(authUser, 'expenses.manage');
      const canCapital =
        hasPermission(authUser, 'capital.manage') || hasPermission(authUser, 'reports.financial');
      const canWorkingCap =
        hasPermission(authUser, 'working_capital.manage') ||
        hasPermission(authUser, 'reports.financial');
      const canExpenses =
        hasPermission(authUser, 'expenses.manage') || hasPermission(authUser, 'reports.financial');
      const canPurchases =
        hasPermission(authUser, 'purchases.manage') || hasPermission(authUser, 'inventory.manage');
      const canUsers = hasPermission(authUser, 'users.manage');
      const canLogs = hasPermission(authUser, 'activity_logs.view');

      const safeProducts = db.products.map((p) =>
        hasPermission(authUser, 'inventory.manage') ||
        hasPermission(authUser, 'products.manage') ||
        canFinancial
          ? p
          : { ...p, purchasePrice: 0 },
      );

      const customersMap = new Map<
        string,
        {
          key: string;
          name: string;
          email: string;
          phone: string;
          address: string;
          orderCount: number;
          totalSpent: number;
          lastOrderDate: string;
        }
      >();
      for (const o of db.orders) {
        const key = (o.customerEmail || o.customerPhone || o.customerName).toLowerCase();
        const existing = customersMap.get(key);
        const spent = o.status === 'completed' ? o.totalAmount : 0;
        if (existing) {
          existing.orderCount += 1;
          existing.totalSpent = roundMoney(existing.totalSpent + spent);
          if (o.createdAt > existing.lastOrderDate) existing.lastOrderDate = o.createdAt;
        } else {
          customersMap.set(key, {
            key,
            name: o.customerName,
            email: o.customerEmail || '',
            phone: o.customerPhone,
            address: o.deliveryAddress,
            orderCount: 1,
            totalSpent: spent,
            lastOrderDate: o.createdAt,
          });
        }
      }
      for (const u of db.users.filter((x) => x.role === 'customer')) {
        const key = u.email.toLowerCase();
        if (!customersMap.has(key)) {
          customersMap.set(key, {
            key,
            name: u.name,
            email: u.email,
            phone: u.phone || '',
            address: u.defaultAddress || '',
            orderCount: 0,
            totalSpent: 0,
            lastOrderDate: u.createdAt,
          });
        }
      }

      const allTimeFin = calculateFinancialSummary(db.orders, db.expenses, db.purchases);
      const invVal = calculateInventoryValuation(
        db.products,
        db.stockMovements,
        db.settings.lowStockThreshold,
      );
      const capSummary = calculateCapitalSummary(db.capitalTransactions, allTimeFin.netProfit);
      const wcMetrics = calculateWorkingCapital(db.workingCapital, invVal.totalPurchaseValue);

      return json({
        settings: db.settings,
        categories: [...db.categories].sort((a, b) => a.sortOrder - b.sortOrder),
        products: safeProducts,
        stockMovements:
          hasPermission(authUser, 'inventory.manage') || hasPermission(authUser, 'reports.inventory')
            ? db.stockMovements
            : [],
        suppliers: canPurchases ? db.suppliers : [],
        purchases: canPurchases ? db.purchases : [],
        orders: db.orders.map((o) =>
          canFinancial
            ? o
            : { ...o, totalCogs: 0, items: o.items.map((i) => ({ ...i, unitCost: 0, lineCogs: 0 })) },
        ),
        customers:
          hasPermission(authUser, 'customers.view') || hasPermission(authUser, 'orders.manage')
            ? Array.from(customersMap.values())
            : [],
        capitalTransactions: canCapital ? db.capitalTransactions : [],
        expenses: canExpenses ? db.expenses : [],
        workingCapital: canWorkingCap ? db.workingCapital : null,
        financialTransactions: canFinancial ? db.financialTransactions : [],
        users: canUsers ? db.users.map(toPublicUser) : [],
        activityLogs: canLogs ? db.activityLogs : [],
        summary: {
          financial: canFinancial
            ? allTimeFin
            : {
                ...allTimeFin,
                totalCogs: 0,
                grossProfit: 0,
                grossMarginPercent: 0,
                totalExpenses: 0,
                netProfit: 0,
                netMarginPercent: 0,
              },
          inventory: invVal,
          capital: canCapital ? capSummary : null,
          workingCapital: canWorkingCap ? wcMetrics : null,
          totalCustomers: customersMap.size,
        },
        storageStatus: isStorageReady(env),
      });
    }

    // Categories CRUD
    const categorySchema = z.object({
      nameEn: z.string().trim().min(1).max(80),
      nameKm: z.string().trim().max(80).default(''),
      slug: z.string().trim().min(1).max(80).optional(),
      description: z.string().trim().max(240).default(''),
      sortOrder: z.number().int().min(0).max(999).optional(),
    });

    if (method === 'POST' && pathname === '/api/admin/categories') {
      const denied = requirePermissionCheck(authUser, 'categories.manage');
      if (denied) return denied;
      const body = await readJsonBody(request);
      if (!body.ok) return json({ error: 'Invalid JSON request body.' }, 400);
      const parsed = categorySchema.safeParse(body.data);
      if (!parsed.success) return json({ error: 'Invalid category data.' }, 400);

      const slug =
        (parsed.data.slug || parsed.data.nameEn)
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || `cat-${Date.now()}`;
      const next = {
        id: crypto.randomUUID(),
        nameEn: parsed.data.nameEn,
        nameKm: parsed.data.nameKm || parsed.data.nameEn,
        slug,
        description: parsed.data.description,
        sortOrder: parsed.data.sortOrder ?? db.categories.length + 1,
        createdAt: new Date().toISOString(),
      };
      db.categories.push(next);
      appendWorkerActivityLog(db, {
        actorId: authUser.id,
        actorName: authUser.name,
        actorRole: authUser.role,
        action: 'category.created',
        entityType: 'category',
        entityId: next.id,
        newValue: next.nameEn,
        ipAddress: getClientIp(request),
      });
      await saveWorkerState(env, db);
      return json({ category: next }, 201);
    }

    const catMatch = /^\/api\/admin\/categories\/([^/]+)$/.exec(pathname);
    if (catMatch && method === 'PUT') {
      const denied = requirePermissionCheck(authUser, 'categories.manage');
      if (denied) return denied;
      const id = decodeURIComponent(catMatch[1]);
      const body = await readJsonBody(request);
      if (!body.ok) return json({ error: 'Invalid JSON request body.' }, 400);
      const parsed = categorySchema.partial().safeParse(body.data);
      if (!parsed.success) return json({ error: 'Invalid category update.' }, 400);

      const cat = db.categories.find((c) => c.id === id);
      if (!cat) return json({ error: 'Category not found.' }, 404);
      const prev = { ...cat };
      if (parsed.data.nameEn !== undefined) cat.nameEn = parsed.data.nameEn;
      if (parsed.data.nameKm !== undefined) cat.nameKm = parsed.data.nameKm;
      if (parsed.data.slug !== undefined) cat.slug = parsed.data.slug;
      if (parsed.data.description !== undefined) cat.description = parsed.data.description;
      if (parsed.data.sortOrder !== undefined) cat.sortOrder = parsed.data.sortOrder;
      appendWorkerActivityLog(db, {
        actorId: authUser.id,
        actorName: authUser.name,
        actorRole: authUser.role,
        action: 'category.updated',
        entityType: 'category',
        entityId: cat.id,
        previousValue: prev.nameEn,
        newValue: cat.nameEn,
        ipAddress: getClientIp(request),
      });
      await saveWorkerState(env, db);
      return json({ category: cat });
    }

    if (catMatch && method === 'DELETE') {
      const denied = requirePermissionCheck(authUser, 'categories.manage');
      if (denied) return denied;
      const id = decodeURIComponent(catMatch[1]);
      if (db.products.some((p) => p.categoryId === id)) {
        return json({ error: 'Cannot delete a category that still contains products.' }, 400);
      }
      const idx = db.categories.findIndex((c) => c.id === id);
      if (idx === -1) return json({ error: 'Category not found.' }, 404);
      const [removed] = db.categories.splice(idx, 1);
      appendWorkerActivityLog(db, {
        actorId: authUser.id,
        actorName: authUser.name,
        actorRole: authUser.role,
        action: 'category.deleted',
        entityType: 'category',
        entityId: removed.id,
        previousValue: removed.nameEn,
        ipAddress: getClientIp(request),
      });
      await env.DB.prepare('DELETE FROM categories WHERE id = ?').bind(removed.id).run();
      await saveWorkerState(env, db);
      return json({ ok: true });
    }

    // Products CRUD
    const productSchema = z.object({
      name: z.string().trim().min(1).max(140),
      nameKm: z.string().trim().max(140).optional(),
      sku: z.string().trim().min(1).max(60),
      brand: z.string().trim().max(80).default('Unbranded'),
      categoryId: z.string().min(1),
      condition: z.enum(['new', 'used', 'refurbished']),
      status: z.enum(['available', 'out_of_stock', 'hidden']).default('available'),
      purchasePrice: z.number().min(0).max(1_000_000),
      sellingPrice: z.number().min(0).max(1_000_000),
      discountPrice: z.number().min(0).max(1_000_000).nullable().optional(),
      stockQty: z.number().int().min(0).max(1_000_000).default(0),
      lowStockAlert: z.number().int().min(0).max(10_000).default(2),
      description: z.string().trim().max(2000).default(''),
      descriptionKm: z.string().trim().max(2000).optional(),
      images: z.array(safeUrlSchema).max(10).default([]),
      specifications: z
        .array(
          z.object({ key: z.string().trim().min(1).max(80), value: z.string().trim().min(1).max(200) }),
        )
        .max(30)
        .default([]),
      variations: z
        .array(
          z.object({
            id: z.string().min(1),
            label: z.string().trim().min(1).max(80),
            skuSuffix: z.string().trim().max(20).optional(),
            priceDelta: z.number().min(-10000).max(100000).optional(),
            stockQty: z.number().int().min(0).max(100000).optional(),
          }),
        )
        .max(20)
        .default([]),
      collections: z
        .array(z.enum(['featured', 'new_arrival', 'best_seller', 'special_offer']))
        .default([]),
    });

    if (method === 'POST' && pathname === '/api/admin/products') {
      const denied = requirePermissionCheck(authUser, 'products.manage');
      if (denied) return denied;
      const body = await readJsonBody(request);
      if (!body.ok) return json({ error: 'Invalid JSON request body.' }, 400);
      const parsed = productSchema.safeParse(body.data);
      if (!parsed.success) {
        return json({ error: 'Please verify all product fields and prices.' }, 400);
      }

      const now = new Date().toISOString();
      const status: ProductStatus =
        parsed.data.status === 'hidden'
          ? 'hidden'
          : parsed.data.stockQty === 0
            ? 'out_of_stock'
            : parsed.data.status;
      const next = {
        id: crypto.randomUUID(),
        ...parsed.data,
        status,
        purchasePrice: roundMoney(parsed.data.purchasePrice),
        sellingPrice: roundMoney(parsed.data.sellingPrice),
        discountPrice: parsed.data.discountPrice ? roundMoney(parsed.data.discountPrice) : null,
        createdAt: now,
        updatedAt: now,
      };
      db.products.unshift(next);
      if (next.stockQty > 0) {
        db.stockMovements.unshift({
          id: crypto.randomUUID(),
          productId: next.id,
          productName: next.name,
          sku: next.sku,
          type: 'initial',
          previousQty: 0,
          newQty: next.stockQty,
          quantityDelta: next.stockQty,
          unitCost: next.purchasePrice,
          totalValue: roundMoney(next.stockQty * next.purchasePrice),
          reason: 'Initial stock on product creation',
          actorId: authUser.id,
          actorName: authUser.name,
          createdAt: now,
        });
      }
      appendWorkerActivityLog(db, {
        actorId: authUser.id,
        actorName: authUser.name,
        actorRole: authUser.role,
        action: 'product.created',
        entityType: 'product',
        entityId: next.id,
        newValue: {
          name: next.name,
          sku: next.sku,
          stockQty: next.stockQty,
          sellingPrice: next.sellingPrice,
        },
        ipAddress: getClientIp(request),
      });
      await saveWorkerState(env, db);
      return json({ product: next }, 201);
    }

    const prodMatch = /^\/api\/admin\/products\/([^/]+)$/.exec(pathname);
    if (prodMatch && method === 'PUT') {
      const denied = requirePermissionCheck(authUser, 'products.manage');
      if (denied) return denied;
      const id = decodeURIComponent(prodMatch[1]);
      const body = await readJsonBody(request);
      if (!body.ok) return json({ error: 'Invalid JSON request body.' }, 400);
      const parsed = productSchema.partial().safeParse(body.data);
      if (!parsed.success) return json({ error: 'Invalid product update payload.' }, 400);

      const prod = db.products.find((p) => p.id === id);
      if (!prod) return json({ error: 'Product not found.' }, 404);
      const prev = {
        name: prod.name,
        sellingPrice: prod.sellingPrice,
        purchasePrice: prod.purchasePrice,
        status: prod.status,
      };
      const { stockQty: _ignoredStockOverwrite, ...rest } = parsed.data;
      Object.assign(prod, rest);
      if (rest.purchasePrice !== undefined) prod.purchasePrice = roundMoney(rest.purchasePrice);
      if (rest.sellingPrice !== undefined) prod.sellingPrice = roundMoney(rest.sellingPrice);
      if (rest.discountPrice !== undefined) {
        prod.discountPrice = rest.discountPrice ? roundMoney(rest.discountPrice) : null;
      }
      if (prod.status !== 'hidden' && prod.stockQty === 0) {
        prod.status = 'out_of_stock';
      }
      prod.updatedAt = new Date().toISOString();
      appendWorkerActivityLog(db, {
        actorId: authUser.id,
        actorName: authUser.name,
        actorRole: authUser.role,
        action: 'product.updated',
        entityType: 'product',
        entityId: prod.id,
        previousValue: prev,
        newValue: {
          name: prod.name,
          sellingPrice: prod.sellingPrice,
          purchasePrice: prod.purchasePrice,
          status: prod.status,
        },
        ipAddress: getClientIp(request),
      });
      await saveWorkerState(env, db);
      return json({ product: prod });
    }

    // Stock Adjustment
    if (method === 'POST' && pathname === '/api/admin/stock-adjust') {
      const denied = requirePermissionCheck(authUser, 'inventory.manage');
      if (denied) return denied;
      const body = await readJsonBody(request);
      if (!body.ok) return json({ error: 'Invalid JSON request body.' }, 400);
      const parsed = z
        .object({
          productId: z.string().min(1),
          type: z.enum([
            'manual_add',
            'manual_remove',
            'manual_set',
            'damaged',
            'lost',
            'return_in',
            'transfer',
          ]),
          quantity: z.number().int().min(0).max(100_000),
          reason: z.string().trim().min(2).max(240),
          location: z.string().trim().max(100).optional(),
        })
        .safeParse(body.data);
      if (!parsed.success) {
        return json(
          { error: 'Valid product, adjustment type, quantity, and reason are required.' },
          400,
        );
      }

      const product = db.products.find((p) => p.id === parsed.data.productId);
      if (!product) return json({ error: 'Product not found.' }, 400);
      const previousQty = product.stockQty;
      let newQty = previousQty;
      switch (parsed.data.type) {
        case 'manual_add':
        case 'return_in':
          newQty = previousQty + parsed.data.quantity;
          break;
        case 'manual_remove':
        case 'damaged':
        case 'lost':
        case 'transfer':
          newQty = previousQty - parsed.data.quantity;
          if (newQty < 0) {
            return json({ error: `Cannot reduce below 0 (current stock: ${previousQty}).` }, 400);
          }
          break;
        case 'manual_set':
          newQty = parsed.data.quantity;
          break;
      }

      const delta = newQty - previousQty;
      product.stockQty = newQty;
      if (product.status !== 'hidden') {
        product.status = newQty === 0 ? 'out_of_stock' : 'available';
      }
      product.updatedAt = new Date().toISOString();

      const movement = {
        id: crypto.randomUUID(),
        productId: product.id,
        productName: product.name,
        sku: product.sku,
        type: parsed.data.type,
        previousQty,
        newQty,
        quantityDelta: delta,
        unitCost: product.purchasePrice,
        totalValue: roundMoney(delta * product.purchasePrice),
        location: parsed.data.location || undefined,
        reason: parsed.data.reason,
        actorId: authUser.id,
        actorName: authUser.name,
        createdAt: new Date().toISOString(),
      };
      db.stockMovements.unshift(movement);
      appendWorkerActivityLog(db, {
        actorId: authUser.id,
        actorName: authUser.name,
        actorRole: authUser.role,
        action: `stock.${parsed.data.type}`,
        entityType: 'product',
        entityId: product.id,
        previousValue: { stockQty: previousQty },
        newValue: { stockQty: newQty, reason: parsed.data.reason },
        ipAddress: getClientIp(request),
      });
      await saveWorkerState(env, db);
      return json({ product, movement });
    }

    // Suppliers & Purchases
    if (method === 'POST' && pathname === '/api/admin/suppliers') {
      const denied = requirePermissionCheck(authUser, 'purchases.manage');
      if (denied) return denied;
      const body = await readJsonBody(request);
      if (!body.ok) return json({ error: 'Invalid JSON request body.' }, 400);
      const parsed = z
        .object({
          name: z.string().trim().min(1).max(120),
          contactName: z.string().trim().max(100).default(''),
          phone: z.string().trim().max(40).default(''),
          email: z.string().trim().max(120).default(''),
          address: z.string().trim().max(240).default(''),
        })
        .safeParse(body.data);
      if (!parsed.success) return json({ error: 'Invalid supplier details.' }, 400);

      const next = { id: crypto.randomUUID(), ...parsed.data, createdAt: new Date().toISOString() };
      db.suppliers.unshift(next);
      await saveWorkerState(env, db);
      return json({ supplier: next }, 201);
    }

    if (method === 'POST' && pathname === '/api/admin/purchases') {
      const denied = requirePermissionCheck(authUser, 'purchases.manage');
      if (denied) return denied;
      const body = await readJsonBody(request);
      if (!body.ok) return json({ error: 'Invalid JSON request body.' }, 400);
      const parsed = z
        .object({
          supplierId: z.string().min(1),
          items: z
            .array(
              z.object({
                productId: z.string().min(1),
                quantity: z.number().int().min(1).max(100_000),
                unitPurchaseCost: z.number().min(0).max(1_000_000),
              }),
            )
            .min(1),
          shippingCost: z.number().min(0).max(100_000).default(0),
          otherCost: z.number().min(0).max(100_000).default(0),
          currency: z.enum(['USD', 'KHR']).default('USD'),
          paymentStatus: z.enum(['paid', 'unpaid', 'partial']).default('paid'),
          purchaseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          invoiceAttachment: safeUrlSchema.optional(),
          notes: z.string().trim().max(400).optional(),
          confirmImmediately: z.boolean().default(true),
        })
        .safeParse(body.data);
      if (!parsed.success) return json({ error: 'Please verify purchase items and costs.' }, 400);

      const supplier = db.suppliers.find((s) => s.id === parsed.data.supplierId);
      if (!supplier) return json({ error: 'Supplier not found.' }, 400);

      const rate = db.settings.exchangeRateKhr;
      const baseItems = [];
      for (const item of parsed.data.items) {
        const product = db.products.find((p) => p.id === item.productId);
        if (!product) return json({ error: 'Referenced product not found.' }, 400);
        baseItems.push({
          product,
          quantity: item.quantity,
          unitPurchaseCost: convertToUsd(item.unitPurchaseCost, parsed.data.currency, rate),
        });
      }

      const shippingUsd = convertToUsd(parsed.data.shippingCost, parsed.data.currency, rate);
      const otherUsd = convertToUsd(parsed.data.otherCost, parsed.data.currency, rate);
      const allocated = allocatePurchaseLandedCosts(
        baseItems.map((i) => ({ quantity: i.quantity, unitPurchaseCost: i.unitPurchaseCost })),
        shippingUsd,
        otherUsd,
      );

      const subtotalCost = roundMoney(
        baseItems.reduce((s, i) => s + i.quantity * i.unitPurchaseCost, 0),
      );
      const totalCost = roundMoney(subtotalCost + shippingUsd + otherUsd);
      db.counters.purchaseSeq += 1;
      const purchaseNumber = `PO-${db.counters.purchaseSeq}`;
      const now = new Date().toISOString();

      const purchaseItems = baseItems.map((bi, idx) => ({
        productId: bi.product.id,
        productName: bi.product.name,
        sku: bi.product.sku,
        quantity: bi.quantity,
        unitPurchaseCost: bi.unitPurchaseCost,
        landedUnitCost: allocated[idx].landedUnitCost,
        lineTotal: allocated[idx].lineTotal,
      }));

      const next = {
        id: crypto.randomUUID(),
        purchaseNumber,
        supplierId: supplier.id,
        supplierName: supplier.name,
        items: purchaseItems,
        subtotalCost,
        shippingCost: shippingUsd,
        otherCost: otherUsd,
        totalCost,
        currency: parsed.data.currency,
        exchangeRate: rate,
        paymentStatus: parsed.data.paymentStatus,
        status: parsed.data.confirmImmediately ? ('confirmed' as const) : ('draft' as const),
        purchaseDate: parsed.data.purchaseDate,
        invoiceAttachment: parsed.data.invoiceAttachment || undefined,
        notes: parsed.data.notes || undefined,
        actorId: authUser.id,
        actorName: authUser.name,
        createdAt: now,
      };
      db.purchases.unshift(next);

      if (next.status === 'confirmed') {
        for (const item of purchaseItems) {
          const prod = db.products.find((p) => p.id === item.productId)!;
          const prevQty = prod.stockQty;
          const newWac = calculateWeightedAverageCost(
            prevQty,
            prod.purchasePrice,
            item.quantity,
            item.landedUnitCost,
          );
          prod.purchasePrice = newWac;
          prod.stockQty = prevQty + item.quantity;
          if (prod.status !== 'hidden') prod.status = 'available';
          prod.updatedAt = now;

          db.stockMovements.unshift({
            id: crypto.randomUUID(),
            productId: prod.id,
            productName: prod.name,
            sku: prod.sku,
            type: 'purchase_in',
            previousQty: prevQty,
            newQty: prod.stockQty,
            quantityDelta: item.quantity,
            unitCost: item.landedUnitCost,
            totalValue: item.lineTotal,
            reason: `Purchase ${purchaseNumber} confirmed (WAC updated to $${newWac.toFixed(2)})`,
            referenceId: next.id,
            actorId: authUser.id,
            actorName: authUser.name,
            createdAt: now,
          });
        }
        if (next.paymentStatus === 'paid') {
          db.workingCapital.bankBalance = roundMoney(
            Math.max(0, db.workingCapital.bankBalance - totalCost),
          );
        } else {
          db.workingCapital.accountsPayable = roundMoney(
            db.workingCapital.accountsPayable + totalCost,
          );
        }
        db.financialTransactions.unshift({
          id: crypto.randomUUID(),
          type: 'purchase',
          amount: totalCost,
          signedAmount: -totalCost,
          currency: next.currency,
          exchangeRate: rate,
          referenceType: 'purchase',
          referenceId: next.id,
          description: `Purchase ${purchaseNumber} (${supplier.name})`,
          date: next.purchaseDate,
          actorId: authUser.id,
          actorName: authUser.name,
          createdAt: now,
        });
      }

      appendWorkerActivityLog(db, {
        actorId: authUser.id,
        actorName: authUser.name,
        actorRole: authUser.role,
        action: 'purchase.created',
        entityType: 'purchase',
        entityId: purchaseNumber,
        newValue: { totalCost, status: next.status, supplier: supplier.name },
        ipAddress: getClientIp(request),
      });
      await saveWorkerState(env, db);
      return json({ purchase: next }, 201);
    }

    // Order Status Transitions
    const orderStatusMatch = /^\/api\/admin\/orders\/([^/]+)\/status$/.exec(pathname);
    if (orderStatusMatch && method === 'PATCH') {
      const denied = requirePermissionCheck(authUser, 'orders.manage');
      if (denied) return denied;
      const id = decodeURIComponent(orderStatusMatch[1]);
      const body = await readJsonBody(request);
      if (!body.ok) return json({ error: 'Invalid JSON request body.' }, 400);
      const parsed = z
        .object({
          status: z.enum(['pending', 'confirmed', 'shipped', 'completed', 'cancelled', 'returned']),
          paymentStatus: z.enum(['unpaid', 'partial', 'paid']).optional(),
          returnRestock: z.boolean().optional(),
          returnReason: z.string().trim().max(240).optional(),
        })
        .safeParse(body.data);
      if (!parsed.success) return json({ error: 'Invalid order status update.' }, 400);

      const target = db.orders.find((o) => o.id === id);
      if (!target) return json({ error: 'Order not found.' }, 400);
      const prevStatus: OrderStatus = target.status;
      const nextStatus: OrderStatus = parsed.data.status;
      const now = new Date().toISOString();

      if (parsed.data.paymentStatus) {
        target.paymentStatus = parsed.data.paymentStatus;
      }

      if (nextStatus === 'completed' && !target.stockDeducted) {
        let computedCogs = 0;
        for (const item of target.items) {
          const prod = db.products.find((p) => p.id === item.productId);
          if (!prod) continue;
          if (prod.stockQty < item.quantity) {
            return json(
              { error: `Not enough stock for ${prod.name} (${prod.stockQty} available).` },
              400,
            );
          }
          const prevQty = prod.stockQty;
          prod.stockQty = prevQty - item.quantity;
          if (prod.status !== 'hidden' && prod.stockQty === 0) {
            prod.status = 'out_of_stock';
          }
          prod.updatedAt = now;

          item.unitCost = prod.purchasePrice;
          item.lineCogs = roundMoney(prod.purchasePrice * item.quantity);
          computedCogs += item.lineCogs;

          db.stockMovements.unshift({
            id: crypto.randomUUID(),
            productId: prod.id,
            productName: prod.name,
            sku: prod.sku,
            type: 'sale_out',
            previousQty: prevQty,
            newQty: prod.stockQty,
            quantityDelta: -item.quantity,
            unitCost: item.unitCost,
            totalValue: -item.lineCogs,
            reason: `Order ${target.orderNumber} completed`,
            referenceId: target.id,
            actorId: authUser.id,
            actorName: authUser.name,
            createdAt: now,
          });
        }
        target.totalCogs = roundMoney(computedCogs);
        target.stockDeducted = true;
        target.completedAt = now;
        target.paymentStatus = 'paid';

        const revAmount = roundMoney(Math.max(0, target.subtotal - target.discountAmount));
        db.financialTransactions.unshift({
          id: crypto.randomUUID(),
          type: 'sale_revenue',
          amount: revAmount,
          signedAmount: revAmount,
          currency: target.currency,
          exchangeRate: target.exchangeRate,
          referenceType: 'order',
          referenceId: target.id,
          description: `Order ${target.orderNumber} completed`,
          date: now.slice(0, 10),
          actorId: authUser.id,
          actorName: authUser.name,
          createdAt: now,
        });
        db.financialTransactions.unshift({
          id: crypto.randomUUID(),
          type: 'sale_cogs',
          amount: target.totalCogs,
          signedAmount: -target.totalCogs,
          currency: target.currency,
          exchangeRate: target.exchangeRate,
          referenceType: 'order',
          referenceId: target.id,
          description: `COGS for ${target.orderNumber}`,
          date: now.slice(0, 10),
          actorId: authUser.id,
          actorName: authUser.name,
          createdAt: now,
        });
        if (target.paymentMethod === 'cash_on_delivery') {
          db.workingCapital.cashOnHand = roundMoney(db.workingCapital.cashOnHand + target.totalAmount);
        } else {
          db.workingCapital.bankBalance = roundMoney(
            db.workingCapital.bankBalance + target.totalAmount,
          );
        }
      }

      if (nextStatus === 'returned' && prevStatus === 'completed') {
        const restock = parsed.data.returnRestock ?? true;
        target.returnRestock = restock;
        target.returnReason = parsed.data.returnReason || 'Customer return';

        if (target.stockDeducted) {
          for (const item of target.items) {
            const prod = db.products.find((p) => p.id === item.productId);
            if (!prod) continue;
            const prevQty = prod.stockQty;
            if (restock) {
              prod.stockQty = prevQty + item.quantity;
              if (prod.status !== 'hidden') prod.status = 'available';
              prod.updatedAt = now;
            }
            db.stockMovements.unshift({
              id: crypto.randomUUID(),
              productId: prod.id,
              productName: prod.name,
              sku: prod.sku,
              type: restock ? 'return_in' : 'damaged',
              previousQty: prevQty,
              newQty: restock ? prod.stockQty : prevQty,
              quantityDelta: restock ? item.quantity : 0,
              unitCost: item.unitCost,
              totalValue: restock ? item.lineCogs : -item.lineCogs,
              reason: `Return ${target.orderNumber}: ${target.returnReason}`,
              referenceId: target.id,
              actorId: authUser.id,
              actorName: authUser.name,
              createdAt: now,
            });
          }
        }
        const revAmount = roundMoney(Math.max(0, target.subtotal - target.discountAmount));
        db.financialTransactions.unshift({
          id: crypto.randomUUID(),
          type: 'sale_return_revenue',
          amount: revAmount,
          signedAmount: -revAmount,
          currency: target.currency,
          exchangeRate: target.exchangeRate,
          referenceType: 'order',
          referenceId: target.id,
          description: `Return reversal ${target.orderNumber}`,
          date: now.slice(0, 10),
          actorId: authUser.id,
          actorName: authUser.name,
          createdAt: now,
        });
      }

      target.status = nextStatus;
      target.updatedAt = now;
      appendWorkerActivityLog(db, {
        actorId: authUser.id,
        actorName: authUser.name,
        actorRole: authUser.role,
        action: 'order.status_changed',
        entityType: 'order',
        entityId: target.orderNumber,
        previousValue: prevStatus,
        newValue: nextStatus,
        ipAddress: getClientIp(request),
      });
      await saveWorkerState(env, db);
      return json({ order: target });
    }

    // Capital Management (Reversal-only)
    if (method === 'POST' && pathname === '/api/admin/capital') {
      const denied = requirePermissionCheck(authUser, 'capital.manage');
      if (denied) return denied;
      const body = await readJsonBody(request);
      if (!body.ok) return json({ error: 'Invalid JSON request body.' }, 400);
      const parsed = z
        .object({
          type: z.enum([
            'initial_capital',
            'owner_investment',
            'additional_capital',
            'partner_investment',
            'capital_withdrawal',
          ]),
          amount: z.number().positive().max(100_000_000),
          currency: z.enum(['USD', 'KHR']).default('USD'),
          date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          description: z.string().trim().min(2).max(280),
          investorName: z.string().trim().max(100).optional(),
          reference: z.string().trim().max(80).optional(),
        })
        .safeParse(body.data);
      if (!parsed.success) {
        return json(
          { error: 'Valid capital type, amount, date, and description are required.' },
          400,
        );
      }

      const rate = db.settings.exchangeRateKhr;
      const amountUsd = convertToUsd(parsed.data.amount, parsed.data.currency, rate);
      db.counters.capitalSeq += 1;
      const reference = parsed.data.reference || `CAP-${db.counters.capitalSeq}`;
      const now = new Date().toISOString();

      const next = {
        id: crypto.randomUUID(),
        type: parsed.data.type,
        amount: amountUsd,
        originalAmount: parsed.data.amount,
        currency: parsed.data.currency,
        exchangeRate: rate,
        date: parsed.data.date,
        description: parsed.data.description,
        reference,
        investorName: parsed.data.investorName || undefined,
        status: 'active' as const,
        actorId: authUser.id,
        actorName: authUser.name,
        createdAt: now,
      };
      db.capitalTransactions.unshift(next);

      const isOut = next.type === 'capital_withdrawal';
      db.workingCapital.bankBalance = roundMoney(
        Math.max(0, db.workingCapital.bankBalance + (isOut ? -amountUsd : amountUsd)),
      );
      db.financialTransactions.unshift({
        id: crypto.randomUUID(),
        type: isOut ? 'capital_out' : 'capital_in',
        amount: amountUsd,
        signedAmount: isOut ? -amountUsd : amountUsd,
        currency: next.currency,
        exchangeRate: rate,
        referenceType: 'capital',
        referenceId: next.id,
        description: `${next.reference}: ${next.description}`,
        date: next.date,
        actorId: authUser.id,
        actorName: authUser.name,
        createdAt: now,
      });
      appendWorkerActivityLog(db, {
        actorId: authUser.id,
        actorName: authUser.name,
        actorRole: authUser.role,
        action: 'capital.recorded',
        entityType: 'capital',
        entityId: reference,
        newValue: { type: next.type, amountUsd },
        ipAddress: getClientIp(request),
      });
      await saveWorkerState(env, db);
      return json({ transaction: next }, 201);
    }

    const capRevMatch = /^\/api\/admin\/capital\/([^/]+)\/reverse$/.exec(pathname);
    if (capRevMatch && method === 'POST') {
      const denied = requirePermissionCheck(authUser, 'capital.manage');
      if (denied) return denied;
      const id = decodeURIComponent(capRevMatch[1]);
      const body = await readJsonBody(request);
      if (!body.ok) return json({ error: 'Invalid JSON request body.' }, 400);
      const parsed = z.object({ reason: z.string().trim().min(2).max(240) }).safeParse(body.data);
      if (!parsed.success) return json({ error: 'A reversal reason is required.' }, 400);

      const tx = db.capitalTransactions.find((c) => c.id === id);
      if (!tx || tx.status === 'reversed') {
        return json({ error: 'Capital record not found or already reversed.' }, 404);
      }
      const now = new Date().toISOString();
      tx.status = 'reversed';
      tx.reversedAt = now;
      tx.reversalReason = parsed.data.reason;
      const wasOut = tx.type === 'capital_withdrawal';
      db.workingCapital.bankBalance = roundMoney(
        Math.max(0, db.workingCapital.bankBalance + (wasOut ? tx.amount : -tx.amount)),
      );
      db.financialTransactions.unshift({
        id: crypto.randomUUID(),
        type: 'capital_reversal',
        amount: tx.amount,
        signedAmount: wasOut ? tx.amount : -tx.amount,
        currency: tx.currency,
        exchangeRate: tx.exchangeRate,
        referenceType: 'capital',
        referenceId: tx.id,
        description: `Reversal of ${tx.reference}: ${parsed.data.reason}`,
        date: now.slice(0, 10),
        actorId: authUser.id,
        actorName: authUser.name,
        createdAt: now,
      });
      appendWorkerActivityLog(db, {
        actorId: authUser.id,
        actorName: authUser.name,
        actorRole: authUser.role,
        action: 'capital.reversed',
        entityType: 'capital',
        entityId: tx.reference,
        previousValue: { status: 'active', amount: tx.amount },
        newValue: { status: 'reversed', reason: parsed.data.reason },
        ipAddress: getClientIp(request),
      });
      await saveWorkerState(env, db);
      return json({ transaction: tx });
    }

    // Working Capital
    if (method === 'PUT' && pathname === '/api/admin/working-capital') {
      const denied = requirePermissionCheck(authUser, 'working_capital.manage');
      if (denied) return denied;
      const body = await readJsonBody(request);
      if (!body.ok) return json({ error: 'Invalid JSON request body.' }, 400);
      const parsed = z
        .object({
          cashOnHand: z.number().min(0).max(100_000_000),
          bankBalance: z.number().min(0).max(100_000_000),
          accountsReceivable: z.number().min(0).max(100_000_000),
          accountsPayable: z.number().min(0).max(100_000_000),
          shortTermLiabilities: z.number().min(0).max(100_000_000),
          reservedForExpenses: z.number().min(0).max(100_000_000),
        })
        .safeParse(body.data);
      if (!parsed.success) {
        return json({ error: 'All balance amounts must be non-negative numbers.' }, 400);
      }
      const prev = { ...db.workingCapital };
      db.workingCapital = {
        cashOnHand: roundMoney(parsed.data.cashOnHand),
        bankBalance: roundMoney(parsed.data.bankBalance),
        accountsReceivable: roundMoney(parsed.data.accountsReceivable),
        accountsPayable: roundMoney(parsed.data.accountsPayable),
        shortTermLiabilities: roundMoney(parsed.data.shortTermLiabilities),
        reservedForExpenses: roundMoney(parsed.data.reservedForExpenses),
        updatedAt: new Date().toISOString(),
        updatedBy: authUser.name,
      };
      appendWorkerActivityLog(db, {
        actorId: authUser.id,
        actorName: authUser.name,
        actorRole: authUser.role,
        action: 'working_capital.updated',
        entityType: 'working_capital',
        entityId: 'snapshot',
        previousValue: { cash: prev.cashOnHand, bank: prev.bankBalance },
        newValue: { cash: db.workingCapital.cashOnHand, bank: db.workingCapital.bankBalance },
        ipAddress: getClientIp(request),
      });
      await saveWorkerState(env, db);
      return json({ workingCapital: db.workingCapital });
    }

    // Expenses (Reversal-only)
    if (method === 'POST' && pathname === '/api/admin/expenses') {
      const denied = requirePermissionCheck(authUser, 'expenses.manage');
      if (denied) return denied;
      const body = await readJsonBody(request);
      if (!body.ok) return json({ error: 'Invalid JSON request body.' }, 400);
      const parsed = z
        .object({
          name: z.string().trim().min(1).max(140),
          amount: z.number().positive().max(100_000_000),
          currency: z.enum(['USD', 'KHR']).default('USD'),
          category: z.enum([
            'product_purchasing',
            'shipping',
            'delivery',
            'packaging',
            'advertising',
            'marketing',
            'employee_salaries',
            'rent',
            'electricity',
            'internet',
            'equipment',
            'maintenance',
            'other',
          ]),
          paymentMethod: z.enum(['cash', 'bank_transfer', 'card', 'mobile_pay']).default('cash'),
          date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          description: z.string().trim().max(400).default(''),
          receiptUrl: safeUrlSchema.optional(),
        })
        .safeParse(body.data);
      if (!parsed.success) {
        return json({ error: 'Please complete expense name, amount, category, and date.' }, 400);
      }

      const rate = db.settings.exchangeRateKhr;
      const amountUsd = convertToUsd(parsed.data.amount, parsed.data.currency, rate);
      const now = new Date().toISOString();
      const next = {
        id: crypto.randomUUID(),
        name: parsed.data.name,
        amount: amountUsd,
        originalAmount: parsed.data.amount,
        currency: parsed.data.currency,
        exchangeRate: rate,
        category: parsed.data.category,
        paymentMethod: parsed.data.paymentMethod,
        date: parsed.data.date,
        description: parsed.data.description,
        receiptUrl: parsed.data.receiptUrl || undefined,
        status: 'active' as const,
        actorId: authUser.id,
        actorName: authUser.name,
        createdAt: now,
      };
      db.expenses.unshift(next);

      if (next.paymentMethod === 'cash') {
        db.workingCapital.cashOnHand = roundMoney(Math.max(0, db.workingCapital.cashOnHand - amountUsd));
      } else {
        db.workingCapital.bankBalance = roundMoney(Math.max(0, db.workingCapital.bankBalance - amountUsd));
      }
      db.financialTransactions.unshift({
        id: crypto.randomUUID(),
        type: 'expense',
        amount: amountUsd,
        signedAmount: -amountUsd,
        currency: next.currency,
        exchangeRate: rate,
        referenceType: 'expense',
        referenceId: next.id,
        description: `${next.name} (${next.category})`,
        date: next.date,
        actorId: authUser.id,
        actorName: authUser.name,
        createdAt: now,
      });
      appendWorkerActivityLog(db, {
        actorId: authUser.id,
        actorName: authUser.name,
        actorRole: authUser.role,
        action: 'expense.recorded',
        entityType: 'expense',
        entityId: next.id,
        newValue: { name: next.name, amountUsd, category: next.category },
        ipAddress: getClientIp(request),
      });
      await saveWorkerState(env, db);
      return json({ expense: next }, 201);
    }

    const expRevMatch = /^\/api\/admin\/expenses\/([^/]+)\/reverse$/.exec(pathname);
    if (expRevMatch && method === 'POST') {
      const denied = requirePermissionCheck(authUser, 'expenses.manage');
      if (denied) return denied;
      const id = decodeURIComponent(expRevMatch[1]);
      const body = await readJsonBody(request);
      if (!body.ok) return json({ error: 'Invalid JSON request body.' }, 400);
      const parsed = z.object({ reason: z.string().trim().min(2).max(240) }).safeParse(body.data);
      if (!parsed.success) return json({ error: 'A reversal reason is required.' }, 400);

      const exp = db.expenses.find((e) => e.id === id);
      if (!exp || exp.status === 'reversed') {
        return json({ error: 'Expense not found or already reversed.' }, 404);
      }
      const now = new Date().toISOString();
      exp.status = 'reversed';
      exp.reversedAt = now;
      exp.reversalReason = parsed.data.reason;
      if (exp.paymentMethod === 'cash') {
        db.workingCapital.cashOnHand = roundMoney(db.workingCapital.cashOnHand + exp.amount);
      } else {
        db.workingCapital.bankBalance = roundMoney(db.workingCapital.bankBalance + exp.amount);
      }
      db.financialTransactions.unshift({
        id: crypto.randomUUID(),
        type: 'expense_reversal',
        amount: exp.amount,
        signedAmount: exp.amount,
        currency: exp.currency,
        exchangeRate: exp.exchangeRate,
        referenceType: 'expense',
        referenceId: exp.id,
        description: `Reversal of ${exp.name}: ${parsed.data.reason}`,
        date: now.slice(0, 10),
        actorId: authUser.id,
        actorName: authUser.name,
        createdAt: now,
      });
      appendWorkerActivityLog(db, {
        actorId: authUser.id,
        actorName: authUser.name,
        actorRole: authUser.role,
        action: 'expense.reversed',
        entityType: 'expense',
        entityId: exp.id,
        previousValue: { status: 'active', amount: exp.amount },
        newValue: { status: 'reversed', reason: parsed.data.reason },
        ipAddress: getClientIp(request),
      });
      await saveWorkerState(env, db);
      return json({ expense: exp });
    }

    // Users & RBAC Management
    if (method === 'POST' && pathname === '/api/admin/users') {
      const denied = requirePermissionCheck(authUser, 'users.manage');
      if (denied) return denied;
      const body = await readJsonBody(request);
      if (!body.ok) return json({ error: 'Invalid JSON request body.' }, 400);
      const parsed = z
        .object({
          name: z.string().trim().min(2).max(80),
          email: z.string().trim().email().max(120),
          password: z.string().min(6).max(128),
          role: z.enum(['super_admin', 'admin', 'inventory_manager', 'sales_staff', 'accountant']),
          permissions: z.array(z.string()).optional(),
        })
        .safeParse(body.data);
      if (!parsed.success) {
        return json(
          { error: 'Valid name, email, password (min 6 chars), and role are required.' },
          400,
        );
      }

      const emailLower = parsed.data.email.toLowerCase();
      if (db.users.some((u) => u.email.toLowerCase() === emailLower)) {
        return json({ error: 'Email is already registered.' }, 409);
      }
      const allowedPerms = parsed.data.permissions
        ? parsed.data.permissions.filter((p): p is PermissionKey =>
            ALL_PERMISSIONS.includes(p as PermissionKey),
          )
        : [...ROLE_DEFAULT_PERMISSIONS[parsed.data.role as UserRole]];
      const next = {
        id: crypto.randomUUID(),
        name: parsed.data.name,
        email: emailLower,
        role: parsed.data.role as UserRole,
        permissions: parsed.data.role === 'super_admin' ? [...ALL_PERMISSIONS] : allowedPerms,
        preferredLanguage: db.settings.defaultLanguage,
        active: true,
        passwordHash: await hashPassword(parsed.data.password),
        createdAt: new Date().toISOString(),
      };
      db.users.push(next);
      appendWorkerActivityLog(db, {
        actorId: authUser.id,
        actorName: authUser.name,
        actorRole: authUser.role,
        action: 'user.created',
        entityType: 'user',
        entityId: next.id,
        newValue: { email: next.email, role: next.role },
        ipAddress: getClientIp(request),
      });
      await saveWorkerState(env, db);
      return json({ user: toPublicUser(next) }, 201);
    }

    const userMatch = /^\/api\/admin\/users\/([^/]+)$/.exec(pathname);
    if (userMatch && method === 'PUT') {
      const denied = requirePermissionCheck(authUser, 'users.manage');
      if (denied) return denied;
      const id = decodeURIComponent(userMatch[1]);
      const body = await readJsonBody(request);
      if (!body.ok) return json({ error: 'Invalid JSON request body.' }, 400);
      const parsed = z
        .object({
          role: z
            .enum([
              'super_admin',
              'admin',
              'inventory_manager',
              'sales_staff',
              'accountant',
              'customer',
            ])
            .optional(),
          permissions: z.array(z.string()).optional(),
          active: z.boolean().optional(),
        })
        .safeParse(body.data);
      if (!parsed.success) return json({ error: 'Invalid user update.' }, 400);

      const target = db.users.find((u) => u.id === id);
      if (!target) return json({ error: 'User not found.' }, 404);
      const prev = { role: target.role, active: target.active, perms: target.permissions.length };
      if (parsed.data.role !== undefined) target.role = parsed.data.role;
      if (parsed.data.permissions !== undefined) {
        target.permissions = parsed.data.permissions.filter((p): p is PermissionKey =>
          ALL_PERMISSIONS.includes(p as PermissionKey),
        );
      }
      if (parsed.data.active !== undefined && target.id !== authUser.id) {
        target.active = parsed.data.active;
        if (!target.active) {
          db.sessions = db.sessions.filter((s) => s.userId !== target.id);
        }
      }
      appendWorkerActivityLog(db, {
        actorId: authUser.id,
        actorName: authUser.name,
        actorRole: authUser.role,
        action: 'user.updated',
        entityType: 'user',
        entityId: target.id,
        previousValue: prev,
        newValue: { role: target.role, active: target.active, perms: target.permissions.length },
        ipAddress: getClientIp(request),
      });
      await saveWorkerState(env, db);
      return json({ user: toPublicUser(target) });
    }

    // Business Settings
    if (method === 'PUT' && pathname === '/api/admin/settings') {
      const denied = requirePermissionCheck(authUser, 'settings.manage');
      if (denied) return denied;
      const body = await readJsonBody(request);
      if (!body.ok) return json({ error: 'Invalid JSON request body.' }, 400);
      const pmSchema = z.object({
        enabled: z.boolean(),
        labelEn: z.string().trim().min(1).max(80),
        labelKm: z.string().trim().max(80),
        instructionsEn: z.string().trim().max(240),
        instructionsKm: z.string().trim().max(240),
        accountInfo: z.string().trim().max(200).optional(),
      });
      const parsed = z
        .object({
          businessNameEn: z.string().trim().min(1).max(80).optional(),
          businessNameKm: z.string().trim().max(80).optional(),
          taglineEn: z.string().trim().max(120).optional(),
          taglineKm: z.string().trim().max(120).optional(),
          logoUrl: safeUrlSchema.optional(),
          faviconUrl: safeUrlSchema.optional(),
          descriptionEn: z.string().trim().max(500).optional(),
          descriptionKm: z.string().trim().max(500).optional(),
          phone: z.string().trim().max(60).optional(),
          email: z.string().trim().max(120).optional(),
          address: z.string().trim().max(240).optional(),
          socialLinks: z
            .object({
              facebook: z.string().trim().max(200),
              telegram: z.string().trim().max(200),
              instagram: z.string().trim().max(200),
              tiktok: z.string().trim().max(200),
            })
            .optional(),
          defaultCurrency: z.enum(['USD', 'KHR']).optional(),
          exchangeRateKhr: z.number().min(1000).max(20000).optional(),
          taxEnabled: z.boolean().optional(),
          taxRatePercent: z.number().min(0).max(50).optional(),
          deliveryFeeUsd: z.number().min(0).max(500).optional(),
          freeDeliveryThresholdUsd: z.number().min(0).max(100000).optional(),
          lowStockThreshold: z.number().int().min(0).max(500).optional(),
          invoicePrefix: z.string().trim().min(1).max(12).optional(),
          receiptFooterEn: z.string().trim().max(240).optional(),
          receiptFooterKm: z.string().trim().max(240).optional(),
          defaultLanguage: z.enum(['en', 'km']).optional(),
          defaultTheme: z.enum(['dark', 'light']).optional(),
          paymentMethods: z
            .object({
              cash_on_delivery: pmSchema,
              bank_transfer: pmSchema,
              manual_confirmation: pmSchema,
            })
            .optional(),
        })
        .safeParse(body.data);
      if (!parsed.success) return json({ error: 'Invalid settings fields.' }, 400);

      const prevName = db.settings.businessNameEn;
      Object.assign(db.settings, parsed.data);
      db.settings.updatedAt = new Date().toISOString();
      appendWorkerActivityLog(db, {
        actorId: authUser.id,
        actorName: authUser.name,
        actorRole: authUser.role,
        action: 'settings.updated',
        entityType: 'settings',
        entityId: 'business',
        previousValue: { businessNameEn: prevName },
        newValue: {
          businessNameEn: db.settings.businessNameEn,
          rate: db.settings.exchangeRateKhr,
        },
        ipAddress: getClientIp(request),
      });
      await saveWorkerState(env, db);
      return json({ settings: db.settings });
    }

    // Super Admin: Reset all business/accounting data to zero (preserves users & store settings)
    if (method === 'POST' && pathname === '/api/admin/reset-data') {
      if (authUser.role !== 'super_admin') {
        return json({ error: 'Only Super Admin can reset store data.' }, 403);
      }
      const body = await readJsonBody(request);
      if (!body.ok) return json({ error: 'Invalid JSON request body.' }, 400);
      const parsed = z.object({ confirm: z.literal('RESET') }).safeParse(body.data);
      if (!parsed.success) {
        return json({ error: 'Type RESET to confirm.' }, 400);
      }
      const resetState = resetBusinessDataToZero(db);
      await clearWorkerBusinessTables(env);
      await saveWorkerState(env, resetState);
      return json({ ok: true });
    }
  }

  return json({ error: 'API route not found.' }, 404);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      try {
        return await handleApi(request, env, url);
      } catch (err) {
        console.error('Worker API error:', err);
        return json({ error: 'Internal server error.' }, 500);
      }
    }

    const assetResponse = await env.ASSETS.fetch(request);
    const headers = new Headers(assetResponse.headers);
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
      if (!headers.has(k)) headers.set(k, v);
    }
    return new Response(assetResponse.body, {
      status: assetResponse.status,
      statusText: assetResponse.statusText,
      headers,
    });
  },
};
