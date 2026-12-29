export type Language = 'en' | 'km';
export type ThemeMode = 'dark' | 'light';
export type CurrencyCode = 'USD' | 'KHR';

export type UserRole =
  | 'super_admin'
  | 'admin'
  | 'inventory_manager'
  | 'sales_staff'
  | 'accountant'
  | 'customer';

export type PermissionKey =
  | 'dashboard.view'
  | 'products.manage'
  | 'categories.manage'
  | 'inventory.manage'
  | 'purchases.manage'
  | 'orders.manage'
  | 'customers.view'
  | 'capital.manage'
  | 'working_capital.manage'
  | 'expenses.manage'
  | 'reports.financial'
  | 'reports.inventory'
  | 'users.manage'
  | 'activity_logs.view'
  | 'settings.manage';

export type ProductCondition = 'new' | 'used' | 'refurbished';
export type ProductStatus = 'available' | 'out_of_stock' | 'hidden';
export type ProductCollectionTag = 'featured' | 'new_arrival' | 'best_seller' | 'special_offer';

export interface ProductVariation {
  id: string;
  label: string;
  skuSuffix?: string;
  priceDelta?: number;
  stockQty?: number;
}

export interface ProductSpec {
  key: string;
  value: string;
}

export interface Category {
  id: string;
  nameEn: string;
  nameKm: string;
  slug: string;
  description: string;
  sortOrder: number;
  createdAt: string;
}

export interface Product {
  id: string;
  name: string;
  nameKm?: string;
  sku: string;
  brand: string;
  categoryId: string;
  condition: ProductCondition;
  status: ProductStatus;
  purchasePrice: number; // Weighted average cost in USD
  sellingPrice: number; // Regular selling price in USD
  discountPrice?: number | null; // Optional promo price in USD
  stockQty: number;
  lowStockAlert: number;
  description: string;
  descriptionKm?: string;
  images: string[];
  specifications: ProductSpec[];
  variations: ProductVariation[];
  collections: ProductCollectionTag[];
  createdAt: string;
  updatedAt: string;
}

export type StockMovementType =
  | 'initial'
  | 'purchase_in'
  | 'manual_add'
  | 'manual_remove'
  | 'manual_set'
  | 'sale_out'
  | 'return_in'
  | 'damaged'
  | 'lost'
  | 'transfer'
  | 'reversal';

export interface StockMovement {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  type: StockMovementType;
  previousQty: number;
  newQty: number;
  quantityDelta: number;
  unitCost: number;
  totalValue: number;
  location?: string;
  reason: string;
  referenceId?: string;
  actorId: string;
  actorName: string;
  createdAt: string;
}

export interface Supplier {
  id: string;
  name: string;
  contactName: string;
  phone: string;
  email: string;
  address: string;
  createdAt: string;
}

export type PurchaseStatus = 'draft' | 'confirmed' | 'reversed';
export type PaymentStatus = 'unpaid' | 'partial' | 'paid';

export interface PurchaseItem {
  productId: string;
  productName: string;
  sku: string;
  quantity: number;
  unitPurchaseCost: number;
  landedUnitCost: number;
  lineTotal: number;
}

export interface Purchase {
  id: string;
  purchaseNumber: string;
  supplierId: string;
  supplierName: string;
  items: PurchaseItem[];
  subtotalCost: number;
  shippingCost: number;
  otherCost: number;
  totalCost: number;
  currency: CurrencyCode;
  exchangeRate: number;
  paymentStatus: PaymentStatus;
  status: PurchaseStatus;
  purchaseDate: string;
  invoiceAttachment?: string;
  notes?: string;
  actorId: string;
  actorName: string;
  reversedAt?: string;
  reversalReason?: string;
  createdAt: string;
}

export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'shipped'
  | 'completed'
  | 'cancelled'
  | 'returned';

export type PaymentMethod = 'cash_on_delivery' | 'bank_transfer' | 'manual_confirmation';

export interface OrderItem {
  productId: string;
  productName: string;
  sku: string;
  variationLabel?: string;
  quantity: number;
  unitPrice: number;
  unitCost: number; // Snapshot WAC cost at time of completion/order
  lineTotal: number;
  lineCogs: number;
  image?: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  customerId?: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  deliveryAddress: string;
  deliveryNote?: string;
  items: OrderItem[];
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  deliveryFee: number;
  totalAmount: number;
  totalCogs: number;
  currency: CurrencyCode;
  exchangeRate: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paymentReference?: string;
  paymentProofUrl?: string;
  status: OrderStatus;
  stockDeducted: boolean;
  returnRestock?: boolean;
  returnReason?: string;
  createdAt: string;
  completedAt?: string;
  updatedAt: string;
}

export type CapitalTransactionType =
  | 'initial_capital'
  | 'owner_investment'
  | 'additional_capital'
  | 'partner_investment'
  | 'capital_withdrawal';

export interface CapitalTransaction {
  id: string;
  type: CapitalTransactionType;
  amount: number; // Stored in USD base
  originalAmount: number;
  currency: CurrencyCode;
  exchangeRate: number;
  date: string;
  description: string;
  reference: string;
  investorName?: string;
  status: 'active' | 'reversed';
  reversedAt?: string;
  reversalReason?: string;
  actorId: string;
  actorName: string;
  createdAt: string;
}

export type ExpenseCategory =
  | 'product_purchasing'
  | 'shipping'
  | 'delivery'
  | 'packaging'
  | 'advertising'
  | 'marketing'
  | 'employee_salaries'
  | 'rent'
  | 'electricity'
  | 'internet'
  | 'equipment'
  | 'maintenance'
  | 'other';

export type ExpensePaymentMethod = 'cash' | 'bank_transfer' | 'card' | 'mobile_pay';

export interface Expense {
  id: string;
  name: string;
  amount: number; // Base USD
  originalAmount: number;
  currency: CurrencyCode;
  exchangeRate: number;
  category: ExpenseCategory;
  paymentMethod: ExpensePaymentMethod;
  date: string;
  description: string;
  receiptUrl?: string;
  status: 'active' | 'reversed';
  reversedAt?: string;
  reversalReason?: string;
  actorId: string;
  actorName: string;
  createdAt: string;
}

export interface WorkingCapitalSnapshot {
  cashOnHand: number;
  bankBalance: number;
  accountsReceivable: number;
  accountsPayable: number;
  shortTermLiabilities: number;
  reservedForExpenses: number;
  updatedAt: string;
  updatedBy: string;
}

export type FinancialEntryType =
  | 'sale_revenue'
  | 'sale_cogs'
  | 'sale_return_revenue'
  | 'sale_return_cogs'
  | 'expense'
  | 'expense_reversal'
  | 'purchase'
  | 'purchase_reversal'
  | 'capital_in'
  | 'capital_out'
  | 'capital_reversal';

export interface FinancialTransaction {
  id: string;
  type: FinancialEntryType;
  amount: number; // Positive USD magnitude
  signedAmount: number; // Cash/equity direction hint
  currency: CurrencyCode;
  exchangeRate: number;
  referenceType: 'order' | 'expense' | 'purchase' | 'capital';
  referenceId: string;
  description: string;
  date: string;
  actorId: string;
  actorName: string;
  createdAt: string;
}

export interface ActivityLog {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  entityType: string;
  entityId: string;
  previousValue?: string | null;
  newValue?: string | null;
  ipAddress: string;
  createdAt: string;
}

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  phone?: string;
  defaultAddress?: string;
  role: UserRole;
  permissions: PermissionKey[];
  preferredLanguage: Language;
  active: boolean;
  createdAt: string;
}

export interface PaymentMethodConfig {
  enabled: boolean;
  labelEn: string;
  labelKm: string;
  instructionsEn: string;
  instructionsKm: string;
  accountInfo?: string;
}

export interface BusinessSettings {
  businessNameEn: string;
  businessNameKm: string;
  taglineEn: string;
  taglineKm: string;
  logoUrl: string; // Empty means temporary geometric placeholder
  faviconUrl: string;
  descriptionEn: string;
  descriptionKm: string;
  phone: string;
  email: string;
  address: string;
  socialLinks: {
    facebook: string;
    telegram: string;
    instagram: string;
    tiktok: string;
  };
  defaultCurrency: CurrencyCode;
  exchangeRateKhr: number; // KHR per 1 USD (e.g., 4100)
  taxEnabled: boolean;
  taxRatePercent: number;
  deliveryFeeUsd: number;
  freeDeliveryThresholdUsd: number;
  lowStockThreshold: number;
  invoicePrefix: string;
  receiptFooterEn: string;
  receiptFooterKm: string;
  defaultLanguage: Language;
  defaultTheme: ThemeMode;
  paymentMethods: {
    cash_on_delivery: PaymentMethodConfig;
    bank_transfer: PaymentMethodConfig;
    manual_confirmation: PaymentMethodConfig;
  };
  updatedAt: string;
}

export interface StorefrontCatalogPayload {
  settings: BusinessSettings;
  categories: Category[];
  products: Product[];
}

export interface DatabaseState {
  users: (PublicUser & { passwordHash: string })[];
  sessions: { tokenHash: string; userId: string; createdAt: string; expiresAt: string }[];
  categories: Category[];
  products: Product[];
  stockMovements: StockMovement[];
  suppliers: Supplier[];
  purchases: Purchase[];
  orders: Order[];
  capitalTransactions: CapitalTransaction[];
  expenses: Expense[];
  workingCapital: WorkingCapitalSnapshot;
  financialTransactions: FinancialTransaction[];
  activityLogs: ActivityLog[];
  settings: BusinessSettings;
  adminClaimed: boolean;
  counters: {
    orderSeq: number;
    purchaseSeq: number;
    capitalSeq: number;
  };
}
