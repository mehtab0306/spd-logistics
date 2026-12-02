/**
 * SPD Logistics — Granular Employee Roles & Module Permissions System
 */

export type PermissionKey =
  | 'dashboard'
  | 'bilty_view'
  | 'bilty_create'
  | 'bilty_edit'
  | 'invoices'
  | 'tax_reports'
  | 'challan'
  | 'challan_in_transit'
  | 'arrivals'
  | 'delivery'
  | 'vehicles'
  | 'market_vehicles'
  | 'drivers'
  | 'customers'
  | 'brokers'
  | 'cash_books'
  | 'accounts_ledger'
  | 'receivables_payables'
  | 'reports'
  | 'tracking'
  | 'marketing'
  | 'users_manage'
  | 'settings_manage'
  | 'allow_delete';

export interface PermissionDefinition {
  key: PermissionKey;
  label: string;
  group: 'Operations' | 'Dispatch & Fleet' | 'Accounting & Tax' | 'Administration';
  description: string;
}

export const ALL_PERMISSION_DEFINITIONS: PermissionDefinition[] = [
  { key: 'dashboard', label: 'Dashboard Overview', group: 'Operations', description: 'View operational KPIs and live summary' },
  { key: 'bilty_view', label: 'View All Bilties & Prints', group: 'Operations', description: 'View consignment list, details, and print slips' },
  { key: 'bilty_create', label: 'Create New Bilty', group: 'Operations', description: 'Book new consignments and assign numbers' },
  { key: 'bilty_edit', label: 'Edit Existing Bilty', group: 'Operations', description: 'Modify existing Bilty details' },
  { key: 'invoices', label: 'Invoices & Consolidated Billing', group: 'Accounting & Tax', description: 'Generate single & monthly invoices and record bill payments' },
  { key: 'tax_reports', label: 'PRA / SRB Tax Registers', group: 'Accounting & Tax', description: 'View and export monthly PRA/SRB sales tax reports' },
  { key: 'challan', label: 'Create Challan & Dispatch', group: 'Dispatch & Fleet', description: 'Create dispatch challans and assign bilties' },
  { key: 'challan_in_transit', label: 'Challan In-Transit & Checkpoints', group: 'Dispatch & Fleet', description: 'Track active challans and log highway checkpoints' },
  { key: 'arrivals', label: 'Terminal Arrivals', group: 'Dispatch & Fleet', description: 'Record truck arrivals at destination hub' },
  { key: 'delivery', label: 'Delivery Handover & POD', group: 'Operations', description: 'Mark consignments delivered and print Gate Pass / POD' },
  { key: 'vehicles', label: 'Company Vehicles & Maintenance', group: 'Dispatch & Fleet', description: 'Manage SPD fleet trucks, trip accounting & spare parts' },
  { key: 'market_vehicles', label: 'Market / Broker Vehicles', group: 'Dispatch & Fleet', description: 'View hired market vehicles and owner trip records' },
  { key: 'drivers', label: 'Drivers & Driver Ledgers', group: 'Dispatch & Fleet', description: 'Manage driver profiles, documents & salary/advance ledgers' },
  { key: 'customers', label: 'Customers & Relationships', group: 'Operations', description: 'Manage registered parties and customer terms' },
  { key: 'brokers', label: 'Commission Brokers', group: 'Dispatch & Fleet', description: 'Manage transport brokers and payables' },
  { key: 'cash_books', label: 'Cash Books & Transfers', group: 'Accounting & Tax', description: 'Record Cash IN/OUT, transfers & expense folders' },
  { key: 'accounts_ledger', label: 'Accounts Ledger', group: 'Accounting & Tax', description: 'View customer statements, balances & ledger entries' },
  { key: 'receivables_payables', label: 'Receivables, Payables & Payments', group: 'Accounting & Tax', description: 'Manage party collections and vendor/broker payables' },
  { key: 'reports', label: 'Financial & Trip P&L Reports', group: 'Accounting & Tax', description: 'Access executive reports and Challan Trip P&L' },
  { key: 'tracking', label: 'Live Tracking Manager', group: 'Operations', description: 'Update shipment tracking timelines' },
  { key: 'marketing', label: 'Marketing & Inquiries', group: 'Operations', description: 'View website leads and dispatch inquiries' },
  { key: 'users_manage', label: 'Employee Logins & Rights', group: 'Administration', description: 'Create staff accounts and assign permissions' },
  { key: 'settings_manage', label: 'System Settings & Safe Deletion', group: 'Administration', description: 'Manage company config, backups & authorized deletions' },
  { key: 'allow_delete', label: 'Authorized Record Deletion', group: 'Administration', description: 'Delete/archive non-locked records where permitted' },
];

export const ADMIN_EMPLOYEE_ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'BOOKING_OPERATOR',
  'DISPATCH_MANAGER',
  'ACCOUNTANT',
  'DELIVERY_CLERK',
  'FLEET_MANAGER',
  'VIEW_ONLY',
  'STAFF',
] as const;

export const ROLE_PERMISSION_PRESETS: Record<string, PermissionKey[]> = {
  SUPER_ADMIN: ALL_PERMISSION_DEFINITIONS.map((p) => p.key),
  ADMIN: ALL_PERMISSION_DEFINITIONS.map((p) => p.key),
  STAFF: [
    'dashboard',
    'bilty_view',
    'bilty_create',
    'bilty_edit',
    'invoices',
    'challan',
    'challan_in_transit',
    'arrivals',
    'delivery',
    'vehicles',
    'market_vehicles',
    'drivers',
    'customers',
    'brokers',
    'cash_books',
    'accounts_ledger',
    'receivables_payables',
    'tracking',
  ],
  BOOKING_OPERATOR: [
    'dashboard',
    'bilty_view',
    'bilty_create',
    'bilty_edit',
    'customers',
    'tracking',
  ],
  DISPATCH_MANAGER: [
    'dashboard',
    'bilty_view',
    'challan',
    'challan_in_transit',
    'arrivals',
    'delivery',
    'vehicles',
    'market_vehicles',
    'drivers',
    'brokers',
    'tracking',
  ],
  ACCOUNTANT: [
    'dashboard',
    'bilty_view',
    'invoices',
    'tax_reports',
    'customers',
    'brokers',
    'drivers',
    'vehicles',
    'market_vehicles',
    'cash_books',
    'accounts_ledger',
    'receivables_payables',
    'reports',
  ],
  DELIVERY_CLERK: [
    'dashboard',
    'bilty_view',
    'arrivals',
    'delivery',
    'tracking',
  ],
  FLEET_MANAGER: [
    'dashboard',
    'challan',
    'challan_in_transit',
    'arrivals',
    'vehicles',
    'market_vehicles',
    'drivers',
    'brokers',
    'tracking',
  ],
  VIEW_ONLY: [
    'dashboard',
    'bilty_view',
    'challan_in_transit',
    'tracking',
  ],
};

export function resolveEffectivePermissions(
  role?: string | null,
  customPermissions?: string[] | null
): Set<PermissionKey> {
  const normRole = String(role || 'STAFF').toUpperCase().trim();
  if (normRole === 'SUPER_ADMIN') {
    return new Set(ALL_PERMISSION_DEFINITIONS.map((p) => p.key));
  }
  if (Array.isArray(customPermissions) && customPermissions.length > 0) {
    return new Set(customPermissions as PermissionKey[]);
  }
  return new Set(ROLE_PERMISSION_PRESETS[normRole] || ROLE_PERMISSION_PRESETS.STAFF);
}

export function hasPermission(
  user: { role?: string; permissions?: string[] } | null | undefined,
  permission: PermissionKey
): boolean {
  if (!user) return false;
  const normRole = String(user.role || '').toUpperCase().trim();
  if (normRole === 'SUPER_ADMIN') return true;
  const perms = resolveEffectivePermissions(normRole, user.permissions);
  return perms.has(permission);
}

/**
 * Maps an admin route pathname to its required PermissionKey.
 */
export function getRoutePermission(pathname: string): PermissionKey | null {
  if (!pathname || pathname === '/admin' || pathname === '/admin/dashboard' || pathname === '/admin/profile' || pathname === '/admin/notifications') {
    return null;
  }
  if (pathname.startsWith('/admin/bilty/new')) return 'bilty_create';
  if (pathname.includes('/edit') && pathname.startsWith('/admin/bilty')) return 'bilty_edit';
  if (pathname.startsWith('/admin/bilty')) return 'bilty_view';
  if (pathname.startsWith('/admin/invoices')) return 'invoices';
  if (pathname.startsWith('/admin/challan-in-transit')) return 'challan_in_transit';
  if (pathname.startsWith('/admin/challan')) return 'challan';
  if (pathname.startsWith('/admin/arrivals')) return 'arrivals';
  if (pathname.startsWith('/admin/delivery')) return 'delivery';
  if (pathname.startsWith('/admin/market-vehicles')) return 'market_vehicles';
  if (pathname.startsWith('/admin/vehicles')) return 'vehicles';
  if (pathname.startsWith('/admin/drivers')) return 'drivers';
  if (pathname.startsWith('/admin/customers')) return 'customers';
  if (pathname.startsWith('/admin/brokers')) return 'brokers';
  if (pathname.startsWith('/admin/cash-books')) return 'cash_books';
  if (pathname.startsWith('/admin/accounts')) return 'accounts_ledger';
  if (pathname.startsWith('/admin/receivables') || pathname.startsWith('/admin/payables') || pathname.startsWith('/admin/payments')) {
    return 'receivables_payables';
  }
  if (pathname.startsWith('/admin/reports')) return 'reports';
  if (pathname.startsWith('/admin/tracking')) return 'tracking';
  if (pathname.startsWith('/admin/marketing')) return 'marketing';
  if (pathname.startsWith('/admin/users')) return 'users_manage';
  if (pathname.startsWith('/admin/settings') || pathname.startsWith('/admin/trash') || pathname.startsWith('/admin/recycle-bin') || pathname.startsWith('/admin/audit-logs')) {
    return 'settings_manage';
  }
  return null;
}
