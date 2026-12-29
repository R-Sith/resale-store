import type {
  ActivityLog,
  BusinessSettings,
  CapitalTransaction,
  Category,
  Expense,
  FinancialTransaction,
  Order,
  Product,
  PublicUser,
  Purchase,
  StockMovement,
  Supplier,
  WorkingCapitalSnapshot,
} from '../../shared/types';
import type {
  CapitalSummary,
  FinancialSummary,
  InventoryValuation,
  WorkingCapitalMetrics,
} from '../../shared/accounting';

export interface CustomerSummary {
  key: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  orderCount: number;
  totalSpent: number;
  lastOrderDate: string;
}

export interface AdminBootstrapData {
  settings: BusinessSettings;
  categories: Category[];
  products: Product[];
  stockMovements: StockMovement[];
  suppliers: Supplier[];
  purchases: Purchase[];
  orders: Order[];
  customers: CustomerSummary[];
  capitalTransactions: CapitalTransaction[];
  expenses: Expense[];
  workingCapital: WorkingCapitalSnapshot | null;
  financialTransactions: FinancialTransaction[];
  users: PublicUser[];
  activityLogs: ActivityLog[];
  summary: {
    financial: FinancialSummary;
    inventory: InventoryValuation;
    capital: CapitalSummary | null;
    workingCapital: WorkingCapitalMetrics | null;
    totalCustomers: number;
  };
  storageStatus?: {
    d1Connected: boolean;
    kvConnected: boolean;
    r2Connected: boolean;
  };
}

export type AdminTabId =
  | 'dashboard'
  | 'products'
  | 'categories'
  | 'inventory'
  | 'orders'
  | 'customers'
  | 'purchases'
  | 'capital'
  | 'working_capital'
  | 'expenses'
  | 'reports'
  | 'users'
  | 'activity_logs'
  | 'settings';
