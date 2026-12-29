import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { DatabaseState } from '../src/shared/types.ts';
import { createZeroWorkingCapital } from '../src/shared/reset.ts';
import {
  isCloudflareD1Configured,
  isCloudflareKvConfigured,
  kvPutJson,
  loadStateFromD1,
  saveStateToD1,
} from './cloudflare.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.resolve(DATA_DIR, 'store.json');

export const HERO_BANNER_IMAGE = '/images/hero_resale_showcase_1798523932817.jpg';

function createInitialState(): DatabaseState {
  const now = new Date().toISOString();

  return {
    users: [],
    sessions: [],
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
    settings: {
      businessNameEn: 'Store Name',
      businessNameKm: 'ឈ្មោះហាង',
      taglineEn: 'Curated Resale Goods',
      taglineKm: 'ទំនិញជ្រើសរើសគុណភាពខ្ពស់',
      logoUrl: '',
      faviconUrl: '',
      descriptionEn: 'Edit your business name, logo, contact information, currency rate, and payment methods in Admin Settings.',
      descriptionKm: 'កែប្រែឈ្មោះហាង និមិត្តសញ្ញា ព័ត៌មានទំនាក់ទំនង អត្រាប្តូរប្រាក់ និងការទូទាត់នៅក្នុងការកំណត់។',
      phone: '',
      email: '',
      address: '',
      socialLinks: {
        facebook: '',
        telegram: '',
        instagram: '',
        tiktok: '',
      },
      defaultCurrency: 'USD',
      exchangeRateKhr: 4100,
      taxEnabled: false,
      taxRatePercent: 10,
      deliveryFeeUsd: 0,
      freeDeliveryThresholdUsd: 0,
      lowStockThreshold: 2,
      invoicePrefix: 'ORD',
      receiptFooterEn: 'Thank you for shopping with us.',
      receiptFooterKm: 'សូមអរគុណសម្រាប់ការគាំទ្រ។',
      defaultLanguage: 'en',
      defaultTheme: 'light',
      paymentMethods: {
        cash_on_delivery: {
          enabled: true,
          labelEn: 'Cash on Delivery',
          labelKm: 'ទូទាត់ពេលទទួលទំនិញ',
          instructionsEn: 'Pay cash directly to the delivery rider upon inspection.',
          instructionsKm: 'ទូទាត់សាច់ប្រាក់ផ្ទាល់ជូនអ្នកដឹកជញ្ជូនពេលទទួលទំនិញ។',
        },
        bank_transfer: {
          enabled: true,
          labelEn: 'Bank Transfer (USD / KHR)',
          labelKm: 'ផ្ទេរប្រាក់តាមធនាគារ (USD / KHR)',
          instructionsEn: 'Transfer the exact order total and include your order reference.',
          instructionsKm: 'សូមផ្ទេរទឹកប្រាក់តាមចំនួនសរុប និងបញ្ចូលលេខយោងប្រតិបត្តិការ។',
          accountInfo: '',
        },
        manual_confirmation: {
          enabled: true,
          labelEn: 'Manual Payment Confirmation',
          labelKm: 'បញ្ជាក់ការទូទាត់ដោយដៃ',
          instructionsEn: 'Upload a screenshot or enter your transaction ID for staff verification.',
          instructionsKm: 'បង្ហោះរូបភាពវិក្កយបត្រ ឬលេខយោងសម្រាប់បុគ្គលិកផ្ទៀងផ្ទាត់។',
        },
      },
      updatedAt: now,
    },
    adminClaimed: false,
    counters: {
      orderSeq: 1001,
      purchaseSeq: 1001,
      capitalSeq: 1001,
    },
  };
}

let cachedDb: DatabaseState | null = null;
let writeQueue: Promise<unknown> = Promise.resolve();

async function syncKvCaches(state: DatabaseState): Promise<void> {
  if (!isCloudflareKvConfigured()) return;
  try {
    await kvPutJson('store:settings', state.settings, 3600);
    await kvPutJson(
      'public:catalog',
      {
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
      },
      300,
    );
  } catch (err) {
    console.error('Cloudflare KV cache sync warning:', err instanceof Error ? err.message : 'Unknown error');
  }
}

async function ensureDbLoaded(): Promise<DatabaseState> {
  if (cachedDb) return cachedDb;

  // Prefer Cloudflare D1 (SQL) whenever credentials are configured
  if (isCloudflareD1Configured()) {
    try {
      const remote = await loadStateFromD1();
      if (remote) {
        cachedDb = remote;
        await persistLocalAtomic(remote);
        return cachedDb;
      }
      const initial = createInitialState();
      await saveStateToD1(initial);
      await syncKvCaches(initial);
      await persistLocalAtomic(initial);
      cachedDb = initial;
      return cachedDb;
    } catch (err) {
      console.error('Cloudflare D1 load error, falling back to local store:', err instanceof Error ? err.message : 'Unknown error');
    }
  }

  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    const raw = await fs.readFile(DB_FILE, 'utf-8');
    cachedDb = JSON.parse(raw) as DatabaseState;
    return cachedDb;
  } catch {
    const initial = createInitialState();
    await persistLocalAtomic(initial);
    cachedDb = initial;
    return cachedDb;
  }
}

async function persistLocalAtomic(state: DatabaseState): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const tmpFile = path.resolve(DATA_DIR, `store.${crypto.randomUUID()}.tmp`);
  await fs.writeFile(tmpFile, JSON.stringify(state, null, 2), 'utf-8');
  await fs.rename(tmpFile, DB_FILE);
}

async function persistDbAtomic(state: DatabaseState): Promise<void> {
  await persistLocalAtomic(state);
  if (isCloudflareD1Configured()) {
    await saveStateToD1(state);
  }
  if (isCloudflareKvConfigured()) {
    await syncKvCaches(state);
  }
}

export async function readDb(): Promise<DatabaseState> {
  return ensureDbLoaded();
}

export async function withDbLock<T>(mutator: (db: DatabaseState) => Promise<T> | T): Promise<T> {
  const run = async (): Promise<T> => {
    const db = await ensureDbLoaded();
    const result = await mutator(db);
    await persistDbAtomic(db);
    return result;
  };
  const next = writeQueue.then(run, run);
  writeQueue = next.catch(() => {});
  return next;
}

export function appendActivityLog(
  db: DatabaseState,
  entry: {
    actorId: string;
    actorName: string;
    actorRole: DatabaseState['users'][number]['role'];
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
