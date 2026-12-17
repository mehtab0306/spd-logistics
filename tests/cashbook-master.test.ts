import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeCashbookLedger,
  computeMonthlyCashbookSummary,
  computeNextCashbookVoucherId,
  compareTransactionsChronological,
  compareTransactionsDisplay,
  shiftYearMonth,
  normalizeTxDateKey,
  getKarachiTodayISO,
} from '../src/lib/cashbook-math';

test('A. Monthly Balance Rollup handles month boundaries, Dec->Jan year change, Feb 29, empty months, and transfers', () => {
  const txs = [
    // November opening flows
    { id: 't1', date: '2025-11-15', createdAt: '2025-11-15T09:00:00Z', type: 'IN', credit: 150000, debit: 0, voucherNumber: 'VCH-1001' },
    { id: 't2', date: '2025-11-30', createdAt: '2025-11-30T18:00:00Z', type: 'OUT', credit: 0, debit: 50000, voucherNumber: 'VCH-1002' },
    // December flows: closing should reach Rs 200,000
    { id: 't3', date: '2025-12-01', createdAt: '2025-12-01T10:00:00Z', type: 'IN', credit: 120000, debit: 0, voucherNumber: '1' },
    { id: 't4', date: '2025-12-31', createdAt: '2025-12-31T20:00:00Z', type: 'OUT', credit: 0, debit: 20000, voucherNumber: '2' },
    // January 2026: includes an internal Cashbook transfer which must NOT inflate operating IN/OUT
    { id: 't5', date: '2026-01-05', createdAt: '2026-01-05T10:00:00Z', type: 'IN', credit: 50000, debit: 0, voucherNumber: '3' },
    { id: 't6', date: '2026-01-10', createdAt: '2026-01-10T11:00:00Z', type: 'OUT', credit: 0, debit: 10000, voucherNumber: '4', isInternalTransfer: true, targetAccountType: 'CASH_BOOK_TRANSFER' },
    // Leap-year day test (2024-02-29 in earlier cycle) doesn't break month logic; March 2026 has 0 transactions
  ];

  const decSummary = computeMonthlyCashbookSummary(0, txs, '2025-12');
  assert.equal(decSummary.previousMonthBalance, 100000);
  assert.equal(decSummary.monthCashIn, 120000);
  assert.equal(decSummary.monthCashOut, 20000);
  assert.equal(decSummary.monthClosingBalance, 200000);

  // Year change Dec 2025 -> Jan 2026 carries forward Rs 200,000 exact closing balance
  assert.equal(shiftYearMonth('2025-12', 1), '2026-01');
  assert.equal(shiftYearMonth('2026-01', -1), '2025-12');

  const janSummary = computeMonthlyCashbookSummary(0, txs, '2026-01');
  assert.equal(janSummary.previousMonthBalance, 200000);
  assert.equal(janSummary.monthCashIn, 50000);
  assert.equal(janSummary.monthCashOut, 10000);
  assert.equal(janSummary.monthClosingBalance, 240000);
  // Internal transfer excluded from operating OUT
  assert.equal(janSummary.monthOperatingIn, 50000);
  assert.equal(janSummary.monthOperatingOut, 0);

  // Empty February 2026 carries forward Rs 240,000 untouched
  const febSummary = computeMonthlyCashbookSummary(0, txs, '2026-02');
  assert.equal(febSummary.previousMonthBalance, 240000);
  assert.equal(febSummary.monthCashIn, 0);
  assert.equal(febSummary.monthCashOut, 0);
  assert.equal(febSummary.monthClosingBalance, 240000);
  assert.equal(febSummary.monthEntryCount, 0);
});

test('B. Leap Year & Missing Date Flagging detects incomplete dates safely without crashing', () => {
  assert.equal(normalizeTxDateKey('2024-02-29T12:00:00.000Z'), '2024-02-29');
  const txsWithMissingDate = [
    { id: 'bad1', date: null, createdAt: null, credit: 1000, debit: 0 },
    { id: 'ok1', date: '2024-02-29', credit: 5000, debit: 0 },
  ];
  const feb24 = computeMonthlyCashbookSummary(0, txsWithMissingDate, '2024-02');
  assert.equal(feb24.hasIncompleteDates, true);
  assert.equal(feb24.monthCashIn, 5000);
  assert.equal(feb24.monthClosingBalance, 5000);
});

test('C. Chronological Running Balance & Latest-First Cash IN/OUT Ordering (Including 7+ Entries)', () => {
  // Simulate adding 8 entries including same-date entries and an out-of-order Cash IN entry
  const entries = [
    { id: 'a1', date: '2026-12-01', createdAt: '2026-12-01T08:00:00Z', type: 'IN', amount: 10000, voucherNumber: '1' },
    { id: 'a2', date: '2026-12-01', createdAt: '2026-12-01T09:00:00Z', type: 'OUT', amount: 2500, voucherNumber: '2' },
    { id: 'a3', date: '2026-12-02', createdAt: '2026-12-02T10:00:00Z', type: 'OUT', amount: 1500, voucherNumber: '3' },
    { id: 'a4', date: '2026-12-03', createdAt: '2026-12-03T10:00:00Z', type: 'IN', amount: 4000, voucherNumber: '4' },
    { id: 'a5', date: '2026-12-03', createdAt: '2026-12-03T10:00:00Z', type: 'OUT', amount: 500, voucherNumber: '5' },
    { id: 'a6', date: '2026-12-04', createdAt: '2026-12-04T11:00:00Z', type: 'OUT', amount: 1000, voucherNumber: '6' },
    // Entry #7 saved cleanly — must appear first in displayRows and carry exact running balance!
    { id: 'a7', date: '2026-12-05', createdAt: '2026-12-05T15:00:00Z', type: 'IN', amount: 3000, voucherNumber: '7' },
  ];

  // Reverse input order intentionally to verify sort stability & chronological computation
  const ledger = computeCashbookLedger(5000, [...entries].reverse());

  assert.equal(ledger.openingBalance, 5000);
  assert.equal(ledger.totalCredits, 17000);
  assert.equal(ledger.totalDebits, 5500);
  assert.equal(ledger.currentBalance, 16500);
  assert.equal(ledger.chronological.length, 7);
  assert.equal(ledger.displayRows.length, 7);

  // Newest Cash IN entry (#7) MUST be at index 0 of displayRows (not pushed to bottom!)
  assert.equal(ledger.displayRows[0].id, 'a7');
  assert.equal(ledger.displayRows[0].runningBalance, 16500);
  // Oldest entry (#1) is last in displayRows with 5000 + 10000 = 15000
  assert.equal(ledger.displayRows[6].id, 'a1');
  assert.equal(ledger.displayRows[6].runningBalance, 15000);

  // Same-timestamp entries #4 and #5 break tie by numeric voucherNumber
  assert.ok(compareTransactionsChronological(entries[3], entries[4]) < 0);
  assert.ok(compareTransactionsDisplay(entries[4], entries[3]) < 0);
});

test('D. Sequential Voucher IDs ("1, 2, 3...") Preserve Historical VCH-* IDs and Separate Supplier Slip #', () => {
  // Legacy entries use VCH-* and have supplier bill numbers untouched
  const legacyOnly = [
    { id: 'old1', voucherNumber: 'VCH-202609-0001', supplierBillNumber: 'PUMP-9981' },
    { id: 'old2', voucherNumber: 'VCH-202609-0002' },
  ];
  assert.equal(computeNextCashbookVoucherId(legacyOnly, 1), '1');

  // Once numeric IDs 1..9 exist, next must be '10' (numeric compare, NOT string '9' > '10')
  const withNumeric = [
    ...legacyOnly,
    { id: 'n1', voucherNumber: '1' },
    { id: 'n2', voucherNumber: '2' },
    { id: 'n9', voucherNumber: '9', supplierBillNumber: 'SLIP-777' },
  ];
  assert.equal(computeNextCashbookVoucherId(withNumeric, 1), '10');

  // Verify deleted/archived entries or deleted-tx flags don't corrupt ledger sums
  const afterEditLedger = computeCashbookLedger(1000, [
    { id: 'x1', date: '2026-12-01', type: 'IN', amount: 2000, voucherNumber: '1', supplierBillNumber: 'INV-123' },
    { id: 'x2', date: '2026-12-02', type: 'OUT', amount: 500, voucherNumber: '2', isDeleted: true },
    { id: 'x3', date: '2026-12-03', type: 'OUT', amount: 750, voucherNumber: '3', supplierBillNumber: 'BILL-88' },
  ]);
  assert.equal(afterEditLedger.totalCredits, 2000);
  assert.equal(afterEditLedger.totalDebits, 750);
  assert.equal(afterEditLedger.currentBalance, 2250);
});

test('E. Karachi Date Formatting Stays Consistent Around Midnight UTC', () => {
  // 2026-12-17T20:30:00Z = 2026-12-18 01:30 PKT
  const iso = getKarachiTodayISO(new Date('2026-12-17T20:30:00.000Z'));
  assert.equal(iso, '2026-12-18');
});
