/**
 * SPD Logistics — Pure Cashbook Math, Chronological Running Balances, Monthly Rollups & Sequential Voucher IDs.
 * Shared across /api/admin/cash-books, Cashbooks Dashboard UI, and isolated unit tests.
 */

export interface CashbookTxLike {
  id: string;
  cashBookId?: string;
  date?: string | Date | null;
  createdAt?: string | Date | null;
  voucherNumber?: string | null;
  supplierBillNumber?: string | null;
  debit?: number | string | null;
  credit?: number | string | null;
  amount?: number | string | null;
  type?: string | null;
  isInternalTransfer?: boolean;
  targetAccountType?: string | null;
  isDeleted?: boolean;
  [key: string]: any;
}

export function getKarachiTodayISO(now = new Date()): string {
  // Asia/Karachi is UTC+5 year-round (no DST)
  const karachiMs = now.getTime() + 5 * 60 * 60 * 1000;
  return new Date(karachiMs).toISOString().slice(0, 10);
}

export function getKarachiCurrentMonth(now = new Date()): string {
  return getKarachiTodayISO(now).slice(0, 7);
}

export function shiftYearMonth(yearMonth: string, deltaMonths: number): string {
  const m = String(yearMonth || '').match(/^(\d{4})-(\d{2})$/);
  if (!m) return getKarachiCurrentMonth();
  const year = parseInt(m[1], 10);
  const monthIdx = parseInt(m[2], 10) - 1;
  const d = new Date(Date.UTC(year, monthIdx + deltaMonths, 1));
  const y = d.getUTCFullYear();
  const mo = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${mo}`;
}

export function normalizeTxDateKey(rawDate?: string | Date | null, fallbackCreatedAt?: string | Date | null): string {
  const tryParse = (val: string | Date | null | undefined): string => {
    if (!val) return '';
    if (val instanceof Date) {
      return Number.isNaN(val.getTime()) ? '' : val.toISOString().slice(0, 10);
    }
    const s = String(val).trim();
    const isoMatch = s.match(/^(\d{4}-\d{2}-\d{2})/);
    if (isoMatch) return isoMatch[1];
    const dt = new Date(s);
    return Number.isNaN(dt.getTime()) ? '' : dt.toISOString().slice(0, 10);
  };
  return tryParse(rawDate) || tryParse(fallbackCreatedAt) || '';
}

export function normalizeTxCreditDebit(tx: CashbookTxLike): { credit: number; debit: number } {
  const hasExplicitCredit = tx.credit !== undefined && tx.credit !== null && tx.credit !== '';
  const hasExplicitDebit = tx.debit !== undefined && tx.debit !== null && tx.debit !== '';
  if (hasExplicitCredit || hasExplicitDebit) {
    return {
      credit: Math.max(0, Number(tx.credit) || 0),
      debit: Math.max(0, Number(tx.debit) || 0),
    };
  }
  const amt = Math.max(0, Number(tx.amount) || 0);
  const t = String(tx.type || '').toUpperCase();
  return t === 'IN' || t === 'CREDIT' ? { credit: amt, debit: 0 } : { credit: 0, debit: amt };
}

function parseTimestampMs(val?: string | Date | null): number {
  if (!val) return 0;
  const d = val instanceof Date ? val : new Date(String(val));
  const t = d.getTime();
  return Number.isFinite(t) ? t : 0;
}

function compareVoucherOrder(aVch?: string | null, bVch?: string | null): number {
  const sa = String(aVch || '').trim();
  const sb = String(bVch || '').trim();
  const aIsNum = /^\d+$/.test(sa);
  const bIsNum = /^\d+$/.test(sb);
  if (aIsNum && bIsNum) {
    return parseInt(sa, 10) - parseInt(sb, 10);
  }
  return sa.localeCompare(sb);
}

/**
 * Deterministic oldest -> newest comparator used to compute true chronological running balances.
 */
export function compareTransactionsChronological(a: CashbookTxLike, b: CashbookTxLike): number {
  const dateA = normalizeTxDateKey(a.date, a.createdAt);
  const dateB = normalizeTxDateKey(b.date, b.createdAt);
  if (dateA !== dateB) return dateA.localeCompare(dateB);

  const cA = parseTimestampMs(a.createdAt || a.date);
  const cB = parseTimestampMs(b.createdAt || b.date);
  if (cA !== cB) return cA - cB;

  const vCmp = compareVoucherOrder(a.voucherNumber, b.voucherNumber);
  if (vCmp !== 0) return vCmp;

  return String(a.id || '').localeCompare(String(b.id || ''));
}

/**
 * Deterministic newest -> oldest comparator for consistent Cash IN + Cash OUT screen presentation.
 */
export function compareTransactionsDisplay(a: CashbookTxLike, b: CashbookTxLike): number {
  return compareTransactionsChronological(b, a);
}

export interface ComputedCashbookLedger<T extends CashbookTxLike = CashbookTxLike> {
  chronological: Array<T & { credit: number; debit: number; balance: number; runningBalance: number; dateKey: string }>;
  displayRows: Array<T & { credit: number; debit: number; balance: number; runningBalance: number; dateKey: string }>;
  openingBalance: number;
  totalCredits: number;
  totalDebits: number;
  currentBalance: number;
}

export function computeCashbookLedger<T extends CashbookTxLike>(
  openingBalance: number,
  rawTxs: T[]
): ComputedCashbookLedger<T> {
  const open = Number(openingBalance) || 0;
  const active = (Array.isArray(rawTxs) ? rawTxs : []).filter((t) => t && !t.isDeleted);
  const sorted = [...active].sort(compareTransactionsChronological);

  let running = open;
  let totalCredits = 0;
  let totalDebits = 0;

  const chronological = sorted.map((t) => {
    const { credit, debit } = normalizeTxCreditDebit(t);
    totalCredits += credit;
    totalDebits += debit;
    running = Math.round((running + credit - debit) * 100) / 100;
    const dateKey = normalizeTxDateKey(t.date, t.createdAt);
    return {
      ...t,
      credit,
      debit,
      dateKey,
      balance: running,
      runningBalance: running,
    };
  });

  return {
    chronological,
    displayRows: [...chronological].reverse(),
    openingBalance: open,
    totalCredits: Math.round(totalCredits * 100) / 100,
    totalDebits: Math.round(totalDebits * 100) / 100,
    currentBalance: Math.round((open + totalCredits - totalDebits) * 100) / 100,
  };
}

export interface MonthlyCashbookSummary {
  month: string; // YYYY-MM
  previousMonthBalance: number;
  monthCashIn: number;
  monthCashOut: number;
  monthClosingBalance: number;
  monthOperatingIn: number;
  monthOperatingOut: number;
  monthEntryCount: number;
  hasIncompleteDates: boolean;
}

/**
 * Computes genuine monthly Cashbook summary:
 * Previous Month Balance = Opening + Cumulative Historical Credits (< YYYY-MM-01) - Debits (< YYYY-MM-01).
 * Current Month Closing Balance = Previous Month Balance + Current Month Cash IN - Current Month Cash OUT.
 */
export function computeMonthlyCashbookSummary(
  openingBalance: number,
  rawTxs: CashbookTxLike[],
  yearMonth: string
): MonthlyCashbookSummary {
  const monthPrefix = /^\d{4}-\d{2}$/.test(yearMonth) ? yearMonth : getKarachiCurrentMonth();
  const open = Number(openingBalance) || 0;
  let prevCred = 0;
  let prevDeb = 0;
  let monthIn = 0;
  let monthOut = 0;
  let monthOpIn = 0;
  let monthOpOut = 0;
  let monthEntryCount = 0;
  let hasIncompleteDates = false;

  for (const t of Array.isArray(rawTxs) ? rawTxs : []) {
    if (!t || t.isDeleted) continue;
    const dateKey = normalizeTxDateKey(t.date, t.createdAt);
    if (!dateKey) {
      hasIncompleteDates = true;
      continue;
    }
    const { credit, debit } = normalizeTxCreditDebit(t);
    const txMonth = dateKey.slice(0, 7);
    const isTransfer = Boolean(t.isInternalTransfer || t.targetAccountType === 'CASH_BOOK_TRANSFER');

    if (txMonth < monthPrefix) {
      prevCred += credit;
      prevDeb += debit;
    } else if (txMonth === monthPrefix) {
      monthEntryCount += 1;
      monthIn += credit;
      monthOut += debit;
      if (!isTransfer) {
        monthOpIn += credit;
        monthOpOut += debit;
      }
    }
  }

  const previousMonthBalance = Math.round((open + prevCred - prevDeb) * 100) / 100;
  const monthCashIn = Math.round(monthIn * 100) / 100;
  const monthCashOut = Math.round(monthOut * 100) / 100;
  const monthClosingBalance = Math.round((previousMonthBalance + monthCashIn - monthCashOut) * 100) / 100;

  return {
    month: monthPrefix,
    previousMonthBalance,
    monthCashIn,
    monthCashOut,
    monthClosingBalance,
    monthOperatingIn: Math.round(monthOpIn * 100) / 100,
    monthOperatingOut: Math.round(monthOpOut * 100) / 100,
    monthEntryCount,
    hasIncompleteDates,
  };
}

/**
 * Computes next clean sequential integer Voucher ID ("1", "2", "3", ...) per Cashbook
 * without altering historical VCH-* vouchers or mixing Supplier Bill/Slip numbers.
 */
export function computeNextCashbookVoucherId(
  bookTxs: CashbookTxLike[],
  persistedNextNum = 1
): string {
  let maxExisting = Math.max(0, (Number(persistedNextNum) || 1) - 1);
  for (const t of Array.isArray(bookTxs) ? bookTxs : []) {
    const raw = String(t?.voucherNumber || '').trim();
    if (/^\d+$/.test(raw)) {
      const n = parseInt(raw, 10);
      if (n > maxExisting && n < 100000000) {
        maxExisting = n;
      }
    }
  }
  return String(maxExisting + 1);
}
