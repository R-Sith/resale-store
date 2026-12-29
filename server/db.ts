import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { DatabaseState } from '../src/shared/types.ts';
import {
  isCloudflareD1Configured,
  isCloudflareKvConfigured,
  kvPutJson,
  loadStateFromD1,
  saveStateToD1,
} from './cloudflare.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.resolve(DATA_DIR, 'store.json');

// Exact generated studio asset paths from Phase 1 generate_image batch
const IMG_HERO = '/src/assets/images/hero_resale_showcase_1798523932817.jpg';
const IMG_CAMERA = '/src/assets/images/prod_camera_mirrorless_1798523933207.jpg';
const IMG_HEADPHONES = '/src/assets/images/prod_headphones_studio_1798523933071.jpg';
const IMG_WATCH = '/src/assets/images/prod_watch_chronograph_1798523934235.jpg';
const IMG_LAPTOP = '/src/assets/images/prod_laptop_ultrabook_1798523933753.jpg';
const IMG_SNEAKERS = '/src/assets/images/prod_sneakers_runner_1798523933329.jpg';

export const HERO_BANNER_IMAGE = IMG_HERO;

function daysAgoIso(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString();
}

function daysAgoDate(days: number): string {
  return daysAgoIso(days).slice(0, 10);
}

function createInitialState(): DatabaseState {
  const now = new Date().toISOString();

  const categories = [
    {
      id: 'cat-cameras',
      nameEn: 'Cameras',
      nameKm: 'កាមេរ៉ា',
      slug: 'cameras',
      description: 'Mirrorless bodies, compact shooters, and inspected lenses.',
      sortOrder: 1,
      createdAt: daysAgoIso(60),
    },
    {
      id: 'cat-audio',
      nameEn: 'Audio Gear',
      nameKm: 'ឧបករណ៍សំឡេង',
      slug: 'audio',
      description: 'Wireless studio headphones, monitors, and portable DACs.',
      sortOrder: 2,
      createdAt: daysAgoIso(60),
    },
    {
      id: 'cat-watches',
      nameEn: 'Watches',
      nameKm: 'នាឡិកា',
      slug: 'watches',
      description: 'Pre-owned steel chronographs and minimalist everyday timepieces.',
      sortOrder: 3,
      createdAt: daysAgoIso(55),
    },
    {
      id: 'cat-laptops',
      nameEn: 'Laptops',
      nameKm: 'កុំព្យូទ័រយួរដៃ',
      slug: 'laptops',
      description: 'Refurbished ultrabooks and workstation notebooks with battery check.',
      sortOrder: 4,
      createdAt: daysAgoIso(50),
    },
    {
      id: 'cat-footwear',
      nameEn: 'Footwear',
      nameKm: 'ស្បែកជើង',
      slug: 'footwear',
      description: 'Deadstock and lightly worn athletic runners and street silhouettes.',
      sortOrder: 5,
      createdAt: daysAgoIso(45),
    },
  ];

  const products = [
    {
      id: 'prod-1',
      name: 'Compact Mirrorless Camera X2',
      nameKm: 'កាមេរ៉ា Mirrorless X2',
      sku: 'CAM-X2-001',
      brand: 'OpticLab',
      categoryId: 'cat-cameras',
      condition: 'used' as const,
      status: 'available' as const,
      purchasePrice: 480,
      sellingPrice: 695,
      discountPrice: 649,
      stockQty: 5,
      lowStockAlert: 2,
      description: 'Inspected 26MP APS-C mirrorless body with silver-ring 23mm prime lens. Low shutter count (3,420), clean sensor, original charger included.',
      descriptionKm: 'កាមេរ៉ា 26MP APS-C ត្រួតពិនិត្យរួច ជាមួយកែវ 23mm ស្អាតដូចថ្មី។ ថតបាន 3,420 ប៉ុស្តិ៍ មានឆ្នាំងសាកដើម។',
      images: [IMG_CAMERA, IMG_HERO],
      specifications: [
        { key: 'Sensor', value: '26.1 MP APS-C CMOS' },
        { key: 'Shutter Count', value: '3,420' },
        { key: 'Cosmetic Grade', value: 'A (9.5/10)' },
        { key: 'Included', value: 'Battery, Charger, Strap' },
      ],
      variations: [
        { id: 'v1', label: 'Matte Black / Body + 23mm', skuSuffix: 'BLK', priceDelta: 0, stockQty: 5 },
      ],
      collections: ['featured', 'best_seller', 'special_offer'] as const,
      createdAt: daysAgoIso(40),
      updatedAt: daysAgoIso(2),
    },
    {
      id: 'prod-2',
      name: 'Studio Wireless Headphones Pro',
      nameKm: 'កាសស្ទូឌីយោឥតខ្សែ Pro',
      sku: 'AUD-HP-002',
      brand: 'Monolith Audio',
      categoryId: 'cat-audio',
      condition: 'refurbished' as const,
      status: 'available' as const,
      purchasePrice: 135,
      sellingPrice: 229,
      discountPrice: null,
      stockQty: 8,
      lowStockAlert: 3,
      description: 'Brushed aluminum hinge over-ear wireless headphones with fresh memory-foam ear pads, active noise cancellation, and 38-hour battery life.',
      descriptionKm: 'កាសឥតខ្សែគុណភាពស្ទូឌីយោ ប្តូរប៉ុងត្រចៀកថ្មី ប្រព័ន្ធកាត់សំឡេងរំខាន និងថ្មប្រើបាន 38 ម៉ោង។',
      images: [IMG_HEADPHONES],
      specifications: [
        { key: 'Driver', value: '40mm Dynamic Neodymium' },
        { key: 'Battery', value: '38 Hours (ANC On)' },
        { key: 'Connectivity', value: 'Bluetooth 5.3 / USB-C / 3.5mm' },
        { key: 'Warranty', value: '3 Months Store Check' },
      ],
      variations: [
        { id: 'v2a', label: 'Obsidian Black', skuSuffix: 'BLK', priceDelta: 0, stockQty: 5 },
        { id: 'v2b', label: 'Brushed Titanium', skuSuffix: 'TIT', priceDelta: 15, stockQty: 3 },
      ],
      collections: ['featured', 'new_arrival', 'best_seller'] as const,
      createdAt: daysAgoIso(32),
      updatedAt: daysAgoIso(3),
    },
    {
      id: 'prod-3',
      name: 'Steel Chronograph 40mm',
      nameKm: 'នាឡិកាដែក Chronograph 40mm',
      sku: 'WTC-CH-003',
      brand: 'Atelier Chronos',
      categoryId: 'cat-watches',
      condition: 'used' as const,
      status: 'available' as const,
      purchasePrice: 210,
      sellingPrice: 345,
      discountPrice: 315,
      stockQty: 2,
      lowStockAlert: 2,
      description: 'Minimalist stainless steel case with matte black dial, sapphire crystal, and dark espresso leather strap. Pressure tested and serviced.',
      descriptionKm: 'នាឡិកាដែកអ៊ីណុកមុខខ្មៅ 40mm កញ្ចក់ Sapphire និងខ្សែស្បែកពណ៌ត្នោតចាស់។',
      images: [IMG_WATCH],
      specifications: [
        { key: 'Case Diameter', value: '40 mm' },
        { key: 'Crystal', value: 'Anti-reflective Sapphire' },
        { key: 'Water Resistance', value: '50 m / 5 ATM' },
        { key: 'Strap', value: 'Full-grain Dark Leather' },
      ],
      variations: [
        { id: 'v3', label: '40mm / Espresso Leather', skuSuffix: 'ESP', priceDelta: 0, stockQty: 2 },
      ],
      collections: ['featured', 'special_offer'] as const,
      createdAt: daysAgoIso(25),
      updatedAt: daysAgoIso(1),
    },
    {
      id: 'prod-4',
      name: 'Ultrabook 14 Aluminum (16GB / 512GB)',
      nameKm: 'កុំព្យូទ័រ Ultrabook 14 (16GB / 512GB)',
      sku: 'LAP-UB-004',
      brand: 'CoreForm',
      categoryId: 'cat-laptops',
      condition: 'refurbished' as const,
      status: 'available' as const,
      purchasePrice: 640,
      sellingPrice: 890,
      discountPrice: null,
      stockQty: 4,
      lowStockAlert: 2,
      description: 'Anodized space-gray 14-inch aluminum notebook with verified 94% battery health, crisp IPS display, and clean thermal paste service.',
      descriptionKm: 'កុំព្យូទ័រយួរដៃ 14 អ៊ីញ តួអាលុយមីញ៉ូម សុខភាពថ្ម 94% អេក្រង់ច្បាស់ ត្រួតពិនិត្យរួចរាល់។',
      images: [IMG_LAPTOP],
      specifications: [
        { key: 'Memory', value: '16 GB Unified LPDDR5' },
        { key: 'Storage', value: '512 GB NVMe SSD' },
        { key: 'Battery Health', value: '94% (68 Cycles)' },
        { key: 'Display', value: '14" 2560×1600 IPS' },
      ],
      variations: [
        { id: 'v4a', label: '16GB / 512GB SSD', skuSuffix: '512', priceDelta: 0, stockQty: 4 },
      ],
      collections: ['featured', 'new_arrival', 'best_seller'] as const,
      createdAt: daysAgoIso(20),
      updatedAt: daysAgoIso(1),
    },
    {
      id: 'prod-5',
      name: 'Aero Knit Runner Sneakers',
      nameKm: 'ស្បែកជើងកីឡា Aero Knit Runner',
      sku: 'FTW-RN-005',
      brand: 'Stride Lab',
      categoryId: 'cat-footwear',
      condition: 'new' as const,
      status: 'available' as const,
      purchasePrice: 52,
      sellingPrice: 95,
      discountPrice: 79,
      stockQty: 11,
      lowStockAlert: 3,
      description: 'Unworn deadstock knit athletic runners in charcoal and off-white with subtle lime lace tabs. Complete with original box.',
      descriptionKm: 'ស្បែកជើងកីឡាថ្មី 100% ពណ៌ប្រផេះចាស់ ជាមួយប្រអប់ដើមពេញលេញ។',
      images: [IMG_SNEAKERS],
      specifications: [
        { key: 'Upper', value: 'Breathable Engineered Knit' },
        { key: 'Midsole', value: 'Dual-Density EVA Foam' },
        { key: 'Box Condition', value: 'Original Deadstock Box' },
      ],
      variations: [
        { id: 'v5a', label: 'EU 41', skuSuffix: '41', priceDelta: 0, stockQty: 3 },
        { id: 'v5b', label: 'EU 42', skuSuffix: '42', priceDelta: 0, stockQty: 4 },
        { id: 'v5c', label: 'EU 43', skuSuffix: '43', priceDelta: 0, stockQty: 4 },
      ],
      collections: ['new_arrival', 'special_offer', 'best_seller'] as const,
      createdAt: daysAgoIso(14),
      updatedAt: daysAgoIso(1),
    },
    {
      id: 'prod-6',
      name: 'Rangefinder Travel Camera Edition',
      nameKm: 'កាមេរ៉ា Rangefinder Travel',
      sku: 'CAM-RF-006',
      brand: 'OpticLab',
      categoryId: 'cat-cameras',
      condition: 'used' as const,
      status: 'out_of_stock' as const,
      purchasePrice: 540,
      sellingPrice: 780,
      discountPrice: null,
      stockQty: 0,
      lowStockAlert: 1,
      description: 'Collector-grade compact rangefinder style body. Currently sold out — restock inquiry available.',
      descriptionKm: 'កាមេរ៉ា Rangefinder គុណភាពខ្ពស់។ បច្ចុប្បន្នអស់ស្តុក។',
      images: [IMG_CAMERA],
      specifications: [
        { key: 'Body', value: 'Magnesium Alloy' },
        { key: 'Mount', value: 'Fixed 35mm Equivalent f/2' },
      ],
      variations: [],
      collections: ['new_arrival'] as const,
      createdAt: daysAgoIso(10),
      updatedAt: daysAgoIso(2),
    },
  ].map((p) => ({ ...p, collections: [...p.collections] }));

  const suppliers = [
    {
      id: 'sup-1',
      name: 'Tokyo Optics Direct',
      contactName: 'Kenji Sato',
      phone: '+81-3-5550-0142',
      email: 'orders@tokyo-optics.example',
      address: 'Shinjuku, Tokyo',
      createdAt: daysAgoIso(60),
    },
    {
      id: 'sup-2',
      name: 'Phnom Penh Tech Wholesale',
      contactName: 'Sokha Dara',
      phone: '+855 12 889 441',
      email: 'supply@pptech.example',
      address: 'St. 271, Phnom Penh',
      createdAt: daysAgoIso(50),
    },
  ];

  const purchases = [
    {
      id: 'pur-1',
      purchaseNumber: 'PO-1001',
      supplierId: 'sup-1',
      supplierName: 'Tokyo Optics Direct',
      items: [
        {
          productId: 'prod-1',
          productName: 'Compact Mirrorless Camera X2',
          sku: 'CAM-X2-001',
          quantity: 7,
          unitPurchaseCost: 465,
          landedUnitCost: 480,
          lineTotal: 3360,
        },
        {
          productId: 'prod-3',
          productName: 'Steel Chronograph 40mm',
          sku: 'WTC-CH-003',
          quantity: 4,
          unitPurchaseCost: 198,
          landedUnitCost: 210,
          lineTotal: 840,
        },
      ],
      subtotalCost: 4047,
      shippingCost: 118,
      otherCost: 35,
      totalCost: 4200,
      currency: 'USD' as const,
      exchangeRate: 4100,
      paymentStatus: 'paid' as const,
      status: 'confirmed' as const,
      purchaseDate: daysAgoDate(38),
      notes: 'Inspected batch A import.',
      actorId: 'system-seed',
      actorName: 'Initial Ledger',
      createdAt: daysAgoIso(38),
    },
    {
      id: 'pur-2',
      purchaseNumber: 'PO-1002',
      supplierId: 'sup-2',
      supplierName: 'Phnom Penh Tech Wholesale',
      items: [
        {
          productId: 'prod-2',
          productName: 'Studio Wireless Headphones Pro',
          sku: 'AUD-HP-002',
          quantity: 11,
          unitPurchaseCost: 130,
          landedUnitCost: 135,
          lineTotal: 1485,
        },
        {
          productId: 'prod-4',
          productName: 'Ultrabook 14 Aluminum (16GB / 512GB)',
          sku: 'LAP-UB-004',
          quantity: 6,
          unitPurchaseCost: 625,
          landedUnitCost: 640,
          lineTotal: 3840,
        },
        {
          productId: 'prod-5',
          productName: 'Aero Knit Runner Sneakers',
          sku: 'FTW-RN-005',
          quantity: 15,
          unitPurchaseCost: 49,
          landedUnitCost: 52,
          lineTotal: 780,
        },
      ],
      subtotalCost: 5915,
      shippingCost: 135,
      otherCost: 55,
      totalCost: 6105,
      currency: 'USD' as const,
      exchangeRate: 4100,
      paymentStatus: 'paid' as const,
      status: 'confirmed' as const,
      purchaseDate: daysAgoDate(26),
      notes: 'Refurbished audio/laptop stock & deadstock runners.',
      actorId: 'system-seed',
      actorName: 'Initial Ledger',
      createdAt: daysAgoIso(26),
    },
  ];

  const orders = [
    {
      id: 'ord-1',
      orderNumber: 'ORD-1001',
      customerName: 'Sophea Chan',
      customerPhone: '012 345 678',
      customerEmail: 'sophea@example.com',
      deliveryAddress: 'BKK1, Chamkarmon, Phnom Penh',
      items: [
        {
          productId: 'prod-1',
          productName: 'Compact Mirrorless Camera X2',
          sku: 'CAM-X2-001',
          quantity: 1,
          unitPrice: 649,
          unitCost: 480,
          lineTotal: 649,
          lineCogs: 480,
          image: IMG_CAMERA,
        },
      ],
      subtotal: 649,
      discountAmount: 0,
      taxAmount: 0,
      deliveryFee: 0,
      totalAmount: 649,
      totalCogs: 480,
      currency: 'USD' as const,
      exchangeRate: 4100,
      paymentMethod: 'bank_transfer' as const,
      paymentStatus: 'paid' as const,
      paymentReference: 'TXN-884210',
      status: 'completed' as const,
      stockDeducted: true,
      createdAt: daysAgoIso(22),
      completedAt: daysAgoIso(21),
      updatedAt: daysAgoIso(21),
    },
    {
      id: 'ord-2',
      orderNumber: 'ORD-1002',
      customerName: 'David Sok',
      customerPhone: '098 765 432',
      customerEmail: 'david@example.com',
      deliveryAddress: 'Toul Kork, Phnom Penh',
      items: [
        {
          productId: 'prod-4',
          productName: 'Ultrabook 14 Aluminum (16GB / 512GB)',
          sku: 'LAP-UB-004',
          quantity: 1,
          unitPrice: 890,
          unitCost: 640,
          lineTotal: 890,
          lineCogs: 640,
          image: IMG_LAPTOP,
        },
        {
          productId: 'prod-2',
          productName: 'Studio Wireless Headphones Pro',
          sku: 'AUD-HP-002',
          quantity: 1,
          unitPrice: 229,
          unitCost: 135,
          lineTotal: 229,
          lineCogs: 135,
          image: IMG_HEADPHONES,
        },
      ],
      subtotal: 1119,
      discountAmount: 29,
      taxAmount: 0,
      deliveryFee: 0,
      totalAmount: 1090,
      totalCogs: 775,
      currency: 'USD' as const,
      exchangeRate: 4100,
      paymentMethod: 'bank_transfer' as const,
      paymentStatus: 'paid' as const,
      paymentReference: 'TXN-901244',
      status: 'completed' as const,
      stockDeducted: true,
      createdAt: daysAgoIso(14),
      completedAt: daysAgoIso(13),
      updatedAt: daysAgoIso(13),
    },
    {
      id: 'ord-3',
      orderNumber: 'ORD-1003',
      customerName: 'Bopha Kim',
      customerPhone: '077 221 904',
      customerEmail: 'bopha@example.com',
      deliveryAddress: 'Daun Penh, Phnom Penh',
      items: [
        {
          productId: 'prod-3',
          productName: 'Steel Chronograph 40mm',
          sku: 'WTC-CH-003',
          quantity: 2,
          unitPrice: 315,
          unitCost: 210,
          lineTotal: 630,
          lineCogs: 420,
          image: IMG_WATCH,
        },
      ],
      subtotal: 630,
      discountAmount: 0,
      taxAmount: 0,
      deliveryFee: 0,
      totalAmount: 630,
      totalCogs: 420,
      currency: 'USD' as const,
      exchangeRate: 4100,
      paymentMethod: 'cash_on_delivery' as const,
      paymentStatus: 'paid' as const,
      status: 'completed' as const,
      stockDeducted: true,
      createdAt: daysAgoIso(8),
      completedAt: daysAgoIso(7),
      updatedAt: daysAgoIso(7),
    },
    {
      id: 'ord-4',
      orderNumber: 'ORD-1004',
      customerName: 'Rithy Pich',
      customerPhone: '015 661 320',
      customerEmail: 'rithy@example.com',
      deliveryAddress: 'Sen Sok, Phnom Penh',
      items: [
        {
          productId: 'prod-5',
          productName: 'Aero Knit Runner Sneakers',
          sku: 'FTW-RN-005',
          quantity: 3,
          unitPrice: 79,
          unitCost: 52,
          lineTotal: 237,
          lineCogs: 156,
          image: IMG_SNEAKERS,
        },
        {
          productId: 'prod-2',
          productName: 'Studio Wireless Headphones Pro',
          sku: 'AUD-HP-002',
          quantity: 2,
          unitPrice: 229,
          unitCost: 135,
          lineTotal: 458,
          lineCogs: 270,
          image: IMG_HEADPHONES,
        },
      ],
      subtotal: 695,
      discountAmount: 0,
      taxAmount: 0,
      deliveryFee: 0,
      totalAmount: 695,
      totalCogs: 426,
      currency: 'USD' as const,
      exchangeRate: 4100,
      paymentMethod: 'cash_on_delivery' as const,
      paymentStatus: 'paid' as const,
      status: 'completed' as const,
      stockDeducted: true,
      createdAt: daysAgoIso(3),
      completedAt: daysAgoIso(2),
      updatedAt: daysAgoIso(2),
    },
    {
      id: 'ord-5',
      orderNumber: 'ORD-1005',
      customerName: 'Nary Meas',
      customerPhone: '093 418 770',
      customerEmail: 'nary@example.com',
      deliveryAddress: 'Chbar Ampov, Phnom Penh',
      items: [
        {
          productId: 'prod-1',
          productName: 'Compact Mirrorless Camera X2',
          sku: 'CAM-X2-001',
          quantity: 1,
          unitPrice: 649,
          unitCost: 480,
          lineTotal: 649,
          lineCogs: 480,
          image: IMG_CAMERA,
        },
        {
          productId: 'prod-4',
          productName: 'Ultrabook 14 Aluminum (16GB / 512GB)',
          sku: 'LAP-UB-004',
          quantity: 1,
          unitPrice: 890,
          unitCost: 640,
          lineTotal: 890,
          lineCogs: 640,
          image: IMG_LAPTOP,
        },
      ],
      subtotal: 1539,
      discountAmount: 39,
      taxAmount: 0,
      deliveryFee: 0,
      totalAmount: 1500,
      totalCogs: 1120,
      currency: 'USD' as const,
      exchangeRate: 4100,
      paymentMethod: 'bank_transfer' as const,
      paymentStatus: 'paid' as const,
      paymentReference: 'TXN-945011',
      status: 'completed' as const,
      stockDeducted: true,
      createdAt: daysAgoIso(1),
      completedAt: daysAgoIso(1),
      updatedAt: daysAgoIso(1),
    },
    {
      id: 'ord-6',
      orderNumber: 'ORD-1006',
      customerName: 'Vannak Lim',
      customerPhone: '011 504 221',
      deliveryAddress: 'Siem Reap Center',
      items: [
        {
          productId: 'prod-5',
          productName: 'Aero Knit Runner Sneakers',
          sku: 'FTW-RN-005',
          variationLabel: 'EU 42',
          quantity: 1,
          unitPrice: 79,
          unitCost: 52,
          lineTotal: 79,
          lineCogs: 52,
          image: IMG_SNEAKERS,
        },
      ],
      subtotal: 79,
      discountAmount: 0,
      taxAmount: 0,
      deliveryFee: 3.5,
      totalAmount: 82.5,
      totalCogs: 52,
      currency: 'USD' as const,
      exchangeRate: 4100,
      paymentMethod: 'cash_on_delivery' as const,
      paymentStatus: 'unpaid' as const,
      status: 'pending' as const,
      stockDeducted: false,
      createdAt: daysAgoIso(0),
      updatedAt: daysAgoIso(0),
    },
  ];

  const capitalTransactions = [
    {
      id: 'cap-1',
      type: 'initial_capital' as const,
      amount: 12000,
      originalAmount: 12000,
      currency: 'USD' as const,
      exchangeRate: 4100,
      date: daysAgoDate(45),
      description: 'Initial business launch capital deposit',
      reference: 'CAP-1001',
      investorName: 'Primary Owner',
      status: 'active' as const,
      actorId: 'system-seed',
      actorName: 'Initial Ledger',
      createdAt: daysAgoIso(45),
    },
    {
      id: 'cap-2',
      type: 'partner_investment' as const,
      amount: 3500,
      originalAmount: 3500,
      currency: 'USD' as const,
      exchangeRate: 4100,
      date: daysAgoDate(20),
      description: 'Inventory expansion partner contribution',
      reference: 'CAP-1002',
      investorName: 'Operations Partner',
      status: 'active' as const,
      actorId: 'system-seed',
      actorName: 'Initial Ledger',
      createdAt: daysAgoIso(20),
    },
    {
      id: 'cap-3',
      type: 'capital_withdrawal' as const,
      amount: 600,
      originalAmount: 600,
      currency: 'USD' as const,
      exchangeRate: 4100,
      date: daysAgoDate(5),
      description: 'Owner personal draw',
      reference: 'CAP-1003',
      investorName: 'Primary Owner',
      status: 'active' as const,
      actorId: 'system-seed',
      actorName: 'Initial Ledger',
      createdAt: daysAgoIso(5),
    },
  ];

  const expenses = [
    {
      id: 'exp-1',
      name: 'Showroom Monthly Rent',
      amount: 320,
      originalAmount: 320,
      currency: 'USD' as const,
      exchangeRate: 4100,
      category: 'rent' as const,
      paymentMethod: 'bank_transfer' as const,
      date: daysAgoDate(28),
      description: 'Current month storage & pickup room rent',
      status: 'active' as const,
      actorId: 'system-seed',
      actorName: 'Initial Ledger',
      createdAt: daysAgoIso(28),
    },
    {
      id: 'exp-2',
      name: 'Social Media Boost Campaigns',
      amount: 145,
      originalAmount: 145,
      currency: 'USD' as const,
      exchangeRate: 4100,
      category: 'advertising' as const,
      paymentMethod: 'card' as const,
      date: daysAgoDate(15),
      description: 'Targeted product launch ads',
      status: 'active' as const,
      actorId: 'system-seed',
      actorName: 'Initial Ledger',
      createdAt: daysAgoIso(15),
    },
    {
      id: 'exp-3',
      name: 'Protective Boxes & Bubble Wrap',
      amount: 48,
      originalAmount: 48,
      currency: 'USD' as const,
      exchangeRate: 4100,
      category: 'packaging' as const,
      paymentMethod: 'cash' as const,
      date: daysAgoDate(10),
      description: 'Camera & laptop shipping protection supplies',
      status: 'active' as const,
      actorId: 'system-seed',
      actorName: 'Initial Ledger',
      createdAt: daysAgoIso(10),
    },
    {
      id: 'exp-4',
      name: 'Electricity & High-Speed Internet',
      amount: 67,
      originalAmount: 67,
      currency: 'USD' as const,
      exchangeRate: 4100,
      category: 'electricity' as const,
      paymentMethod: 'mobile_pay' as const,
      date: daysAgoDate(4),
      description: 'Monthly office utilities',
      status: 'active' as const,
      actorId: 'system-seed',
      actorName: 'Initial Ledger',
      createdAt: daysAgoIso(4),
    },
    {
      id: 'exp-5',
      name: 'Local Courier Dispatch Fees',
      amount: 34,
      originalAmount: 34,
      currency: 'USD' as const,
      exchangeRate: 4100,
      category: 'delivery' as const,
      paymentMethod: 'cash' as const,
      date: daysAgoDate(2),
      description: 'Same-day Phnom Penh delivery riders',
      status: 'active' as const,
      actorId: 'system-seed',
      actorName: 'Initial Ledger',
      createdAt: daysAgoIso(2),
    },
  ];

  const stockMovements = [
    {
      id: 'sm-1',
      productId: 'prod-1',
      productName: 'Compact Mirrorless Camera X2',
      sku: 'CAM-X2-001',
      type: 'purchase_in' as const,
      previousQty: 0,
      newQty: 7,
      quantityDelta: 7,
      unitCost: 480,
      totalValue: 3360,
      reason: 'Purchase PO-1001 confirmed',
      referenceId: 'pur-1',
      actorId: 'system-seed',
      actorName: 'Initial Ledger',
      createdAt: daysAgoIso(38),
    },
    {
      id: 'sm-2',
      productId: 'prod-2',
      productName: 'Studio Wireless Headphones Pro',
      sku: 'AUD-HP-002',
      type: 'purchase_in' as const,
      previousQty: 0,
      newQty: 11,
      quantityDelta: 11,
      unitCost: 135,
      totalValue: 1485,
      reason: 'Purchase PO-1002 confirmed',
      referenceId: 'pur-2',
      actorId: 'system-seed',
      actorName: 'Initial Ledger',
      createdAt: daysAgoIso(26),
    },
    {
      id: 'sm-3',
      productId: 'prod-5',
      productName: 'Aero Knit Runner Sneakers',
      sku: 'FTW-RN-005',
      type: 'damaged' as const,
      previousQty: 15,
      newQty: 14,
      quantityDelta: -1,
      unitCost: 52,
      totalValue: -52,
      reason: 'Water damaged shoe box during transit',
      actorId: 'system-seed',
      actorName: 'Initial Ledger',
      createdAt: daysAgoIso(11),
    },
    {
      id: 'sm-4',
      productId: 'prod-1',
      productName: 'Compact Mirrorless Camera X2',
      sku: 'CAM-X2-001',
      type: 'sale_out' as const,
      previousQty: 7,
      newQty: 6,
      quantityDelta: -1,
      unitCost: 480,
      totalValue: -480,
      reason: 'Order ORD-1001 completed',
      referenceId: 'ord-1',
      actorId: 'system-seed',
      actorName: 'Initial Ledger',
      createdAt: daysAgoIso(21),
    },
    {
      id: 'sm-5',
      productId: 'prod-4',
      productName: 'Ultrabook 14 Aluminum (16GB / 512GB)',
      sku: 'LAP-UB-004',
      type: 'sale_out' as const,
      previousQty: 6,
      newQty: 5,
      quantityDelta: -1,
      unitCost: 640,
      totalValue: -640,
      reason: 'Order ORD-1002 completed',
      referenceId: 'ord-2',
      actorId: 'system-seed',
      actorName: 'Initial Ledger',
      createdAt: daysAgoIso(13),
    },
  ];

  const financialTransactions = [
    {
      id: 'ft-1',
      type: 'capital_in' as const,
      amount: 12000,
      signedAmount: 12000,
      currency: 'USD' as const,
      exchangeRate: 4100,
      referenceType: 'capital' as const,
      referenceId: 'cap-1',
      description: 'Initial business launch capital deposit',
      date: daysAgoDate(45),
      actorId: 'system-seed',
      actorName: 'Initial Ledger',
      createdAt: daysAgoIso(45),
    },
    {
      id: 'ft-2',
      type: 'purchase' as const,
      amount: 4200,
      signedAmount: -4200,
      currency: 'USD' as const,
      exchangeRate: 4100,
      referenceType: 'purchase' as const,
      referenceId: 'pur-1',
      description: 'Purchase PO-1001 (Tokyo Optics Direct)',
      date: daysAgoDate(38),
      actorId: 'system-seed',
      actorName: 'Initial Ledger',
      createdAt: daysAgoIso(38),
    },
    {
      id: 'ft-3',
      type: 'purchase' as const,
      amount: 6105,
      signedAmount: -6105,
      currency: 'USD' as const,
      exchangeRate: 4100,
      referenceType: 'purchase' as const,
      referenceId: 'pur-2',
      description: 'Purchase PO-1002 (Phnom Penh Tech Wholesale)',
      date: daysAgoDate(26),
      actorId: 'system-seed',
      actorName: 'Initial Ledger',
      createdAt: daysAgoIso(26),
    },
    {
      id: 'ft-4',
      type: 'capital_in' as const,
      amount: 3500,
      signedAmount: 3500,
      currency: 'USD' as const,
      exchangeRate: 4100,
      referenceType: 'capital' as const,
      referenceId: 'cap-2',
      description: 'Inventory expansion partner contribution',
      date: daysAgoDate(20),
      actorId: 'system-seed',
      actorName: 'Initial Ledger',
      createdAt: daysAgoIso(20),
    },
    {
      id: 'ft-5',
      type: 'sale_revenue' as const,
      amount: 649,
      signedAmount: 649,
      currency: 'USD' as const,
      exchangeRate: 4100,
      referenceType: 'order' as const,
      referenceId: 'ord-1',
      description: 'Order ORD-1001 completed',
      date: daysAgoDate(21),
      actorId: 'system-seed',
      actorName: 'Initial Ledger',
      createdAt: daysAgoIso(21),
    },
    {
      id: 'ft-6',
      type: 'sale_cogs' as const,
      amount: 480,
      signedAmount: -480,
      currency: 'USD' as const,
      exchangeRate: 4100,
      referenceType: 'order' as const,
      referenceId: 'ord-1',
      description: 'COGS for ORD-1001',
      date: daysAgoDate(21),
      actorId: 'system-seed',
      actorName: 'Initial Ledger',
      createdAt: daysAgoIso(21),
    },
    {
      id: 'ft-7',
      type: 'sale_revenue' as const,
      amount: 1090,
      signedAmount: 1090,
      currency: 'USD' as const,
      exchangeRate: 4100,
      referenceType: 'order' as const,
      referenceId: 'ord-2',
      description: 'Order ORD-1002 completed',
      date: daysAgoDate(13),
      actorId: 'system-seed',
      actorName: 'Initial Ledger',
      createdAt: daysAgoIso(13),
    },
    {
      id: 'ft-8',
      type: 'sale_revenue' as const,
      amount: 630,
      signedAmount: 630,
      currency: 'USD' as const,
      exchangeRate: 4100,
      referenceType: 'order' as const,
      referenceId: 'ord-3',
      description: 'Order ORD-1003 completed',
      date: daysAgoDate(7),
      actorId: 'system-seed',
      actorName: 'Initial Ledger',
      createdAt: daysAgoIso(7),
    },
    {
      id: 'ft-9',
      type: 'capital_out' as const,
      amount: 600,
      signedAmount: -600,
      currency: 'USD' as const,
      exchangeRate: 4100,
      referenceType: 'capital' as const,
      referenceId: 'cap-3',
      description: 'Owner personal draw',
      date: daysAgoDate(5),
      actorId: 'system-seed',
      actorName: 'Initial Ledger',
      createdAt: daysAgoIso(5),
    },
    {
      id: 'ft-10',
      type: 'sale_revenue' as const,
      amount: 695,
      signedAmount: 695,
      currency: 'USD' as const,
      exchangeRate: 4100,
      referenceType: 'order' as const,
      referenceId: 'ord-4',
      description: 'Order ORD-1004 completed',
      date: daysAgoDate(2),
      actorId: 'system-seed',
      actorName: 'Initial Ledger',
      createdAt: daysAgoIso(2),
    },
    {
      id: 'ft-11',
      type: 'sale_revenue' as const,
      amount: 1500,
      signedAmount: 1500,
      currency: 'USD' as const,
      exchangeRate: 4100,
      referenceType: 'order' as const,
      referenceId: 'ord-5',
      description: 'Order ORD-1005 completed',
      date: daysAgoDate(1),
      actorId: 'system-seed',
      actorName: 'Initial Ledger',
      createdAt: daysAgoIso(1),
    },
  ];

  return {
    users: [],
    sessions: [],
    categories,
    products,
    stockMovements,
    suppliers,
    purchases,
    orders,
    capitalTransactions,
    expenses,
    workingCapital: {
      cashOnHand: 1850,
      bankBalance: 6095,
      accountsReceivable: 320,
      accountsPayable: 640,
      shortTermLiabilities: 410,
      reservedForExpenses: 950,
      updatedAt: now,
      updatedBy: 'Initial Ledger',
    },
    financialTransactions,
    activityLogs: [
      {
        id: 'log-1',
        actorId: 'system-seed',
        actorName: 'System Seed',
        actorRole: 'super_admin',
        action: 'ledger.initialized',
        entityType: 'system',
        entityId: 'store',
        newValue: 'Initial resale catalog and accounting ledger seeded.',
        ipAddress: '127.0.0.1',
        createdAt: daysAgoIso(45),
      },
    ],
    settings: {
      businessNameEn: 'Store Name',
      businessNameKm: 'ឈ្មោះហាង',
      taglineEn: 'Curated Resale Goods',
      taglineKm: 'ទំនិញជ្រើសរើសគុណភាពខ្ពស់',
      logoUrl: '',
      faviconUrl: '',
      descriptionEn: 'Temporary brand profile. Edit business name, logo, contact information, currency rate, and payment methods directly in Admin Settings.',
      descriptionKm: 'ឈ្មោះ និងនិមិត្តសញ្ញាបណ្តោះអាសន្ន។ អាចកែប្រែព័ត៌មានហាង អត្រាប្តូរប្រាក់ និងការទូទាត់ផ្ទាល់នៅក្នុងការកំណត់។',
      phone: '+855 12 000 000',
      email: 'hello@store-placeholder.example',
      address: 'Phnom Penh, Cambodia',
      socialLinks: {
        facebook: 'https://facebook.com',
        telegram: 'https://t.me',
        instagram: 'https://instagram.com',
        tiktok: 'https://tiktok.com',
      },
      defaultCurrency: 'USD',
      exchangeRateKhr: 4100,
      taxEnabled: false,
      taxRatePercent: 10,
      deliveryFeeUsd: 3.5,
      freeDeliveryThresholdUsd: 150,
      lowStockThreshold: 2,
      invoicePrefix: 'ORD',
      receiptFooterEn: 'Thank you for shopping with us. Keep this receipt for inspection warranty.',
      receiptFooterKm: 'សូមអរគុណសម្រាប់ការគាំទ្រ។ សូមរក្សាវិក្កយបត្រនេះសម្រាប់ការធានា។',
      defaultLanguage: 'en',
      defaultTheme: 'dark',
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
          accountInfo: 'Account Name: Placeholder Store | Account #: 000-123-456',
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
      orderSeq: 1006,
      purchaseSeq: 1002,
      capitalSeq: 1003,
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
