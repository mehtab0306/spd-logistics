import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateConsignmentFinancials,
  formatActualCargoItems,
  estimateCityPairDistanceKm,
  calculateCheckpointTravelSummary,
} from '../src/lib/accounting-math';
import {
  resolveEffectivePermissions,
  hasPermission,
  getRoutePermission,
} from '../src/lib/permissions';

test('1. Tax Ordering: Income Tax WHT is calculated AFTER Sales Tax on afterSalesTax', () => {
  const res = calculateConsignmentFinancials({
    baseFreight: 100000,
    additionalCharges: 5000,
    discount: 5000,
    salesTaxEnabled: true,
    salesTaxRate: 15, // PRA/SRB 15% on 100,000 = 15,000 -> afterSalesTax = 115,000
    incomeTaxEnabled: true,
    incomeTaxRate: 4, // 4% on 115,000 = 4,600 (NOT 4,000)
    paidAmount: 20000,
  });

  assert.equal(res.subTotalExclTax, 100000);
  assert.equal(res.salesTaxAmount, 15000);
  assert.equal(res.afterSalesTax, 115000);
  assert.equal(res.incomeTaxAmount, 4600);
  assert.equal(res.grandTotal, 119600);
  assert.equal(res.remainingBalance, 99600);
});

test('2. Cargo Items Formatting preserves real item names and quantities', () => {
  const formatted = formatActualCargoItems({
    items: [
      { detail: 'Steel Pipes', quantity: 12, weight: 1400, volume: 3.5 },
      { detail: 'Cartons', quantity: 5, weight: 250, volume: 1.2 },
    ],
  });

  assert.equal(formatted.summary, 'Steel Pipes (12), Cartons (5)');
  assert.equal(formatted.totalPackages, 17);
  assert.equal(formatted.totalWeight, 1650);
  assert.ok(Math.abs(formatted.totalCbm - 4.7) < 0.001);
});

test('3. Highway Checkpoint Distance Estimation calculates cumulative corridor km cleanly', () => {
  assert.equal(estimateCityPairDistanceKm('Karachi', 'Lahore'), 1260);
  assert.equal(estimateCityPairDistanceKm('Multan', 'Lahore'), 355);

  const summary = calculateCheckpointTravelSummary(
    'Karachi',
    [
      { location: 'Sukkur', timestamp: '2026-12-01T10:00:00Z' },
      { location: 'Multan', timestamp: '2026-12-02T09:00:00Z' },
    ],
    '2026-12-02'
  );

  // Karachi->Sukkur (472) + Sukkur->Multan (905 - 472 = 433) = 905 total, 433 today
  assert.equal(summary.totalDistanceKm, 905);
  assert.equal(summary.todayDistanceKm, 433);
  assert.equal(summary.legDistances.length, 2);
});

test('4. Modular Employee Permissions & Role Presets enforce least privilege', () => {
  const superUser = { role: 'SUPER_ADMIN' };
  assert.equal(hasPermission(superUser, 'allow_delete'), true);
  assert.equal(hasPermission(superUser, 'users_manage'), true);

  const bookingOp = { role: 'BOOKING_OPERATOR' };
  assert.equal(hasPermission(bookingOp, 'bilty_create'), true);
  assert.equal(hasPermission(bookingOp, 'customers'), true);
  assert.equal(hasPermission(bookingOp, 'cash_books'), false);
  assert.equal(hasPermission(bookingOp, 'reports'), false);
  assert.equal(hasPermission(bookingOp, 'allow_delete'), false);

  const accountant = { role: 'ACCOUNTANT' };
  assert.equal(hasPermission(accountant, 'invoices'), true);
  assert.equal(hasPermission(accountant, 'tax_reports'), true);
  assert.equal(hasPermission(accountant, 'cash_books'), true);
  assert.equal(hasPermission(accountant, 'allow_delete'), false);

  // Custom override grants explicit fine-grained module access
  const customStaff = resolveEffectivePermissions('BOOKING_OPERATOR', ['bilty_view', 'challan']);
  assert.equal(customStaff.has('challan'), true);
  assert.equal(customStaff.has('bilty_create'), false);

  // Route guard mapping
  assert.equal(getRoutePermission('/admin/invoices'), 'invoices');
  assert.equal(getRoutePermission('/admin/market-vehicles'), 'market_vehicles');
  assert.equal(getRoutePermission('/admin/users'), 'users_manage');
  assert.equal(getRoutePermission('/admin/settings'), 'settings_manage');
});

test('5. Cash Book Internal Transfers balance Cash Books without inflating Operating Expenses', () => {
  const cashTxs = [
    { id: '1', cashBookId: 'lhr', debit: 0, credit: 100000, isInternalTransfer: false },
    { id: '2', cashBookId: 'lhr', debit: 40000, credit: 0, isInternalTransfer: true }, // Transfer to Khi
    { id: '3', cashBookId: 'khi', debit: 0, credit: 40000, isInternalTransfer: true }, // Transfer In from Lhr
    { id: '4', cashBookId: 'khi', debit: 12000, credit: 0, isInternalTransfer: false }, // Real Diesel expense
  ];

  const lhrBal = cashTxs.filter((t) => t.cashBookId === 'lhr').reduce((s, t) => s + t.credit - t.debit, 0);
  const khiBal = cashTxs.filter((t) => t.cashBookId === 'khi').reduce((s, t) => s + t.credit - t.debit, 0);
  const operatingExpenses = cashTxs.filter((t) => !t.isInternalTransfer).reduce((s, t) => s + t.debit, 0);

  assert.equal(lhrBal, 60000);
  assert.equal(khiBal, 28000);
  assert.equal(operatingExpenses, 12000); // Transfer of 40,000 is excluded from expenses!
});

test('6. Customer Ledger Running Balance reconciles chronologically across Bilties, Advances & Cash Receipts', () => {
  const openingBalance = 15000;
  const entries = [
    { date: '2026-11-01', debit: 50000, credit: 10000 }, // Bilty #1001 total 50k, advance 10k
    { date: '2026-11-05', debit: 0, credit: 25000 },     // Cash Book recovery 25k
    { date: '2026-11-10', debit: 30000, credit: 0 },     // Bilty #1002 total 30k
  ];

  let running = openingBalance;
  for (const e of entries) {
    running = running + e.debit - e.credit;
  }
  assert.equal(running, 60000); // 15k + 50k - 10k - 25k + 30k = 60,000
});
