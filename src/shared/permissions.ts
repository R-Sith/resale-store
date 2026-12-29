import type { PermissionKey, PublicUser, UserRole } from './types';

export const ALL_PERMISSIONS: PermissionKey[] = [
  'dashboard.view',
  'products.manage',
  'categories.manage',
  'inventory.manage',
  'purchases.manage',
  'orders.manage',
  'customers.view',
  'capital.manage',
  'working_capital.manage',
  'expenses.manage',
  'reports.financial',
  'reports.inventory',
  'users.manage',
  'activity_logs.view',
  'settings.manage',
];

export const ROLE_DEFAULT_PERMISSIONS: Record<UserRole, PermissionKey[]> = {
  super_admin: [...ALL_PERMISSIONS],
  admin: [
    'dashboard.view',
    'products.manage',
    'categories.manage',
    'inventory.manage',
    'purchases.manage',
    'orders.manage',
    'customers.view',
    'capital.manage',
    'working_capital.manage',
    'expenses.manage',
    'reports.financial',
    'reports.inventory',
    'activity_logs.view',
  ],
  inventory_manager: [
    'dashboard.view',
    'products.manage',
    'categories.manage',
    'inventory.manage',
    'purchases.manage',
    'reports.inventory',
  ],
  sales_staff: [
    'dashboard.view',
    'orders.manage',
    'customers.view',
  ],
  accountant: [
    'dashboard.view',
    'capital.manage',
    'working_capital.manage',
    'expenses.manage',
    'reports.financial',
    'reports.inventory',
  ],
  customer: [],
};

export const STAFF_ROLES: UserRole[] = [
  'super_admin',
  'admin',
  'inventory_manager',
  'sales_staff',
  'accountant',
];

export function isStaffRole(role: UserRole): boolean {
  return role !== 'customer';
}

export function hasPermission(
  user: Pick<PublicUser, 'role' | 'permissions'> | null | undefined,
  permission: PermissionKey,
): boolean {
  if (!user) return false;
  if (user.role === 'super_admin') return true;
  return user.permissions.includes(permission);
}

export function canAccessAdmin(
  user: Pick<PublicUser, 'role' | 'permissions'> | null | undefined,
): boolean {
  if (!user) return false;
  return isStaffRole(user.role);
}
