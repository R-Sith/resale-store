import type { DatabaseState } from '../src/shared/types.ts';
import { createZeroWorkingCapital } from '../src/shared/reset.ts';

export const HERO_BANNER_IMAGE = '/images/hero_resale_showcase_1798523932817.jpg';

export function createInitialWorkerState(): DatabaseState {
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
