import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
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
} from './src/shared/accounting.ts';
import {
  ALL_PERMISSIONS,
  ROLE_DEFAULT_PERMISSIONS,
  hasPermission,
} from './src/shared/permissions.ts';
import { resetBusinessDataToZero } from './src/shared/reset.ts';
import type {
  CurrencyCode,
  OrderStatus,
  PermissionKey,
  ProductStatus,
  UserRole,
} from './src/shared/types.ts';
import {
  attachOptionalAuth,
  createSession,
  extractBearerToken,
  getClientIp,
  hashPassword,
  requireAuth,
  requirePermission,
  requireStaff,
  revokeSession,
  toPublicUser,
  verifyPassword,
  type AuthedRequest,
} from './server/auth.ts';
import { appendActivityLog, HERO_BANNER_IMAGE, readDb, withDbLock } from './server/db.ts';
import { getCloudflareStatus } from './server/cloudflare.ts';
import {
  getMimeFromFilename,
  readUploadedImage,
  resolveSafeUploadPath,
  saveBase64Image,
} from './server/uploads.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '12mb' }));

// Security response headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

const safeUrlSchema = z
  .string()
  .max(500)
  .refine(
    (v) => v === '' || v.startsWith('/api/uploads/') || v.startsWith('/src/assets/') || /^https?:\/\//i.test(v),
    'Invalid URL',
  );

// ---------------------------------------------------------------------------
// Uploads (safe disk storage + magic-byte validation)
// ---------------------------------------------------------------------------
app.get('/api/uploads/:filename', async (req, res) => {
  const filePath = resolveSafeUploadPath(req.params.filename);
  if (!filePath) {
    res.status(400).json({ error: 'Invalid filename.' });
    return;
  }
  try {
    const asset = await readUploadedImage(req.params.filename);
    if (!asset) {
      res.status(404).json({ error: 'Image not found.' });
      return;
    }
    res.setHeader('Content-Type', asset.mime || getMimeFromFilename(req.params.filename));
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.send(asset.buffer);
  } catch {
    res.status(404).json({ error: 'Image not found.' });
  }
});

app.post('/api/uploads/image', requireAuth, async (req: AuthedRequest, res) => {
  const parsed = z.object({ dataUrl: z.string().min(20) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid image data is required.' });
    return;
  }
  try {
    const url = await saveBase64Image(parsed.data.dataUrl);
    res.status(201).json({ url });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Upload failed.' });
  }
});

// Public payment proof upload for checkout customers (validated strictly by magic bytes + 5MB limit)
app.post('/api/public/upload-proof', async (req, res) => {
  const parsed = z.object({ dataUrl: z.string().min(20) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid image data is required.' });
    return;
  }
  try {
    const url = await saveBase64Image(parsed.data.dataUrl);
    res.status(201).json({ url });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Upload failed.' });
  }
});

// ---------------------------------------------------------------------------
// Public Storefront Endpoints (NO purchasePrice / sensitive financial leaks!)
// ---------------------------------------------------------------------------
app.get('/api/public/catalog', async (_req, res) => {
  const db = await readDb();
  const visibleProducts = db.products
    .filter((p) => p.status !== 'hidden')
    .map((p) => ({
      id: p.id,
      name: p.name,
      nameKm: p.nameKm,
      sku: p.sku,
      brand: p.brand,
      categoryId: p.categoryId,
      condition: p.condition,
      status: p.stockQty > 0 ? p.status : 'out_of_stock',
      purchasePrice: 0, // Strip private unit cost from public storefront
      sellingPrice: p.sellingPrice,
      discountPrice: p.discountPrice,
      stockQty: p.stockQty,
      lowStockAlert: p.lowStockAlert,
      description: p.description,
      descriptionKm: p.descriptionKm,
      images: p.images,
      specifications: p.specifications,
      variations: p.variations,
      collections: p.collections,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
    }));

  res.json({
    heroImage: HERO_BANNER_IMAGE,
    settings: db.settings,
    categories: [...db.categories].sort((a, b) => a.sortOrder - b.sortOrder),
    products: visibleProducts,
    adminClaimed: db.adminClaimed,
  });
});

// ---------------------------------------------------------------------------
// Auth Endpoints (scrypt + server-verified Bearer token sessions)
// ---------------------------------------------------------------------------
app.get('/api/auth/status', attachOptionalAuth, async (req: AuthedRequest, res) => {
  const db = await readDb();
  const hasPasscodeEnv = Boolean((process.env.ADMIN_BOOTSTRAP_PASSCODE || '').trim());
  res.json({
    adminClaimed: db.adminClaimed,
    requiresSetupPasscode: !db.adminClaimed && hasPasscodeEnv,
    user: req.authUser || null,
  });
});

app.post('/api/auth/setup-admin', async (req, res) => {
  const schema = z.object({
    name: z.string().trim().min(2).max(80),
    email: z.string().trim().email().max(120),
    password: z.string().min(6).max(128),
    passcode: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a valid name, email, and password (min 6 characters).' });
    return;
  }

  const envPasscode = (process.env.ADMIN_BOOTSTRAP_PASSCODE || '').trim();
  if (envPasscode) {
    const provided = (parsed.data.passcode || '').trim();
    const bufA = Buffer.from(provided);
    const bufB = Buffer.from(envPasscode);
    if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
      res.status(403).json({ error: 'Invalid setup passcode.' });
      return;
    }
  }

  try {
    const created = await withDbLock((db) => {
      if (db.adminClaimed) {
        throw new Error('ALREADY_CLAIMED');
      }
      const emailLower = parsed.data.email.toLowerCase();
      if (db.users.some((u) => u.email.toLowerCase() === emailLower)) {
        throw new Error('EMAIL_EXISTS');
      }
      const user = {
        id: crypto.randomUUID(),
        name: parsed.data.name,
        email: emailLower,
        role: 'super_admin' as const,
        permissions: [...ALL_PERMISSIONS],
        preferredLanguage: db.settings.defaultLanguage,
        active: true,
        passwordHash: hashPassword(parsed.data.password),
        createdAt: new Date().toISOString(),
      };
      db.users.push(user);
      db.adminClaimed = true;
      appendActivityLog(db, {
        actorId: user.id,
        actorName: user.name,
        actorRole: user.role,
        action: 'admin.setup_claimed',
        entityType: 'user',
        entityId: user.id,
        newValue: { email: user.email, role: user.role },
        ipAddress: getClientIp(req),
      });
      return user;
    });

    const token = await createSession(created.id);
    res.status(201).json({ token, user: toPublicUser(created) });
  } catch (err) {
    if (err instanceof Error && err.message === 'ALREADY_CLAIMED') {
      res.status(409).json({ error: 'Super Admin account has already been set up. Please sign in.' });
      return;
    }
    if (err instanceof Error && err.message === 'EMAIL_EXISTS') {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }
    res.status(500).json({ error: 'Could not complete admin setup.' });
  }
});

app.post('/api/auth/register', async (req, res) => {
  const schema = z.object({
    name: z.string().trim().min(2).max(80),
    email: z.string().trim().email().max(120),
    password: z.string().min(6).max(128),
    phone: z.string().trim().max(40).optional(),
    defaultAddress: z.string().trim().max(240).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide valid name, email, and password (min 6 characters).' });
    return;
  }

  try {
    const user = await withDbLock((db) => {
      const emailLower = parsed.data.email.toLowerCase();
      if (db.users.some((u) => u.email.toLowerCase() === emailLower)) {
        throw new Error('EMAIL_EXISTS');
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
        passwordHash: hashPassword(parsed.data.password),
        createdAt: new Date().toISOString(),
      };
      db.users.push(next);
      return next;
    });
    const token = await createSession(user.id);
    res.status(201).json({ token, user: toPublicUser(user) });
  } catch (err) {
    if (err instanceof Error && err.message === 'EMAIL_EXISTS') {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }
    res.status(500).json({ error: 'Could not register account.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  const schema = z.object({
    email: z.string().trim().email(),
    password: z.string().min(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter email and password.' });
    return;
  }
  const db = await readDb();
  const emailLower = parsed.data.email.toLowerCase();
  const found = db.users.find((u) => u.email.toLowerCase() === emailLower && u.active);
  if (!found || !verifyPassword(parsed.data.password, found.passwordHash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }
  const token = await createSession(found.id);
  res.json({ token, user: toPublicUser(found) });
});

app.post('/api/auth/logout', async (req, res) => {
  const token = extractBearerToken(req);
  if (token) {
    await revokeSession(token);
  }
  res.json({ ok: true });
});

app.patch('/api/auth/profile', requireAuth, async (req: AuthedRequest, res) => {
  const schema = z.object({
    name: z.string().trim().min(2).max(80).optional(),
    phone: z.string().trim().max(40).optional(),
    defaultAddress: z.string().trim().max(240).optional(),
    preferredLanguage: z.enum(['en', 'km']).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid profile details.' });
    return;
  }
  const updated = await withDbLock((db) => {
    const user = db.users.find((u) => u.id === req.authUser!.id);
    if (!user) return null;
    if (parsed.data.name !== undefined) user.name = parsed.data.name;
    if (parsed.data.phone !== undefined) user.phone = parsed.data.phone;
    if (parsed.data.defaultAddress !== undefined) user.defaultAddress = parsed.data.defaultAddress;
    if (parsed.data.preferredLanguage !== undefined) user.preferredLanguage = parsed.data.preferredLanguage;
    return toPublicUser(user);
  });
  if (!updated) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  res.json({ user: updated });
});

// ---------------------------------------------------------------------------
// Customer Order Checkout & History
// ---------------------------------------------------------------------------
app.post('/api/orders', attachOptionalAuth, async (req: AuthedRequest, res) => {
  const schema = z.object({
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
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all required delivery and cart details.' });
    return;
  }

  try {
    const order = await withDbLock((db) => {
      const methodCfg = db.settings.paymentMethods[parsed.data.paymentMethod];
      if (!methodCfg || !methodCfg.enabled) {
        throw new Error('Selected payment method is currently disabled.');
      }

      const builtItems = [];
      let totalCogs = 0;

      for (const reqItem of parsed.data.items) {
        const product = db.products.find((p) => p.id === reqItem.productId && p.status !== 'hidden');
        if (!product) {
          throw new Error('One or more items in your cart are no longer available.');
        }
        if (product.stockQty < reqItem.quantity) {
          throw new Error(`Insufficient stock for ${product.name} (${product.stockQty} left).`);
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
        customerId: req.authUser?.id,
        customerName: parsed.data.customerName,
        customerPhone: parsed.data.customerPhone,
        customerEmail: parsed.data.customerEmail || req.authUser?.email || undefined,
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
      appendActivityLog(db, {
        actorId: req.authUser?.id || 'guest',
        actorName: req.authUser?.name || parsed.data.customerName,
        actorRole: req.authUser?.role || 'customer',
        action: 'order.created',
        entityType: 'order',
        entityId: nextOrder.orderNumber,
        newValue: { totalAmount: nextOrder.totalAmount, items: nextOrder.items.length },
        ipAddress: getClientIp(req),
      });
      return nextOrder;
    });

    res.status(201).json({ order });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Order could not be placed.' });
  }
});

app.get('/api/orders/mine', requireAuth, async (req: AuthedRequest, res) => {
  const db = await readDb();
  const user = req.authUser!;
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
  res.json({ orders: mine });
});

// ---------------------------------------------------------------------------
// Admin Overview & Data Bundle (authenticated + RBAC-filtered!)
// ---------------------------------------------------------------------------
app.use('/api/admin', requireAuth);

app.get('/api/admin/bootstrap', requireStaff, async (req: AuthedRequest, res) => {
  const db = await readDb();
  const user = req.authUser!;
  const canFinancial = hasPermission(user, 'reports.financial') || hasPermission(user, 'capital.manage') || hasPermission(user, 'expenses.manage');
  const canCapital = hasPermission(user, 'capital.manage') || hasPermission(user, 'reports.financial');
  const canWorkingCap = hasPermission(user, 'working_capital.manage') || hasPermission(user, 'reports.financial');
  const canExpenses = hasPermission(user, 'expenses.manage') || hasPermission(user, 'reports.financial');
  const canPurchases = hasPermission(user, 'purchases.manage') || hasPermission(user, 'inventory.manage');
  const canUsers = hasPermission(user, 'users.manage');
  const canLogs = hasPermission(user, 'activity_logs.view');

  const safeProducts = db.products.map((p) =>
    hasPermission(user, 'inventory.manage') || hasPermission(user, 'products.manage') || canFinancial
      ? p
      : { ...p, purchasePrice: 0 },
  );

  const customersMap = new Map<string, {
    key: string;
    name: string;
    email: string;
    phone: string;
    address: string;
    orderCount: number;
    totalSpent: number;
    lastOrderDate: string;
  }>();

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
  const invVal = calculateInventoryValuation(db.products, db.stockMovements, db.settings.lowStockThreshold);
  const capSummary = calculateCapitalSummary(db.capitalTransactions, allTimeFin.netProfit);
  const wcMetrics = calculateWorkingCapital(db.workingCapital, invVal.totalPurchaseValue);

  res.json({
    settings: db.settings,
    categories: [...db.categories].sort((a, b) => a.sortOrder - b.sortOrder),
    products: safeProducts,
    stockMovements: hasPermission(user, 'inventory.manage') || hasPermission(user, 'reports.inventory') ? db.stockMovements : [],
    suppliers: canPurchases ? db.suppliers : [],
    purchases: canPurchases ? db.purchases : [],
    orders: db.orders.map((o) =>
      canFinancial
        ? o
        : { ...o, totalCogs: 0, items: o.items.map((i) => ({ ...i, unitCost: 0, lineCogs: 0 })) },
    ),
    customers: hasPermission(user, 'customers.view') || hasPermission(user, 'orders.manage') ? Array.from(customersMap.values()) : [],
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
    storageStatus: getCloudflareStatus(),
  });
});

// ---------------------------------------------------------------------------
// Categories CRUD
// ---------------------------------------------------------------------------
const categorySchema = z.object({
  nameEn: z.string().trim().min(1).max(80),
  nameKm: z.string().trim().max(80).default(''),
  slug: z.string().trim().min(1).max(80).optional(),
  description: z.string().trim().max(240).default(''),
  sortOrder: z.number().int().min(0).max(999).optional(),
});

app.post('/api/admin/categories', requirePermission('categories.manage'), async (req: AuthedRequest, res) => {
  const parsed = categorySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid category data.' });
    return;
  }
  const created = await withDbLock((db) => {
    const slug = (parsed.data.slug || parsed.data.nameEn)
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
    appendActivityLog(db, {
      actorId: req.authUser!.id,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      action: 'category.created',
      entityType: 'category',
      entityId: next.id,
      newValue: next.nameEn,
      ipAddress: getClientIp(req),
    });
    return next;
  });
  res.status(201).json({ category: created });
});

app.put('/api/admin/categories/:id', requirePermission('categories.manage'), async (req: AuthedRequest, res) => {
  const parsed = categorySchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid category update.' });
    return;
  }
  const updated = await withDbLock((db) => {
    const cat = db.categories.find((c) => c.id === req.params.id);
    if (!cat) return null;
    const prev = { ...cat };
    if (parsed.data.nameEn !== undefined) cat.nameEn = parsed.data.nameEn;
    if (parsed.data.nameKm !== undefined) cat.nameKm = parsed.data.nameKm;
    if (parsed.data.slug !== undefined) cat.slug = parsed.data.slug;
    if (parsed.data.description !== undefined) cat.description = parsed.data.description;
    if (parsed.data.sortOrder !== undefined) cat.sortOrder = parsed.data.sortOrder;
    appendActivityLog(db, {
      actorId: req.authUser!.id,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      action: 'category.updated',
      entityType: 'category',
      entityId: cat.id,
      previousValue: prev.nameEn,
      newValue: cat.nameEn,
      ipAddress: getClientIp(req),
    });
    return cat;
  });
  if (!updated) {
    res.status(404).json({ error: 'Category not found.' });
    return;
  }
  res.json({ category: updated });
});

app.delete('/api/admin/categories/:id', requirePermission('categories.manage'), async (req: AuthedRequest, res) => {
  const result = await withDbLock((db) => {
    const inUse = db.products.some((p) => p.categoryId === req.params.id);
    if (inUse) return 'IN_USE';
    const idx = db.categories.findIndex((c) => c.id === req.params.id);
    if (idx === -1) return 'NOT_FOUND';
    const [removed] = db.categories.splice(idx, 1);
    appendActivityLog(db, {
      actorId: req.authUser!.id,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      action: 'category.deleted',
      entityType: 'category',
      entityId: removed.id,
      previousValue: removed.nameEn,
      ipAddress: getClientIp(req),
    });
    return 'OK';
  });
  if (result === 'IN_USE') {
    res.status(400).json({ error: 'Cannot delete a category that still contains products.' });
    return;
  }
  if (result === 'NOT_FOUND') {
    res.status(404).json({ error: 'Category not found.' });
    return;
  }
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Products CRUD
// ---------------------------------------------------------------------------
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
    .array(z.object({ key: z.string().trim().min(1).max(80), value: z.string().trim().min(1).max(200) }))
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

app.post('/api/admin/products', requirePermission('products.manage'), async (req: AuthedRequest, res) => {
  const parsed = productSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please verify all product fields and prices.' });
    return;
  }
  const now = new Date().toISOString();
  const created = await withDbLock((db) => {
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
        actorId: req.authUser!.id,
        actorName: req.authUser!.name,
        createdAt: now,
      });
    }

    appendActivityLog(db, {
      actorId: req.authUser!.id,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      action: 'product.created',
      entityType: 'product',
      entityId: next.id,
      newValue: { name: next.name, sku: next.sku, stockQty: next.stockQty, sellingPrice: next.sellingPrice },
      ipAddress: getClientIp(req),
    });
    return next;
  });
  res.status(201).json({ product: created });
});

app.put('/api/admin/products/:id', requirePermission('products.manage'), async (req: AuthedRequest, res) => {
  const parsed = productSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid product update payload.' });
    return;
  }
  const updated = await withDbLock((db) => {
    const prod = db.products.find((p) => p.id === req.params.id);
    if (!prod) return null;
    const prev = { name: prod.name, sellingPrice: prod.sellingPrice, purchasePrice: prod.purchasePrice, status: prod.status };
    const { stockQty: _ignoredStockOverwrite, ...rest } = parsed.data;
    Object.assign(prod, rest);
    if (rest.purchasePrice !== undefined) prod.purchasePrice = roundMoney(rest.purchasePrice);
    if (rest.sellingPrice !== undefined) prod.sellingPrice = roundMoney(rest.sellingPrice);
    if (rest.discountPrice !== undefined) prod.discountPrice = rest.discountPrice ? roundMoney(rest.discountPrice) : null;
    if (prod.status !== 'hidden' && prod.stockQty === 0) {
      prod.status = 'out_of_stock';
    }
    prod.updatedAt = new Date().toISOString();

    appendActivityLog(db, {
      actorId: req.authUser!.id,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      action: 'product.updated',
      entityType: 'product',
      entityId: prod.id,
      previousValue: prev,
      newValue: { name: prod.name, sellingPrice: prod.sellingPrice, purchasePrice: prod.purchasePrice, status: prod.status },
      ipAddress: getClientIp(req),
    });
    return prod;
  });
  if (!updated) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }
  res.json({ product: updated });
});

// ---------------------------------------------------------------------------
// Quick Stock Adjustments (NEVER silently overwrites — always records movement!)
// ---------------------------------------------------------------------------
app.post('/api/admin/stock-adjust', requirePermission('inventory.manage'), async (req: AuthedRequest, res) => {
  const schema = z.object({
    productId: z.string().min(1),
    type: z.enum(['manual_add', 'manual_remove', 'manual_set', 'damaged', 'lost', 'return_in', 'transfer']),
    quantity: z.number().int().min(0).max(100_000),
    reason: z.string().trim().min(2).max(240),
    location: z.string().trim().max(100).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid product, adjustment type, quantity, and reason are required.' });
    return;
  }
  try {
    const result = await withDbLock((db) => {
      const product = db.products.find((p) => p.id === parsed.data.productId);
      if (!product) throw new Error('Product not found.');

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
          if (newQty < 0) throw new Error(`Cannot reduce below 0 (current stock: ${previousQty}).`);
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
        actorId: req.authUser!.id,
        actorName: req.authUser!.name,
        createdAt: new Date().toISOString(),
      };
      db.stockMovements.unshift(movement);
      appendActivityLog(db, {
        actorId: req.authUser!.id,
        actorName: req.authUser!.name,
        actorRole: req.authUser!.role,
        action: `stock.${parsed.data.type}`,
        entityType: 'product',
        entityId: product.id,
        previousValue: { stockQty: previousQty },
        newValue: { stockQty: newQty, reason: parsed.data.reason },
        ipAddress: getClientIp(req),
      });
      return { product, movement };
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Stock adjustment failed.' });
  }
});

// ---------------------------------------------------------------------------
// Suppliers & Purchases (auto-updates inventory & Weighted Average Cost!)
// ---------------------------------------------------------------------------
app.post('/api/admin/suppliers', requirePermission('purchases.manage'), async (req: AuthedRequest, res) => {
  const schema = z.object({
    name: z.string().trim().min(1).max(120),
    contactName: z.string().trim().max(100).default(''),
    phone: z.string().trim().max(40).default(''),
    email: z.string().trim().max(120).default(''),
    address: z.string().trim().max(240).default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid supplier details.' });
    return;
  }
  const supplier = await withDbLock((db) => {
    const next = { id: crypto.randomUUID(), ...parsed.data, createdAt: new Date().toISOString() };
    db.suppliers.unshift(next);
    return next;
  });
  res.status(201).json({ supplier });
});

app.post('/api/admin/purchases', requirePermission('purchases.manage'), async (req: AuthedRequest, res) => {
  const schema = z.object({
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
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please verify purchase items and costs.' });
    return;
  }

  try {
    const purchase = await withDbLock((db) => {
      const supplier = db.suppliers.find((s) => s.id === parsed.data.supplierId);
      if (!supplier) throw new Error('Supplier not found.');

      const rate = db.settings.exchangeRateKhr;
      const baseItems = parsed.data.items.map((item) => {
        const product = db.products.find((p) => p.id === item.productId);
        if (!product) throw new Error('Referenced product not found.');
        return {
          product,
          quantity: item.quantity,
          unitPurchaseCost: convertToUsd(item.unitPurchaseCost, parsed.data.currency, rate),
        };
      });

      const shippingUsd = convertToUsd(parsed.data.shippingCost, parsed.data.currency, rate);
      const otherUsd = convertToUsd(parsed.data.otherCost, parsed.data.currency, rate);
      const allocated = allocatePurchaseLandedCosts(
        baseItems.map((i) => ({ quantity: i.quantity, unitPurchaseCost: i.unitPurchaseCost })),
        shippingUsd,
        otherUsd,
      );

      const subtotalCost = roundMoney(baseItems.reduce((s, i) => s + i.quantity * i.unitPurchaseCost, 0));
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
        actorId: req.authUser!.id,
        actorName: req.authUser!.name,
        createdAt: now,
      };

      db.purchases.unshift(next);

      if (next.status === 'confirmed') {
        for (const item of purchaseItems) {
          const prod = db.products.find((p) => p.id === item.productId)!;
          const prevQty = prod.stockQty;
          const newWac = calculateWeightedAverageCost(prevQty, prod.purchasePrice, item.quantity, item.landedUnitCost);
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
            actorId: req.authUser!.id,
            actorName: req.authUser!.name,
            createdAt: now,
          });
        }

        if (next.paymentStatus === 'paid') {
          db.workingCapital.bankBalance = roundMoney(Math.max(0, db.workingCapital.bankBalance - totalCost));
        } else {
          db.workingCapital.accountsPayable = roundMoney(db.workingCapital.accountsPayable + totalCost);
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
          actorId: req.authUser!.id,
          actorName: req.authUser!.name,
          createdAt: now,
        });
      }

      appendActivityLog(db, {
        actorId: req.authUser!.id,
        actorName: req.authUser!.name,
        actorRole: req.authUser!.role,
        action: 'purchase.created',
        entityType: 'purchase',
        entityId: purchaseNumber,
        newValue: { totalCost, status: next.status, supplier: supplier.name },
        ipAddress: getClientIp(req),
      });
      return next;
    });
    res.status(201).json({ purchase });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Purchase failed.' });
  }
});

// ---------------------------------------------------------------------------
// Order Status Transitions (transactional stock deduction, COGS, returns!)
// ---------------------------------------------------------------------------
app.patch('/api/admin/orders/:id/status', requirePermission('orders.manage'), async (req: AuthedRequest, res) => {
  const schema = z.object({
    status: z.enum(['pending', 'confirmed', 'shipped', 'completed', 'cancelled', 'returned']),
    paymentStatus: z.enum(['unpaid', 'partial', 'paid']).optional(),
    returnRestock: z.boolean().optional(),
    returnReason: z.string().trim().max(240).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid order status update.' });
    return;
  }

  try {
    const order = await withDbLock((db) => {
      const target = db.orders.find((o) => o.id === req.params.id);
      if (!target) throw new Error('Order not found.');
      const prevStatus: OrderStatus = target.status;
      const nextStatus: OrderStatus = parsed.data.status;
      const now = new Date().toISOString();

      if (parsed.data.paymentStatus) {
        target.paymentStatus = parsed.data.paymentStatus;
      }

      // Deduct stock when completing (if not already deducted)
      if (nextStatus === 'completed' && !target.stockDeducted) {
        let computedCogs = 0;
        for (const item of target.items) {
          const prod = db.products.find((p) => p.id === item.productId);
          if (!prod) continue;
          if (prod.stockQty < item.quantity) {
            throw new Error(`Not enough stock for ${prod.name} (${prod.stockQty} available).`);
          }
          const prevQty = prod.stockQty;
          prod.stockQty = prevQty - item.quantity;
          if (prod.status !== 'hidden' && prod.stockQty === 0) {
            prod.status = 'out_of_stock';
          }
          prod.updatedAt = now;

          // Snapshot actual Weighted Average Cost at completion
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
            actorId: req.authUser!.id,
            actorName: req.authUser!.name,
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
          actorId: req.authUser!.id,
          actorName: req.authUser!.name,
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
          actorId: req.authUser!.id,
          actorName: req.authUser!.name,
          createdAt: now,
        });

        // Increase cash/bank balance upon completion
        if (target.paymentMethod === 'cash_on_delivery') {
          db.workingCapital.cashOnHand = roundMoney(db.workingCapital.cashOnHand + target.totalAmount);
        } else {
          db.workingCapital.bankBalance = roundMoney(db.workingCapital.bankBalance + target.totalAmount);
        }
      }

      // Handle returns from a previously completed order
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
              actorId: req.authUser!.id,
              actorName: req.authUser!.name,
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
          actorId: req.authUser!.id,
          actorName: req.authUser!.name,
          createdAt: now,
        });
      }

      target.status = nextStatus;
      target.updatedAt = now;

      appendActivityLog(db, {
        actorId: req.authUser!.id,
        actorName: req.authUser!.name,
        actorRole: req.authUser!.role,
        action: 'order.status_changed',
        entityType: 'order',
        entityId: target.orderNumber,
        previousValue: prevStatus,
        newValue: nextStatus,
        ipAddress: getClientIp(req),
      });
      return target;
    });
    res.json({ order });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Status update failed.' });
  }
});

// ---------------------------------------------------------------------------
// Capital Management (Reversal-only — NEVER hard deleted!)
// ---------------------------------------------------------------------------
app.post('/api/admin/capital', requirePermission('capital.manage'), async (req: AuthedRequest, res) => {
  const schema = z.object({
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
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid capital type, amount, date, and description are required.' });
    return;
  }

  const entry = await withDbLock((db) => {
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
      actorId: req.authUser!.id,
      actorName: req.authUser!.name,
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
      actorId: req.authUser!.id,
      actorName: req.authUser!.name,
      createdAt: now,
    });

    appendActivityLog(db, {
      actorId: req.authUser!.id,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      action: 'capital.recorded',
      entityType: 'capital',
      entityId: reference,
      newValue: { type: next.type, amountUsd },
      ipAddress: getClientIp(req),
    });
    return next;
  });
  res.status(201).json({ transaction: entry });
});

app.post('/api/admin/capital/:id/reverse', requirePermission('capital.manage'), async (req: AuthedRequest, res) => {
  const parsed = z.object({ reason: z.string().trim().min(2).max(240) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'A reversal reason is required.' });
    return;
  }
  const result = await withDbLock((db) => {
    const tx = db.capitalTransactions.find((c) => c.id === req.params.id);
    if (!tx || tx.status === 'reversed') return null;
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
      actorId: req.authUser!.id,
      actorName: req.authUser!.name,
      createdAt: now,
    });
    appendActivityLog(db, {
      actorId: req.authUser!.id,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      action: 'capital.reversed',
      entityType: 'capital',
      entityId: tx.reference,
      previousValue: { status: 'active', amount: tx.amount },
      newValue: { status: 'reversed', reason: parsed.data.reason },
      ipAddress: getClientIp(req),
    });
    return tx;
  });
  if (!result) {
    res.status(404).json({ error: 'Capital record not found or already reversed.' });
    return;
  }
  res.json({ transaction: result });
});

// ---------------------------------------------------------------------------
// Working Capital Balances Update
// ---------------------------------------------------------------------------
app.put('/api/admin/working-capital', requirePermission('working_capital.manage'), async (req: AuthedRequest, res) => {
  const schema = z.object({
    cashOnHand: z.number().min(0).max(100_000_000),
    bankBalance: z.number().min(0).max(100_000_000),
    accountsReceivable: z.number().min(0).max(100_000_000),
    accountsPayable: z.number().min(0).max(100_000_000),
    shortTermLiabilities: z.number().min(0).max(100_000_000),
    reservedForExpenses: z.number().min(0).max(100_000_000),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'All balance amounts must be non-negative numbers.' });
    return;
  }
  const updated = await withDbLock((db) => {
    const prev = { ...db.workingCapital };
    db.workingCapital = {
      cashOnHand: roundMoney(parsed.data.cashOnHand),
      bankBalance: roundMoney(parsed.data.bankBalance),
      accountsReceivable: roundMoney(parsed.data.accountsReceivable),
      accountsPayable: roundMoney(parsed.data.accountsPayable),
      shortTermLiabilities: roundMoney(parsed.data.shortTermLiabilities),
      reservedForExpenses: roundMoney(parsed.data.reservedForExpenses),
      updatedAt: new Date().toISOString(),
      updatedBy: req.authUser!.name,
    };
    appendActivityLog(db, {
      actorId: req.authUser!.id,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      action: 'working_capital.updated',
      entityType: 'working_capital',
      entityId: 'snapshot',
      previousValue: { cash: prev.cashOnHand, bank: prev.bankBalance },
      newValue: { cash: db.workingCapital.cashOnHand, bank: db.workingCapital.bankBalance },
      ipAddress: getClientIp(req),
    });
    return db.workingCapital;
  });
  res.json({ workingCapital: updated });
});

// ---------------------------------------------------------------------------
// Expenses (Reversal-only — preserves complete accounting trail!)
// ---------------------------------------------------------------------------
app.post('/api/admin/expenses', requirePermission('expenses.manage'), async (req: AuthedRequest, res) => {
  const schema = z.object({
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
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete expense name, amount, category, and date.' });
    return;
  }
  const expense = await withDbLock((db) => {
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
      actorId: req.authUser!.id,
      actorName: req.authUser!.name,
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
      actorId: req.authUser!.id,
      actorName: req.authUser!.name,
      createdAt: now,
    });
    appendActivityLog(db, {
      actorId: req.authUser!.id,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      action: 'expense.recorded',
      entityType: 'expense',
      entityId: next.id,
      newValue: { name: next.name, amountUsd, category: next.category },
      ipAddress: getClientIp(req),
    });
    return next;
  });
  res.status(201).json({ expense });
});

app.post('/api/admin/expenses/:id/reverse', requirePermission('expenses.manage'), async (req: AuthedRequest, res) => {
  const parsed = z.object({ reason: z.string().trim().min(2).max(240) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'A reversal reason is required.' });
    return;
  }
  const result = await withDbLock((db) => {
    const exp = db.expenses.find((e) => e.id === req.params.id);
    if (!exp || exp.status === 'reversed') return null;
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
      actorId: req.authUser!.id,
      actorName: req.authUser!.name,
      createdAt: now,
    });
    appendActivityLog(db, {
      actorId: req.authUser!.id,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      action: 'expense.reversed',
      entityType: 'expense',
      entityId: exp.id,
      previousValue: { status: 'active', amount: exp.amount },
      newValue: { status: 'reversed', reason: parsed.data.reason },
      ipAddress: getClientIp(req),
    });
    return exp;
  });
  if (!result) {
    res.status(404).json({ error: 'Expense not found or already reversed.' });
    return;
  }
  res.json({ expense: result });
});

// ---------------------------------------------------------------------------
// Users & RBAC Management (Super Admin / users.manage)
// ---------------------------------------------------------------------------
app.post('/api/admin/users', requirePermission('users.manage'), async (req: AuthedRequest, res) => {
  const schema = z.object({
    name: z.string().trim().min(2).max(80),
    email: z.string().trim().email().max(120),
    password: z.string().min(6).max(128),
    role: z.enum(['super_admin', 'admin', 'inventory_manager', 'sales_staff', 'accountant']),
    permissions: z.array(z.string()).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid name, email, password (min 6 chars), and role are required.' });
    return;
  }
  try {
    const user = await withDbLock((db) => {
      const emailLower = parsed.data.email.toLowerCase();
      if (db.users.some((u) => u.email.toLowerCase() === emailLower)) {
        throw new Error('EMAIL_EXISTS');
      }
      const allowedPerms = parsed.data.permissions
        ? parsed.data.permissions.filter((p): p is PermissionKey => ALL_PERMISSIONS.includes(p as PermissionKey))
        : [...ROLE_DEFAULT_PERMISSIONS[parsed.data.role as UserRole]];
      const next = {
        id: crypto.randomUUID(),
        name: parsed.data.name,
        email: emailLower,
        role: parsed.data.role as UserRole,
        permissions: parsed.data.role === 'super_admin' ? [...ALL_PERMISSIONS] : allowedPerms,
        preferredLanguage: db.settings.defaultLanguage,
        active: true,
        passwordHash: hashPassword(parsed.data.password),
        createdAt: new Date().toISOString(),
      };
      db.users.push(next);
      appendActivityLog(db, {
        actorId: req.authUser!.id,
        actorName: req.authUser!.name,
        actorRole: req.authUser!.role,
        action: 'user.created',
        entityType: 'user',
        entityId: next.id,
        newValue: { email: next.email, role: next.role },
        ipAddress: getClientIp(req),
      });
      return toPublicUser(next);
    });
    res.status(201).json({ user });
  } catch (err) {
    if (err instanceof Error && err.message === 'EMAIL_EXISTS') {
      res.status(409).json({ error: 'Email is already registered.' });
      return;
    }
    res.status(500).json({ error: 'Could not create user.' });
  }
});

app.put('/api/admin/users/:id', requirePermission('users.manage'), async (req: AuthedRequest, res) => {
  const schema = z.object({
    role: z.enum(['super_admin', 'admin', 'inventory_manager', 'sales_staff', 'accountant', 'customer']).optional(),
    permissions: z.array(z.string()).optional(),
    active: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid user update.' });
    return;
  }
  const updated = await withDbLock((db) => {
    const target = db.users.find((u) => u.id === req.params.id);
    if (!target) return null;
    const prev = { role: target.role, active: target.active, perms: target.permissions.length };
    if (parsed.data.role !== undefined) target.role = parsed.data.role;
    if (parsed.data.permissions !== undefined) {
      target.permissions = parsed.data.permissions.filter((p): p is PermissionKey =>
        ALL_PERMISSIONS.includes(p as PermissionKey),
      );
    }
    if (parsed.data.active !== undefined && target.id !== req.authUser!.id) {
      target.active = parsed.data.active;
      if (!target.active) {
        db.sessions = db.sessions.filter((s) => s.userId !== target.id);
      }
    }
    appendActivityLog(db, {
      actorId: req.authUser!.id,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      action: 'user.updated',
      entityType: 'user',
      entityId: target.id,
      previousValue: prev,
      newValue: { role: target.role, active: target.active, perms: target.permissions.length },
      ipAddress: getClientIp(req),
    });
    return toPublicUser(target);
  });
  if (!updated) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  res.json({ user: updated });
});

// ---------------------------------------------------------------------------
// Business Settings (Dynamic Branding, Currency Rate, Payments, Defaults)
// ---------------------------------------------------------------------------
app.put('/api/admin/settings', requirePermission('settings.manage'), async (req: AuthedRequest, res) => {
  const pmSchema = z.object({
    enabled: z.boolean(),
    labelEn: z.string().trim().min(1).max(80),
    labelKm: z.string().trim().max(80),
    instructionsEn: z.string().trim().max(240),
    instructionsKm: z.string().trim().max(240),
    accountInfo: z.string().trim().max(200).optional(),
  });
  const schema = z.object({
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
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid settings fields.' });
    return;
  }

  const settings = await withDbLock((db) => {
    const prevName = db.settings.businessNameEn;
    Object.assign(db.settings, parsed.data);
    db.settings.updatedAt = new Date().toISOString();
    appendActivityLog(db, {
      actorId: req.authUser!.id,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      action: 'settings.updated',
      entityType: 'settings',
      entityId: 'business',
      previousValue: { businessNameEn: prevName },
      newValue: { businessNameEn: db.settings.businessNameEn, rate: db.settings.exchangeRateKhr },
      ipAddress: getClientIp(req),
    });
    return db.settings;
  });
  res.json({ settings });
});

app.post('/api/admin/reset-data', requirePermission('settings.manage'), async (req: AuthedRequest, res) => {
  if (req.authUser?.role !== 'super_admin') {
    res.status(403).json({ error: 'Only Super Admin can reset store data.' });
    return;
  }
  const parsed = z.object({ confirm: z.literal('RESET') }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Type RESET to confirm.' });
    return;
  }
  await withDbLock((db) => {
    const next = resetBusinessDataToZero(db);
    Object.assign(db, next);
  });
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Mount Vite (dev) or static dist (prod)
// ---------------------------------------------------------------------------
async function startServer() {
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
