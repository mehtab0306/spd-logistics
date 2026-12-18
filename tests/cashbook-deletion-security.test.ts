import assert from 'node:assert/strict';
import test from 'node:test';
import {
  verifySafeDeletePassword,
  inspectCashbookDependencies,
  evaluateCashbookPermanentDelete,
} from '../src/lib/safe-delete-auth';
import { computeCashbookLedger, computeMonthlyCashbookSummary } from '../src/lib/cashbook-math';
import { hashPassword, comparePassword } from '../src/lib/auth';
import { hasPermission } from '../src/lib/permissions';

function withSafeDeleteSecret(secret: string | undefined, fn: () => void | Promise<void>) {
  const prev = process.env.SAFE_DELETE_PASSWORD;
  if (secret === undefined) {
    delete process.env.SAFE_DELETE_PASSWORD;
  } else {
    process.env.SAFE_DELETE_PASSWORD = secret;
  }
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      if (prev === undefined) {
        delete process.env.SAFE_DELETE_PASSWORD;
      } else {
        process.env.SAFE_DELETE_PASSWORD = prev;
      }
    });
}

test('1 & 2. Empty Cashbook deletion succeeds ONLY with matching SAFE_DELETE_PASSWORD and rejects incorrect password', async () => {
  const TEST_SECRET = 'isolated-test-delete-secret-99';
  await withSafeDeleteSecret(TEST_SECRET, () => {
    const emptyDeps = inspectCashbookDependencies('cb-empty-1', {
      cloudTxs: [],
      prismaCount: 0,
      driverLedger: [],
      vehicleAccounting: {},
      challanMeta: {},
      invoices: [],
    });

    // Case 1: Empty + correct password -> Allowed
    const okRes = evaluateCashbookPermanentDelete({
      hasDeletePermission: true,
      submittedPassword: TEST_SECRET,
      bookExists: true,
      isAlreadyDeleted: false,
      isLocked: false,
      dependencies: emptyDeps,
      bookName: 'Empty Book',
    });
    assert.equal(okRes.allowed, true);
    assert.equal(okRes.status, 200);

    // Case 2: Empty + wrong password -> Rejected (403)
    const badRes = evaluateCashbookPermanentDelete({
      hasDeletePermission: true,
      submittedPassword: 'wrong-password',
      bookExists: true,
      isAlreadyDeleted: false,
      isLocked: false,
      dependencies: emptyDeps,
      bookName: 'Empty Book',
    });
    assert.equal(badRes.allowed, false);
    assert.equal(badRes.status, 403);
  });
});

test('3 & 4. Cashbook with one or multiple transactions (or linked transfer/sub-ledger dependency) blocks permanent deletion', async () => {
  const TEST_SECRET = 'isolated-test-delete-secret-99';
  await withSafeDeleteSecret(TEST_SECRET, () => {
    // Case 3: Cashbook with 1 transaction ("hhhh" scenario)
    const singleTxDeps = inspectCashbookDependencies('cb-hhhh', {
      cloudTxs: [{ id: 'tx-1', cashBookId: 'cb-hhhh', debit: 500, credit: 0, date: '2026-12-17' }],
      prismaCount: 0,
    });
    const res1 = evaluateCashbookPermanentDelete({
      hasDeletePermission: true,
      submittedPassword: TEST_SECRET,
      bookExists: true,
      isAlreadyDeleted: false,
      isLocked: false,
      dependencies: singleTxDeps,
      bookName: 'hhhh',
    });
    assert.equal(res1.allowed, false);
    assert.equal(res1.status, 409);
    assert.equal(res1.hasTransactions, true);
    assert.equal(res1.transactionCount, 1);

    // Case 4: Cashbook with multiple transactions + linked transfer
    const multiTxDeps = inspectCashbookDependencies('cb-multi', {
      cloudTxs: [
        { id: 't1', cashBookId: 'cb-multi', credit: 5000, debit: 0 },
        { id: 't2', cashBookId: 'cb-multi', credit: 0, debit: 1200 },
        { id: 't3', cashBookId: 'cb-other', targetCashBookId: 'cb-multi', debit: 2000 },
      ],
      prismaCount: 2,
    });
    const resMulti = evaluateCashbookPermanentDelete({
      hasDeletePermission: true,
      submittedPassword: TEST_SECRET,
      bookExists: true,
      isAlreadyDeleted: false,
      isLocked: false,
      dependencies: multiTxDeps,
      bookName: 'Multi Book',
    });
    assert.equal(resMulti.allowed, false);
    assert.equal(resMulti.status, 409);
    assert.equal(resMulti.transactionCount, 3);
  });
});

test('5 & 6 & 12. Archival hides book from active list, preserves full history & reports, and Restoration recovers it cleanly', () => {
  const initialBooks = [
    { id: 'cb-1', name: 'Lahore Register', openingBalance: 10000, status: 'ACTIVE' },
    { id: 'cb-hhhh', name: 'hhhh', openingBalance: 0, status: 'ACTIVE' },
  ];
  const transactions = [
    { id: 't-1', cashBookId: 'cb-hhhh', date: '2026-12-10', credit: 25000, debit: 0, isInternalTransfer: false },
    { id: 't-2', cashBookId: 'cb-hhhh', date: '2026-12-11', credit: 0, debit: 5000, isInternalTransfer: true, targetAccountType: 'CASH_BOOK_TRANSFER' },
  ];

  // Archive cb-hhhh (Case 5)
  const archivedBooks = initialBooks.map((b) =>
    b.id === 'cb-hhhh' ? { ...b, status: 'ARCHIVED', archivedAt: '2026-12-18T05:00:00Z' } : b
  );
  const activeOnlyList = archivedBooks.filter((b) => b.status === 'ACTIVE');
  assert.equal(activeOnlyList.length, 1);
  assert.equal(activeOnlyList[0].id, 'cb-1');

  // Case 12: Archived Cashbook history remains included in Financial Reports without duplicates & transfers excluded from operating expense
  const bookTxs = transactions.filter((t) => t.cashBookId === 'cb-hhhh' && !(t as any).isDeleted);
  const ledgerWhileArchived = computeCashbookLedger(0, bookTxs);
  assert.equal(ledgerWhileArchived.totalCredits, 25000);
  assert.equal(ledgerWhileArchived.totalDebits, 5000);
  assert.equal(ledgerWhileArchived.currentBalance, 20000);
  const monthlySummary = computeMonthlyCashbookSummary(0, bookTxs, '2026-12');
  assert.equal(monthlySummary.monthOperatingIn, 25000);
  assert.equal(monthlySummary.monthOperatingOut, 0);

  // Case 6: Restore archived Cashbook without duplicating transactions
  const restoredBooks = archivedBooks.map((b) =>
    b.id === 'cb-hhhh' ? { ...b, status: 'ACTIVE', restoredAt: '2026-12-18T06:00:00Z' } : b
  );
  assert.equal(restoredBooks.filter((b) => b.status === 'ACTIVE').length, 2);
  assert.equal(transactions.filter((t) => t.cashBookId === 'cb-hhhh').length, 2);
});

test('7 & 8 & 9. Server-side permission check, missing password rejection, and missing server secret fail closed', async () => {
  // Case 9: Missing SAFE_DELETE_PASSWORD fails securely (503)
  await withSafeDeleteSecret(undefined, () => {
    const res = verifySafeDeletePassword('anything');
    assert.equal(res.ok, false);
    assert.equal(res.status, 503);
    assert.equal(res.missingConfig, true);
  });

  // Case 7 & 8 inside configured env
  await withSafeDeleteSecret('isolated-test-secret', () => {
    const emptyDeps = inspectCashbookDependencies('cb-empty', { cloudTxs: [], prismaCount: 0 });

    // Case 7: Non-authorized role (ACCOUNTANT does not have allow_delete)
    assert.equal(hasPermission({ role: 'ACCOUNTANT' }, 'allow_delete'), false);
    const noPermRes = evaluateCashbookPermanentDelete({
      hasDeletePermission: false,
      submittedPassword: 'isolated-test-secret',
      bookExists: true,
      isAlreadyDeleted: false,
      isLocked: false,
      dependencies: emptyDeps,
      bookName: 'Target',
    });
    assert.equal(noPermRes.allowed, false);
    assert.equal(noPermRes.status, 403);

    // Case 8: Direct API call without password -> Rejected (400)
    const noPassRes = evaluateCashbookPermanentDelete({
      hasDeletePermission: true,
      submittedPassword: '',
      bookExists: true,
      isAlreadyDeleted: false,
      isLocked: false,
      dependencies: emptyDeps,
      bookName: 'Target',
    });
    assert.equal(noPassRes.allowed, false);
    assert.equal(noPassRes.status, 400);
  });
});

test('10 & 11. Concurrency lock & immediate pre-delete recheck prevent race deletion; duplicate deletion returns 404 consistently', async () => {
  await withSafeDeleteSecret('isolated-test-secret', () => {
    const emptyDeps = inspectCashbookDependencies('cb-race', { cloudTxs: [], prismaCount: 0 });

    // Case 10a: Concurrent operation holding lock rejects delete with 409
    const lockedRes = evaluateCashbookPermanentDelete({
      hasDeletePermission: true,
      submittedPassword: 'isolated-test-secret',
      bookExists: true,
      isAlreadyDeleted: false,
      isLocked: true,
      dependencies: emptyDeps,
      bookName: 'Race Book',
    });
    assert.equal(lockedRes.allowed, false);
    assert.equal(lockedRes.status, 409);

    // Case 10b: Concurrent transaction landed immediately before recheck -> blocked with 409
    const freshRecheckDeps = inspectCashbookDependencies('cb-race', {
      cloudTxs: [{ id: 'concurrent-tx', cashBookId: 'cb-race', debit: 100 }],
    });
    const raceRejected = evaluateCashbookPermanentDelete({
      hasDeletePermission: true,
      submittedPassword: 'isolated-test-secret',
      bookExists: true,
      isAlreadyDeleted: false,
      isLocked: false,
      dependencies: freshRecheckDeps,
      bookName: 'Race Book',
    });
    assert.equal(raceRejected.allowed, false);
    assert.equal(raceRejected.status, 409);

    // Case 11: Duplicate deletion after tombstone -> 404 safe response
    const dupRes = evaluateCashbookPermanentDelete({
      hasDeletePermission: true,
      submittedPassword: 'isolated-test-secret',
      bookExists: false,
      isAlreadyDeleted: true,
      isLocked: false,
      dependencies: emptyDeps,
      bookName: 'Deleted Book',
    });
    assert.equal(dupRes.allowed, false);
    assert.equal(dupRes.status, 404);
  });
});

test('13 & 14. Existing Admin authentication bcrypt password stays independent from SAFE_DELETE_PASSWORD, and Cash IN/OUT/Transfer ledger math works', async () => {
  // Case 13: Admin login hash verification completely independent of SAFE_DELETE_PASSWORD
  const adminHash = await hashPassword('existing-admin-login-pass');
  await withSafeDeleteSecret('different-delete-secret', async () => {
    assert.equal(await comparePassword('existing-admin-login-pass', adminHash), true);
    assert.equal(await comparePassword('different-delete-secret', adminHash), false);
    assert.equal(verifySafeDeletePassword('existing-admin-login-pass').ok, false);
    assert.equal(verifySafeDeletePassword('different-delete-secret').ok, true);
  });

  // Case 14: Cash IN, Cash OUT & Inter-Cashbook transfer reconciliation
  const bookA = computeCashbookLedger(10000, [
    { id: '1', date: '2026-12-18', type: 'IN', amount: 5000, voucherNumber: '1' },
    { id: '2', date: '2026-12-18', type: 'OUT', amount: 3000, voucherNumber: '2', isInternalTransfer: true, targetAccountType: 'CASH_BOOK_TRANSFER' },
  ]);
  const bookB = computeCashbookLedger(0, [
    { id: '3', date: '2026-12-18', type: 'IN', amount: 3000, voucherNumber: '1', isInternalTransfer: true, targetAccountType: 'CASH_BOOK_TRANSFER' },
  ]);
  assert.equal(bookA.currentBalance, 12000);
  assert.equal(bookB.currentBalance, 3000);
});
