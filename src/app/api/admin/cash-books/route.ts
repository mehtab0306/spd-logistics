import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import {
  validateAdminPermission,
  verifyAuthorizedAdminPassword,
} from '@/lib/auth';
import { hasPermission } from '@/lib/permissions';
import {
  getCentralCollection,
  saveCentralRecord,
  updateCentralRecord,
  deleteCentralRecord,
  INITIAL_CASH_BOOKS,
} from '@/lib/server-store';
import { supabase, isSupabaseConfigured, isValidUUID } from '@/lib/supabase';
import {
  SETTING_KEYS,
  readCloudSetting,
  writeCloudSetting,
  checkAndMarkIdempotencyKey,
  recordIdempotencyResult,
} from '@/lib/cloud-meta';
import {
  computeCashbookLedger,
  computeMonthlyCashbookSummary,
  computeNextCashbookVoucherId,
  getKarachiCurrentMonth,
  normalizeTxCreditDebit,
  normalizeTxDateKey,
} from '@/lib/cashbook-math';
import {
  inspectCashbookDependencies,
  evaluateCashbookPermanentDelete,
} from '@/lib/safe-delete-auth';

export const dynamic = 'force-dynamic';

// In-process concurrency guard preventing simultaneous transaction creation & permanent deletion
const activeCashbookLocks = new Set<string>();

const DEFAULT_CASH_BOOKS = INITIAL_CASH_BOOKS;

const DEFAULT_CASH_IN_CATEGORIES = [
  'Freight Collection',
  'Customer Payment',
  'Invoice Collection',
  'Bank Withdrawal',
  'Capital Inflow',
  'Advance Received',
  'Driver Advance Return',
  'Refund / Claim',
  'Inter-Cash-Book Transfer In',
  'Other Income',
];

const DEFAULT_CASH_OUT_CATEGORIES = [
  'Diesel / Fuel',
  'Driver Advance / Trip Expense',
  'Driver Salary',
  'Employee Salary',
  'Transporter Payment',
  'Broker Payment',
  'Market Vehicle Freight Payment',
  'Vehicle Maintenance / Repair',
  'Tyres & Spare Parts',
  'Labour / Loading / Unloading',
  'Lifter / Crane Charges',
  'Local Delivery Expense',
  'Bilty Specific Expense',
  'Challan Trip Expense',
  'Godown Rent',
  'Electricity & Utilities',
  'Office Expense / Stationery',
  'Inter-Cash-Book Transfer',
  'Toll & Tax / Chungi',
  'Bank Deposit',
  'Other Operational Expense',
];

const DEFAULT_PAYMENT_MODES = ['CASH', 'BANK TRANSFER', 'CHEQUE', 'ONLINE / EASYPAISA / JAZZCASH'];

function jsonNoStore(payload: any, status = 200) {
  return NextResponse.json(payload, {
    status,
    headers: {
      'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
      Pragma: 'no-cache',
      Expires: '0',
    },
  });
}

function inferExpenseFolder(category?: string, isCashIn?: boolean, targetType?: string): string {
  if (targetType === 'CASH_BOOK_TRANSFER') return 'Internal Transfer';
  if (isCashIn) return category || 'Customer / Freight Receipt';
  const c = String(category || '').toLowerCase();
  if (c.includes('employee salary') || c.includes('staff salar') || c.includes('salary')) return 'Staff Salaries';
  if (c.includes('rent') || c.includes('godown')) return 'Godown Rent';
  if (c.includes('electric') || c.includes('bill') || c.includes('utility')) return 'Electricity & Utilities';
  if (c.includes('office')) return 'Office Expenses';
  if (c.includes('diesel') || c.includes('fuel') || c.includes('petrol')) return 'Diesel / Fuel';
  if (c.includes('tyre') || c.includes('maintenance') || c.includes('repair') || c.includes('spare') || c.includes('oil')) return 'Tyres & Maintenance';
  if (c.includes('driver')) return 'Driver & Trip Expense';
  if (c.includes('broker') || c.includes('transporter') || c.includes('market')) return 'Broker & Freight Payment';
  if (c.includes('labour') || c.includes('labor') || c.includes('crane') || c.includes('lifter') || c.includes('loading')) return 'Loading / Labour';
  if (c.includes('toll') || c.includes('chungi') || c.includes('tax')) return 'Taxes & Tolls';
  return category || 'Misc';
}

function mergeUniqueStrings(defaults: string[], extras: string[] = []): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of [...defaults, ...extras]) {
    const clean = String(item || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  }
  return out;
}

async function getMergedBooksAndTxs() {
  const [cloudBooks, cloudTxs, deletedIds] = await Promise.all([
    readCloudSetting<any[]>(SETTING_KEYS.CUSTOM_CASH_BOOKS, []),
    readCloudSetting<any[]>(SETTING_KEYS.CASH_TRANSACTIONS, []),
    readCloudSetting<string[]>(SETTING_KEYS.CASHBOOK_DELETED_IDS, []),
  ]);

  const deletedIdSet = new Set<string>(
    (Array.isArray(deletedIds) ? deletedIds : []).map((id) => String(id).trim())
  );

  // Also capture explicit DELETED entries inside CUSTOM_CASH_BOOKS
  for (const sb of Array.isArray(cloudBooks) ? cloudBooks : []) {
    if (sb?.id && String(sb.status || '').toUpperCase() === 'DELETED') {
      deletedIdSet.add(String(sb.id).trim());
    }
  }

  let prismaBooks: any[] = [];
  try {
    prismaBooks = await prisma.cashBook.findMany({
      include: {
        transactions: {
          include: {
            customer: { select: { id: true, name: true, phone: true, companyName: true } },
            vehicle: { select: { id: true, vehicleNumber: true, vehicleType: true } },
            driver: { select: { id: true, name: true, phone: true } },
            challan: { select: { id: true, challanNumber: true, truckNumber: true, origin: true, destination: true } },
            bilty: { select: { id: true, biltyNumber: true, trackingId: true } },
          },
          orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
        },
        _count: { select: { transactions: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
  } catch (dbErr) {
    console.warn('Prisma cashBooks load notice:', dbErr);
  }

  const bookMap = new Map<string, any>();
  for (const def of DEFAULT_CASH_BOOKS) {
    if (def?.id && !deletedIdSet.has(def.id)) {
      bookMap.set(def.id, { ...def });
    }
  }
  for (const pb of prismaBooks) {
    if (pb?.id && !deletedIdSet.has(pb.id)) {
      bookMap.set(pb.id, { ...pb, transactions: pb.transactions || [] });
    }
  }
  if (!isSupabaseConfigured) {
    const centralBooks = (getCentralCollection('cashBooks') || []) as any[];
    for (const cb of centralBooks) {
      if (cb?.id && !deletedIdSet.has(cb.id)) {
        bookMap.set(cb.id, { ...(bookMap.get(cb.id) || {}), ...cb });
      }
    }
  }
  for (const sb of Array.isArray(cloudBooks) ? cloudBooks : []) {
    if (!sb?.id) continue;
    if (deletedIdSet.has(sb.id) || String(sb.status || '').toUpperCase() === 'DELETED') {
      bookMap.delete(sb.id);
      continue;
    }
    bookMap.set(sb.id, { ...(bookMap.get(sb.id) || {}), ...sb });
  }

  // Merge all transactions keyed strictly by ID (cloud setting is authoritative!)
  const allTxMap = new Map<string, any>();
  for (const pb of prismaBooks) {
    for (const tx of pb.transactions || []) {
      allTxMap.set(tx.id, tx);
    }
  }
  if (!isSupabaseConfigured) {
    const centralTxs = (getCentralCollection('cashTransactions') || []) as any[];
    for (const tx of centralTxs) {
      if (tx?.id) allTxMap.set(tx.id, { ...(allTxMap.get(tx.id) || {}), ...tx });
    }
  }
  for (const tx of Array.isArray(cloudTxs) ? cloudTxs : []) {
    if (tx?.id) {
      allTxMap.set(tx.id, { ...(allTxMap.get(tx.id) || {}), ...tx });
    }
  }

  return {
    bookMap,
    deletedIdSet,
    cloudBooks: Array.isArray(cloudBooks) ? cloudBooks : [],
    cloudTxs: Array.isArray(cloudTxs) ? cloudTxs : [],
    allMergedTxs: Array.from(allTxMap.values()).filter((t) => t && !t.isDeleted),
  };
}

export async function GET(request: Request) {
  try {
    const auth = await validateAdminPermission(request, 'cash_books');
    if (auth.errorResponse) return auth.errorResponse;

    const { searchParams } = new URL(request.url);
    const cashBookId = searchParams.get('cashBookId');
    const search = (searchParams.get('search') || '').trim().toLowerCase();
    const statusParam = (searchParams.get('status') || '').toUpperCase();
    const includeArchived = searchParams.get('includeArchived') === '1';
    const category = searchParams.get('category');
    const expenseFolder = searchParams.get('expenseFolder');
    const paymentMethod = searchParams.get('paymentMethod');
    const typeFilter = searchParams.get('type');
    const startDate = searchParams.get('startDate');
    const endDate = searchParams.get('endDate');
    const requestedMonth = searchParams.get('month') || getKarachiCurrentMonth();

    // MODE A: Custom Categories & Payment Modes
    if (searchParams.get('options') === '1') {
      const savedOpts = await readCloudSetting<{
        cashInCategories?: string[];
        cashOutCategories?: string[];
        paymentModes?: string[];
      }>(SETTING_KEYS.CASHBOOK_CUSTOM_OPTIONS, {});
      return jsonNoStore({
        success: true,
        data: {
          cashInCategories: mergeUniqueStrings(DEFAULT_CASH_IN_CATEGORIES, savedOpts.cashInCategories),
          cashOutCategories: mergeUniqueStrings(DEFAULT_CASH_OUT_CATEGORIES, savedOpts.cashOutCategories),
          paymentModes: mergeUniqueStrings(DEFAULT_PAYMENT_MODES, savedOpts.paymentModes),
        },
      });
    }

    // MODE B: Fetch Bilties linked strictly to a selected Challan (Part 7 / Page 6)
    if (searchParams.get('challanBilties') === '1') {
      const challanId = searchParams.get('challanId') || '';
      if (!challanId) {
        return jsonNoStore({ success: true, data: [] });
      }
      const [challanMeta, biltyMeta, invoices] = await Promise.all([
        readCloudSetting<Record<string, any>>(SETTING_KEYS.CHALLAN_META, {}),
        readCloudSetting<Record<string, any>>(SETTING_KEYS.BILTY_META, {}),
        readCloudSetting<any[]>(SETTING_KEYS.INVOICES, []),
      ]);

      const meta =
        challanMeta[challanId] ||
        Object.values(challanMeta).find((m: any) => m && (m.id === challanId || m.challanNumber === challanId)) ||
        {};
      const rawIds: string[] = [
        ...(Array.isArray(meta.consignmentIds) ? meta.consignmentIds : []),
        ...(Array.isArray(meta.consignments) ? meta.consignments.map((c: any) => c.id || c.biltyNumber) : []),
      ].filter(Boolean);
      const idSet = new Set<string>(rawIds.map((x) => String(x)));

      let sbBilties: any[] = [];
      if (isSupabaseConfigured && idSet.size > 0) {
        const { data } = await supabase
          .from('bilties')
          .select('id, bilty_number, manual_bilty_number, sender_name, receiver_name, origin_station, destination_station, freight_amount, status, is_deleted')
          .limit(500);
        if (Array.isArray(data)) sbBilties = data;
      }

      const billByBilty = new Map<string, { invoiceId: string; invoiceNumber: string }>();
      for (const inv of Array.isArray(invoices) ? invoices : []) {
        if (!inv || inv.status === 'CANCELLED') continue;
        for (const bid of inv.biltyIds || []) {
          billByBilty.set(String(bid), { invoiceId: inv.id, invoiceNumber: inv.invoiceNumber });
        }
        for (const bno of inv.biltyNumbers || []) {
          billByBilty.set(String(bno), { invoiceId: inv.id, invoiceNumber: inv.invoiceNumber });
        }
      }

      const out: any[] = [];
      const seenB = new Set<string>();

      const pushBilty = (raw: any) => {
        const id = String(raw.id || raw.biltyId || '');
        const bNo = String(raw.manual_bilty_number || raw.biltyNumber || raw.bilty_number || id);
        if (!id || seenB.has(id)) return;
        const m = biltyMeta[id] || biltyMeta[bNo] || {};
        if (raw.is_deleted || m.isDeleted) return;
        seenB.add(id);
        const linkedInv = billByBilty.get(id) || billByBilty.get(bNo) || (m.invoiceNumber ? { invoiceId: m.invoiceId || '', invoiceNumber: m.invoiceNumber } : null);
        out.push({
          id,
          biltyNumber: bNo,
          senderName: raw.sender_name || raw.senderName || m.senderName || '',
          receiverName: raw.receiver_name || raw.receiverName || m.receiverName || '',
          origin: raw.origin_station || raw.origin || m.origin || '',
          destination: raw.destination_station || raw.destination || m.destination || '',
          freightAmount: Number(raw.freight_amount ?? raw.totalAmount ?? m.totalAmount ?? 0) || 0,
          invoiceId: linkedInv?.invoiceId || '',
          invoiceNumber: linkedInv?.invoiceNumber || '',
        });
      };

      for (const b of sbBilties) {
        const bNo = String(b.manual_bilty_number || b.bilty_number || '');
        if (idSet.has(String(b.id)) || (bNo && idSet.has(bNo))) {
          pushBilty(b);
        }
      }
      if (Array.isArray(meta.consignments)) {
        for (const c of meta.consignments) {
          pushBilty(c);
        }
      }

      return jsonNoStore({ success: true, data: out });
    }

    // MODE C: Fetch Genuine Unpaid / All Bilties & Linked Invoices for selected Customer in Cash IN (Part 17 / Pages 17-18)
    if (searchParams.get('customerBills') === '1') {
      const customerId = searchParams.get('customerId') || '';
      if (!customerId) {
        return jsonNoStore({ success: true, data: [] });
      }

      const [biltyMeta, invoices, cashTxs] = await Promise.all([
        readCloudSetting<Record<string, any>>(SETTING_KEYS.BILTY_META, {}),
        readCloudSetting<any[]>(SETTING_KEYS.INVOICES, []),
        readCloudSetting<any[]>(SETTING_KEYS.CASH_TRANSACTIONS, []),
      ]);

      let customerName = '';
      if (isSupabaseConfigured && isValidUUID(customerId)) {
        const { data: cust } = await supabase.from('customers').select('id, name').eq('id', customerId).maybeSingle();
        if (cust?.name) customerName = String(cust.name).trim().toLowerCase();
      }
      if (!customerName) {
        try {
          const pCust = await prisma.customer.findUnique({ where: { id: customerId }, select: { name: true, companyName: true } });
          if (pCust) customerName = String(pCust.companyName || pCust.name || '').trim().toLowerCase();
        } catch {}
      }

      // Sum Cashbook payments already recorded against each biltyId or invoiceId
      const cashPaidByBilty = new Map<string, number>();
      const cashPaidByInvoice = new Map<string, number>();
      for (const tx of Array.isArray(cashTxs) ? cashTxs : []) {
        if (!tx || tx.isDeleted || tx.isInternalTransfer) continue;
        const { credit } = normalizeTxCreditDebit(tx);
        if (credit <= 0) continue;
        if (tx.biltyId) {
          cashPaidByBilty.set(String(tx.biltyId), (cashPaidByBilty.get(String(tx.biltyId)) || 0) + credit);
        }
        if (tx.biltyNumber) {
          cashPaidByBilty.set(String(tx.biltyNumber), (cashPaidByBilty.get(String(tx.biltyNumber)) || 0) + credit);
        }
        if (tx.invoiceId) {
          cashPaidByInvoice.set(String(tx.invoiceId), (cashPaidByInvoice.get(String(tx.invoiceId)) || 0) + credit);
        }
      }

      const billByBilty = new Map<string, any>();
      for (const inv of Array.isArray(invoices) ? invoices : []) {
        if (!inv || inv.status === 'CANCELLED') continue;
        for (const bid of inv.biltyIds || []) {
          billByBilty.set(String(bid), inv);
        }
        for (const bno of inv.biltyNumbers || []) {
          billByBilty.set(String(bno), inv);
        }
      }

      let rawBilties: any[] = [];
      if (isSupabaseConfigured) {
        const { data } = await supabase
          .from('bilties')
          .select('*')
          .order('booking_date', { ascending: false })
          .limit(400);
        if (Array.isArray(data)) rawBilties = data;
      }

      const norm = (s: any) => String(s || '').trim().toLowerCase();
      const matched: any[] = [];

      for (const b of rawBilties) {
        const m = biltyMeta[String(b.id)] || {};
        if (b.is_deleted || m.isDeleted || String(b.status || '').toUpperCase() === 'DELETED') continue;

        const billToRecv = String(m.billTo || '').toLowerCase() === 'receiver';
        const idMatches = String(b.customer_id || m.customerId || '') === String(customerId);
        const nameMatches =
          customerName &&
          (billToRecv
            ? norm(b.receiver_name || m.receiverName) === customerName
            : norm(b.sender_name || m.senderName) === customerName);

        if (!idMatches && !nameMatches) continue;

        const bNo = String(b.manual_bilty_number || b.bilty_number || b.id);
        const linkedInv = billByBilty.get(String(b.id)) || billByBilty.get(bNo) || null;
        const totalAmount = Number(m.totalAmount ?? b.freight_amount ?? 0) || 0;
        const initialAdvance = Number(b.advance_paid ?? m.paidAmount ?? 0) || 0;
        const extraCashPaid = Math.max(
          cashPaidByBilty.get(String(b.id)) || 0,
          cashPaidByBilty.get(bNo) || 0
        );
        const paidSoFar = Math.min(totalAmount, initialAdvance + extraCashPaid);
        const remainingBalance = Math.max(0, totalAmount - paidSoFar);

        matched.push({
          biltyId: String(b.id),
          biltyNumber: bNo,
          date: normalizeTxDateKey(b.booking_date, b.created_at),
          origin: b.origin_station || m.origin || '',
          destination: b.destination_station || m.destination || '',
          totalAmount,
          paidSoFar,
          remainingBalance,
          invoiceId: linkedInv?.id || m.invoiceId || '',
          invoiceNumber: linkedInv?.invoiceNumber || m.invoiceNumber || m.salesTaxBillNumber || '',
          hasInvoice: Boolean(linkedInv?.invoiceNumber || m.invoiceNumber || m.salesTaxBillNumber),
          status: remainingBalance <= 0 && totalAmount > 0 ? 'PAID' : paidSoFar > 0 ? 'PARTIAL' : 'UNPAID',
        });
      }

      return jsonNoStore({ success: true, data: matched });
    }

    const { bookMap, allMergedTxs } = await getMergedBooksAndTxs();

    const savedOpts = await readCloudSetting<{
      cashInCategories?: string[];
      cashOutCategories?: string[];
      paymentModes?: string[];
    }>(SETTING_KEYS.CASHBOOK_CUSTOM_OPTIONS, {});
    const customOptions = {
      cashInCategories: mergeUniqueStrings(DEFAULT_CASH_IN_CATEGORIES, savedOpts.cashInCategories),
      cashOutCategories: mergeUniqueStrings(DEFAULT_CASH_OUT_CATEGORIES, savedOpts.cashOutCategories),
      paymentModes: mergeUniqueStrings(DEFAULT_PAYMENT_MODES, savedOpts.paymentModes),
    };

    // 1. SPECIFIC CASHBOOK DAY LEDGER
    if (cashBookId) {
      const book =
        bookMap.get(cashBookId) ||
        Array.from(bookMap.values()).find((b) => String(b.id).toLowerCase() === cashBookId.toLowerCase());

      if (!book) {
        return jsonNoStore(
          { success: false, error: 'Cashbook not found or has been deleted.' },
          404
        );
      }

      const seqMap = await readCloudSetting<Record<string, number>>(SETTING_KEYS.NUMBER_SEQUENCES, {});
      const bookTxs = allMergedTxs.filter((t) => String(t.cashBookId) === String(book.id));
      const openBal = Number(book.openingBalance) || 0;

      // Full chronological running balance (never shows 0 due to missing field!)
      const computed = computeCashbookLedger(openBal, bookTxs);
      const monthlySummary = computeMonthlyCashbookSummary(openBal, bookTxs, requestedMonth);
      const seqKey = `cbVoucherNext_${book.id}`;
      const nextVoucherNumber = computeNextCashbookVoucherId(bookTxs, seqMap[seqKey] || 1);

      const enriched = computed.displayRows.map((t: any) => ({
        ...t,
        expenseFolder: t.expenseFolder || inferExpenseFolder(t.category, t.credit > 0, t.targetAccountType),
      }));

      let filtered = [...enriched];

      if (search) {
        filtered = filtered.filter((t: any) =>
          t.description?.toLowerCase().includes(search) ||
          t.accountPerson?.toLowerCase().includes(search) ||
          t.party?.toLowerCase().includes(search) ||
          t.targetAccountName?.toLowerCase().includes(search) ||
          String(t.voucherNumber || '').toLowerCase().includes(search) ||
          String(t.supplierBillNumber || '').toLowerCase().includes(search) ||
          t.category?.toLowerCase().includes(search) ||
          t.expenseFolder?.toLowerCase().includes(search) ||
          t.vehicleNumber?.toLowerCase().includes(search) ||
          t.driverName?.toLowerCase().includes(search) ||
          t.challanNumber?.toLowerCase().includes(search) ||
          t.biltyNumber?.toLowerCase().includes(search) ||
          t.invoiceNumber?.toLowerCase().includes(search) ||
          t.customer?.name?.toLowerCase().includes(search) ||
          t.customer?.companyName?.toLowerCase().includes(search) ||
          t.notes?.toLowerCase().includes(search)
        );
      }

      if (category && category !== 'ALL') {
        filtered = filtered.filter((t: any) => String(t.category || '').toLowerCase() === category.toLowerCase());
      }
      if (expenseFolder && expenseFolder !== 'ALL') {
        filtered = filtered.filter((t: any) => String(t.expenseFolder || '').toLowerCase() === expenseFolder.toLowerCase());
      }
      if (paymentMethod && paymentMethod !== 'ALL') {
        filtered = filtered.filter((t: any) => String(t.paymentMethod || '').toLowerCase() === paymentMethod.toLowerCase());
      }
      if (typeFilter === 'IN') {
        filtered = filtered.filter((t: any) => Number(t.credit || 0) > 0);
      } else if (typeFilter === 'OUT') {
        filtered = filtered.filter((t: any) => Number(t.debit || 0) > 0);
      }
      if (startDate) {
        filtered = filtered.filter((t: any) => (t.dateKey || normalizeTxDateKey(t.date, t.createdAt)) >= startDate);
      }
      if (endDate) {
        filtered = filtered.filter((t: any) => (t.dateKey || normalizeTxDateKey(t.date, t.createdAt)) <= endDate);
      }

      const filteredCredits = filtered.reduce((acc, t) => acc + (Number(t.credit) || 0), 0);
      const filteredDebits = filtered.reduce((acc, t) => acc + (Number(t.debit) || 0), 0);

      return jsonNoStore({
        success: true,
        data: {
          ...book,
          openingBalance: openBal,
          currentBalance: computed.currentBalance,
          totalCredits: filteredCredits,
          totalDebits: filteredDebits,
          allCredits: computed.totalCredits,
          allDebits: computed.totalDebits,
          netMovement: filteredCredits - filteredDebits,
          transactionCount: filtered.length,
          totalTransactionCount: computed.chronological.length,
          nextVoucherNumber,
          monthlySummary,
          transactions: filtered,
        },
        customOptions,
      });
    }

    // 2. LIST ALL ACTIVE (OR ARCHIVED) CASHBOOKS WITH GENUINE MONTHLY ROLLUPS
    const list: any[] = [];
    const seenIds = new Set<string>();
    const seenNormNames = new Set<string>();

    for (const b of Array.from(bookMap.values())) {
      if (!b || !b.id || !b.name) continue;
      const st = String(b.status || 'ACTIVE').toUpperCase();
      if (st === 'DELETED') continue;
      if (statusParam === 'ARCHIVED') {
        if (st !== 'ARCHIVED') continue;
      } else if (!includeArchived && st === 'ARCHIVED') {
        continue;
      }

      const idKey = String(b.id).trim().toLowerCase();
      const normName = String(b.name).trim().toLowerCase();
      if (seenIds.has(idKey) || seenNormNames.has(normName)) continue;
      seenIds.add(idKey);
      seenNormNames.add(normName);

      const bookTxs = allMergedTxs.filter((t) => String(t.cashBookId) === String(b.id));
      const openBal = Number(b.openingBalance) || 0;
      const ledger = computeCashbookLedger(openBal, bookTxs);
      const monthly = computeMonthlyCashbookSummary(openBal, bookTxs, requestedMonth);

      list.push({
        id: b.id,
        name: b.name,
        city: b.city || 'Lahore',
        description: b.description || `Operating cashbook for ${b.city || 'Lahore'}`,
        operatorName: b.operatorName || '',
        officeAddress: b.officeAddress || '',
        openingBalance: openBal,
        totalCredits: ledger.totalCredits,
        totalDebits: ledger.totalDebits,
        currentBalance: ledger.currentBalance,
        transactionCount: bookTxs.length,
        previousMonthBalance: monthly.previousMonthBalance,
        monthCashIn: monthly.monthCashIn,
        monthCashOut: monthly.monthCashOut,
        monthClosingBalance: monthly.monthClosingBalance,
        monthOperatingIn: monthly.monthOperatingIn,
        monthOperatingOut: monthly.monthOperatingOut,
        monthEntryCount: monthly.monthEntryCount,
        hasIncompleteDates: monthly.hasIncompleteDates,
        month: monthly.month,
        status: st,
        updatedAt: b.updatedAt || b.createdAt || new Date().toISOString(),
      });
    }

    return jsonNoStore({
      success: true,
      month: requestedMonth,
      data: list,
      customOptions,
    });
  } catch (error: any) {
    console.error('Error fetching cashbooks:', error);
    return jsonNoStore(
      { success: false, error: error?.message || 'Failed to load Cashbooks from database' },
      500
    );
  }
}

export async function POST(request: Request) {
  try {
    const auth = await validateAdminPermission(request, 'cash_books');
    if (auth.errorResponse) return auth.errorResponse;

    const body = await request.json();
    const { action, idempotencyKey } = body;

    // 1. CREATE NEW CASHBOOK
    if (action === 'CREATE_BOOK') {
      const { name, city, description, openingBalance = 0, operatorName, officeAddress } = body;
      if (!name || !city) {
        return jsonNoStore({ success: false, error: 'Name and city are required' }, 400);
      }
      const cleanName = String(name).trim();
      const normName = cleanName.toLowerCase();
      const openBal = parseFloat(String(openingBalance)) || 0;

      const { bookMap } = await getMergedBooksAndTxs();
      const dup = Array.from(bookMap.values()).find(
        (b) => String(b.name || '').trim().toLowerCase() === normName && b.status !== 'DELETED'
      );
      if (dup) {
        return jsonNoStore({
          success: false,
          error: `A Cashbook named "${dup.name}" already exists.`,
        }, 409);
      }

      let newBook: any = null;
      try {
        newBook = await prisma.cashBook.create({
          data: {
            name: cleanName,
            city: String(city).trim(),
            description: description || `Operating cashbook for ${city}`,
            openingBalance: openBal,
            status: 'ACTIVE',
          },
        });
      } catch {}

      const bookToSave = newBook
        ? { ...newBook, operatorName, officeAddress, currentBalance: openBal, totalCredits: 0, totalDebits: 0, transactionCount: 0 }
        : {
            id: `cb-${Date.now()}`,
            name: cleanName,
            city: String(city).trim(),
            operatorName: operatorName || '',
            officeAddress: officeAddress || '',
            description: description || `Operating cashbook for ${city}`,
            openingBalance: openBal,
            totalCredits: 0,
            totalDebits: 0,
            currentBalance: openBal,
            transactionCount: 0,
            status: 'ACTIVE',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          };

      const cloudBooks = await readCloudSetting<any[]>(SETTING_KEYS.CUSTOM_CASH_BOOKS, []);
      cloudBooks.push(bookToSave);
      const saved = await writeCloudSetting(SETTING_KEYS.CUSTOM_CASH_BOOKS, cloudBooks);
      if (!saved.success) {
        return jsonNoStore({ success: false, error: saved.error || 'Failed to persist new Cashbook' }, 500);
      }
      saveCentralRecord('cashBooks', bookToSave);

      return jsonNoStore({ success: true, message: 'Cashbook created successfully', data: bookToSave });
    }

    // 2. ARCHIVE CASHBOOK (AUTHORIZED SESSION — PRESERVES 100% HISTORY & REPORTS)
    if (action === 'ARCHIVE_BOOK') {
      const targetId = String(body.cashBookId || body.id || '').trim();
      if (!targetId) {
        return jsonNoStore({ success: false, error: 'Cashbook ID is required' }, 400);
      }

      const { bookMap, cloudBooks, deletedIdSet } = await getMergedBooksAndTxs();
      if (deletedIdSet.has(targetId)) {
        return jsonNoStore({ success: false, error: 'Cashbook was permanently deleted and cannot be archived.' }, 404);
      }
      const targetBook = bookMap.get(targetId);
      if (!targetBook) {
        return jsonNoStore({ success: false, error: 'Cashbook not found' }, 404);
      }
      if (String(targetBook.status || '').toUpperCase() === 'ARCHIVED') {
        return jsonNoStore({
          success: true,
          archived: true,
          message: `"${targetBook.name}" is already archived.`,
          data: targetBook,
        });
      }

      try {
        await prisma.cashBook.update({ where: { id: targetId }, data: { status: 'ARCHIVED' } });
      } catch {}

      const updatedList = [...cloudBooks];
      const idx = updatedList.findIndex((b: any) => String(b.id) === targetId);
      const archivedRecord = {
        ...targetBook,
        status: 'ARCHIVED',
        archivedAt: new Date().toISOString(),
        archivedBy: auth.user.email,
      };
      delete archivedRecord.transactions;
      if (idx >= 0) {
        updatedList[idx] = { ...updatedList[idx], ...archivedRecord };
      } else {
        updatedList.push(archivedRecord);
      }
      const saved = await writeCloudSetting(SETTING_KEYS.CUSTOM_CASH_BOOKS, updatedList);
      if (!saved.success) {
        return jsonNoStore({ success: false, error: saved.error || 'Failed to archive Cashbook in cloud' }, 500);
      }
      updateCentralRecord('cashBooks', targetId, { status: 'ARCHIVED' });

      return jsonNoStore({
        success: true,
        archived: true,
        message: `"${targetBook.name}" archived safely. Opening balance, transactions, vouchers, and financial reports remain preserved.`,
        data: archivedRecord,
      });
    }

    // 3. RESTORE ARCHIVED CASHBOOK (REVERSES ARCHIVE WITHOUT DUPLICATING TRANSACTIONS)
    if (action === 'RESTORE_BOOK') {
      const targetId = String(body.cashBookId || body.id || '').trim();
      if (!targetId) {
        return jsonNoStore({ success: false, error: 'Cashbook ID is required' }, 400);
      }

      const [cloudBooks, deletedIds] = await Promise.all([
        readCloudSetting<any[]>(SETTING_KEYS.CUSTOM_CASH_BOOKS, []),
        readCloudSetting<string[]>(SETTING_KEYS.CASHBOOK_DELETED_IDS, []),
      ]);

      if ((Array.isArray(deletedIds) ? deletedIds : []).map((d) => String(d).trim()).includes(targetId)) {
        return jsonNoStore({ success: false, error: 'Permanently deleted empty Cashbooks cannot be restored.' }, 400);
      }

      const targetCloud = (Array.isArray(cloudBooks) ? cloudBooks : []).find(
        (b: any) => String(b?.id || '').trim() === targetId
      );
      if (targetCloud && String(targetCloud.status || '').toUpperCase() === 'DELETED') {
        return jsonNoStore({ success: false, error: 'Permanently deleted empty Cashbooks cannot be restored.' }, 400);
      }

      try {
        await prisma.cashBook.update({ where: { id: targetId }, data: { status: 'ACTIVE' } });
      } catch {}

      const updatedAt = new Date().toISOString();
      const idx = (Array.isArray(cloudBooks) ? cloudBooks : []).findIndex(
        (b: any) => String(b?.id || '').trim() === targetId
      );
      const nextBooks = [...(Array.isArray(cloudBooks) ? cloudBooks : [])];
      if (idx >= 0) {
        nextBooks[idx] = {
          ...nextBooks[idx],
          status: 'ACTIVE',
          restoredAt: updatedAt,
          restoredBy: auth.user.email,
        };
      } else {
        const defaultBook = DEFAULT_CASH_BOOKS.find((d) => String(d.id) === targetId);
        if (!defaultBook) {
          return jsonNoStore({ success: false, error: 'Archived Cashbook not found.' }, 404);
        }
        nextBooks.push({
          ...defaultBook,
          status: 'ACTIVE',
          restoredAt: updatedAt,
          restoredBy: auth.user.email,
        });
      }

      const saved = await writeCloudSetting(SETTING_KEYS.CUSTOM_CASH_BOOKS, nextBooks);
      if (!saved.success) {
        return jsonNoStore({ success: false, error: saved.error || 'Failed to restore Cashbook' }, 500);
      }
      updateCentralRecord('cashBooks', targetId, { status: 'ACTIVE' });

      return jsonNoStore({
        success: true,
        message: 'Cashbook restored cleanly with all historical vouchers & balances intact.',
        data: { id: targetId, status: 'ACTIVE' },
      });
    }

    // 4. ADD CUSTOM CATEGORY OR PAYMENT MODE (Part 14 / Page 14)
    if (action === 'ADD_CUSTOM_OPTION') {
      const { optionType, value } = body;
      const cleanVal = String(value || '').trim();
      if (!cleanVal || cleanVal.length < 2) {
        return jsonNoStore({ success: false, error: 'Please enter a valid name (at least 2 characters).' }, 400);
      }
      const savedOpts = await readCloudSetting<{
        cashInCategories?: string[];
        cashOutCategories?: string[];
        paymentModes?: string[];
      }>(SETTING_KEYS.CASHBOOK_CUSTOM_OPTIONS, {});

      if (optionType === 'cashInCategory') {
        const combined = mergeUniqueStrings(DEFAULT_CASH_IN_CATEGORIES, savedOpts.cashInCategories);
        if (combined.some((x) => x.toLowerCase() === cleanVal.toLowerCase())) {
          return jsonNoStore({ success: false, error: `Category "${cleanVal}" already exists.` }, 409);
        }
        savedOpts.cashInCategories = [...(savedOpts.cashInCategories || []), cleanVal];
      } else if (optionType === 'cashOutCategory') {
        const combined = mergeUniqueStrings(DEFAULT_CASH_OUT_CATEGORIES, savedOpts.cashOutCategories);
        if (combined.some((x) => x.toLowerCase() === cleanVal.toLowerCase())) {
          return jsonNoStore({ success: false, error: `Category "${cleanVal}" already exists.` }, 409);
        }
        savedOpts.cashOutCategories = [...(savedOpts.cashOutCategories || []), cleanVal];
      } else if (optionType === 'paymentMode') {
        const combined = mergeUniqueStrings(DEFAULT_PAYMENT_MODES, savedOpts.paymentModes);
        if (combined.some((x) => x.toLowerCase() === cleanVal.toLowerCase())) {
          return jsonNoStore({ success: false, error: `Payment mode "${cleanVal}" already exists.` }, 409);
        }
        savedOpts.paymentModes = [...(savedOpts.paymentModes || []), cleanVal.toUpperCase()];
      } else {
        return jsonNoStore({ success: false, error: 'Unsupported optionType' }, 400);
      }

      const writeRes = await writeCloudSetting(SETTING_KEYS.CASHBOOK_CUSTOM_OPTIONS, savedOpts);
      if (!writeRes.success) {
        return jsonNoStore({ success: false, error: writeRes.error || 'Failed to save custom option' }, 500);
      }

      return jsonNoStore({
        success: true,
        message: `"${cleanVal}" added cleanly.`,
        data: {
          cashInCategories: mergeUniqueStrings(DEFAULT_CASH_IN_CATEGORIES, savedOpts.cashInCategories),
          cashOutCategories: mergeUniqueStrings(DEFAULT_CASH_OUT_CATEGORIES, savedOpts.cashOutCategories),
          paymentModes: mergeUniqueStrings(DEFAULT_PAYMENT_MODES, savedOpts.paymentModes),
        },
      });
    }

    // 5. CREATE TRANSACTION (WITH IDEMPOTENCY, SEQUENTIAL VOUCHER ID 1,2,3..., SEPARATE SUPPLIER SLIP #, AND SUB-LEDGER SYNC)
    if (idempotencyKey) {
      const idem = await checkAndMarkIdempotencyKey(String(idempotencyKey));
      if (idem.isDuplicate && idem.previousResult) {
        return jsonNoStore({
          success: true,
          message: 'Duplicate transaction prevented cleanly (idempotent).',
          data: idem.previousResult,
          idempotent: true,
        });
      }
    }

    const {
      cashBookId,
      type = 'IN',
      amount = 0,
      date,
      supplierBillNumber,
      category,
      expenseFolder: rawExpenseFolder,
      party,
      accountPerson,
      description,
      paymentMethod = 'CASH',
      notes,
      targetAccountType = 'NONE',
      targetAccountId,
      targetAccountName,
      targetCashBookId,
      customerId: rawCustomerId,
      vehicleId: rawVehicleId,
      vehicleNumber: rawVehicleNumber,
      driverId: rawDriverId,
      driverName: rawDriverName,
      biltyId,
      biltyNumber: rawBiltyNumber,
      invoiceId: rawInvoiceId,
      invoiceNumber: rawInvoiceNumber,
      challanId,
      challanNumber: rawChallanNumber,
      route,
      attachment,
    } = body;

    if (!cashBookId) {
      return jsonNoStore({ success: false, error: 'Cashbook ID is required' }, 400);
    }

    const numAmount = parseFloat(String(amount));
    if (isNaN(numAmount) || numAmount <= 0) {
      return jsonNoStore({ success: false, error: 'Valid amount greater than 0 is required' }, 400);
    }

    const { bookMap, allMergedTxs, deletedIdSet } = await getMergedBooksAndTxs();
    if (activeCashbookLocks.has(String(cashBookId)) || (targetCashBookId && activeCashbookLocks.has(String(targetCashBookId)))) {
      return jsonNoStore({ success: false, error: 'Selected Cashbook is currently being deleted or archived. Please refresh and try again.' }, 409);
    }
    if (deletedIdSet.has(String(cashBookId))) {
      return jsonNoStore({ success: false, error: 'Selected Cashbook was permanently deleted.' }, 404);
    }
    const sourceBook = bookMap.get(cashBookId);
    if (!sourceBook) {
      return jsonNoStore({ success: false, error: 'Selected Cashbook does not exist or was deleted.' }, 404);
    }
    if (String(sourceBook.status || '').toUpperCase() === 'ARCHIVED') {
      return jsonNoStore({ success: false, error: 'Cannot post to an archived Cashbook. Restore it first.' }, 400);
    }

    if (targetAccountType === 'CASH_BOOK_TRANSFER') {
      const destBook = targetCashBookId ? bookMap.get(targetCashBookId) : null;
      if (!targetCashBookId || targetCashBookId === cashBookId || !destBook || deletedIdSet.has(String(targetCashBookId))) {
        return jsonNoStore({ success: false, error: 'Please select a valid active destination Cashbook for transfer.' }, 400);
      }
      if (String(destBook.status || '').toUpperCase() === 'ARCHIVED') {
        return jsonNoStore({ success: false, error: 'Destination Cashbook is archived.' }, 400);
      }
    }

    const isCashIn = type === 'IN' || type === 'CREDIT';
    const credit = isCashIn ? numAmount : 0;
    const debit = isCashIn ? 0 : numAmount;
    const txDate = normalizeTxDateKey(date) || new Date().toISOString().slice(0, 10);

    // Server-side per-Cashbook sequential integer Voucher ID ("1", "2", "3", ...) — completely separate from Supplier Bill/Slip #!
    const existingTxs = await readCloudSetting<any[]>(SETTING_KEYS.CASH_TRANSACTIONS, []);
    const seqMap = await readCloudSetting<Record<string, number>>(SETTING_KEYS.NUMBER_SEQUENCES, {});
    const srcBookTxs = allMergedTxs.filter((t) => String(t.cashBookId) === String(cashBookId));
    const seqKey = `cbVoucherNext_${cashBookId}`;
    const vch = computeNextCashbookVoucherId(srcBookTxs, seqMap[seqKey] || 1);
    const cleanSupplierBill = String(supplierBillNumber || '').trim() || null;

    const sourceBookName = sourceBook.name || cashBookId;
    const customerId = rawCustomerId || (targetAccountType === 'CUSTOMER' ? targetAccountId : undefined);
    const driverId = rawDriverId || (targetAccountType === 'DRIVER' ? targetAccountId : undefined);
    const vehicleId = rawVehicleId || (targetAccountType === 'COMPANY_VEHICLE_TRIP' ? targetAccountId : undefined);

    const resolvedParty =
      targetAccountName ||
      party ||
      accountPerson ||
      (isCashIn ? 'Counter Receipt' : 'Direct Expense');
    const resolvedFolder =
      rawExpenseFolder || inferExpenseFolder(category, isCashIn, targetAccountType);
    const isInternalTransfer = targetAccountType === 'CASH_BOOK_TRANSFER';
    const defaultDesc = isInternalTransfer
      ? `Transfer (${sourceBookName} → ${targetAccountName || targetCashBookId})`
      : isCashIn
      ? `${category || 'Cash IN'} from ${resolvedParty}${rawBiltyNumber ? ` • Bilty #${rawBiltyNumber}` : ''}`
      : `${category || resolvedFolder}${rawVehicleNumber ? ` • ${rawVehicleNumber}` : ''}${rawBiltyNumber ? ` • Bilty #${rawBiltyNumber}` : ''}`;

    const txId = `cbt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    let pairedTxId: string | undefined;
    let pairedVch: string | undefined;

    const newTx: any = {
      id: txId,
      idempotencyKey: idempotencyKey || null,
      cashBookId,
      cashBookName: sourceBookName,
      bookName: sourceBookName,
      type: isCashIn ? 'IN' : 'OUT',
      txType: isCashIn ? 'CREDIT' : 'DEBIT',
      date: txDate,
      voucherNumber: vch, // Sequential per-book display ID: 1, 2, 3...
      supplierBillNumber: cleanSupplierBill, // Separate vendor bill / receipt slip #
      category: category || (isCashIn ? 'Freight Collection' : resolvedFolder),
      expenseFolder: resolvedFolder,
      party: resolvedParty,
      accountPerson: resolvedParty,
      description: String(description || '').trim() || defaultDesc,
      amount: numAmount,
      debit,
      credit,
      paymentMethod: paymentMethod || 'CASH',
      notes: notes || null,
      targetAccountType,
      targetAccountId: targetAccountId || customerId || driverId || vehicleId || null,
      linkedAccountId: targetAccountId || customerId || driverId || vehicleId || null,
      targetAccountName: targetAccountName || resolvedParty,
      linkedAccountName: targetAccountName || resolvedParty,
      targetCashBookId: targetCashBookId || null,
      isInternalTransfer,
      linkedTxId: null,
      customerId: customerId || null,
      vehicleId: vehicleId || null,
      vehicleNumber: rawVehicleNumber || null,
      driverId: driverId || null,
      driverName: rawDriverName || (targetAccountType === 'DRIVER' ? targetAccountName : null) || null,
      biltyId: biltyId || null,
      biltyNumber: rawBiltyNumber || null,
      invoiceId: rawInvoiceId || null,
      invoiceNumber: rawInvoiceNumber || null,
      challanId: challanId || null,
      challanNumber: rawChallanNumber || null,
      route: route || null,
      attachment: attachment || null,
      auditTrail: [],
      createdBy: auth.user.email,
      createdAt: new Date().toISOString(),
    };

    const nextTxs = [...existingTxs, newTx];
    const nextSeqMap = { ...seqMap, [seqKey]: parseInt(vch, 10) + 1 };

    // INTER-CASHBOOK TRANSFER: atomic paired entry in destination book with its own clean sequential Voucher ID
    if (isInternalTransfer && targetCashBookId) {
      const destBook = bookMap.get(targetCashBookId)!;
      const destBookTxs = allMergedTxs.filter((t) => String(t.cashBookId) === String(targetCashBookId));
      const destSeqKey = `cbVoucherNext_${targetCashBookId}`;
      pairedVch = computeNextCashbookVoucherId(destBookTxs, seqMap[destSeqKey] || 1);
      pairedTxId = `cbt-${Date.now() + 1}-${Math.random().toString(36).slice(2, 6)}`;
      newTx.linkedTxId = pairedTxId;

      const pairedTx: any = {
        id: pairedTxId,
        cashBookId: targetCashBookId,
        cashBookName: destBook.name || targetCashBookId,
        bookName: destBook.name || targetCashBookId,
        type: isCashIn ? 'OUT' : 'IN',
        txType: isCashIn ? 'DEBIT' : 'CREDIT',
        date: txDate,
        voucherNumber: pairedVch,
        supplierBillNumber: cleanSupplierBill,
        category: 'Inter-Cash-Book Transfer In',
        expenseFolder: 'Internal Transfer',
        party: sourceBookName,
        accountPerson: sourceBookName,
        description: `Transfer IN from ${sourceBookName}${notes ? ` (${notes})` : ''}`,
        amount: numAmount,
        debit: isCashIn ? numAmount : 0,
        credit: isCashIn ? 0 : numAmount,
        paymentMethod: paymentMethod || 'CASH',
        notes: notes || `Paired transfer from ${sourceBookName} (Ref Voucher #${vch})`,
        targetAccountType: 'CASH_BOOK_TRANSFER',
        targetAccountId: cashBookId,
        linkedAccountId: cashBookId,
        targetAccountName: sourceBookName,
        linkedAccountName: sourceBookName,
        targetCashBookId: cashBookId,
        isInternalTransfer: true,
        linkedTxId: txId,
        transferPairRef: `${vch}->${pairedVch}`,
        attachment: attachment || null,
        auditTrail: [],
        createdBy: auth.user.email,
        createdAt: new Date().toISOString(),
      };
      newTx.transferPairRef = `${vch}->${pairedVch}`;
      nextTxs.push(pairedTx);
      nextSeqMap[destSeqKey] = parseInt(pairedVch, 10) + 1;
      saveCentralRecord('cashTransactions', pairedTx);
    }

    const writeTxRes = await writeCloudSetting(SETTING_KEYS.CASH_TRANSACTIONS, nextTxs);
    if (!writeTxRes.success) {
      return jsonNoStore(
        { success: false, error: writeTxRes.error || 'Failed to persist Cashbook entry in cloud database.' },
        500
      );
    }
    await writeCloudSetting(SETTING_KEYS.NUMBER_SEQUENCES, nextSeqMap).catch(() => {});
    saveCentralRecord('cashTransactions', newTx);

    // Compute exact post-save chronological running balance for immediate return
    const updatedSrcBookTxs = nextTxs.filter((t) => !t.isDeleted && String(t.cashBookId) === String(cashBookId));
    const computedAfter = computeCashbookLedger(Number(sourceBook.openingBalance) || 0, updatedSrcBookTxs);
    const savedRowWithRunning = computedAfter.displayRows.find((r) => r.id === txId) || newTx;

    // PROPAGATE TO LINKED CLOUD LEDGER (STRICTLY ONE INTENDED SUB-LEDGER!)
    try {
      // 1) CUSTOMER INVOICE PAYMENT SYNC (when Invoice linked on Cash IN)
      if (isCashIn && targetAccountType === 'CUSTOMER' && rawInvoiceId) {
        const invoices = await readCloudSetting<any[]>(SETTING_KEYS.INVOICES, []);
        const invIdx = invoices.findIndex((i: any) => String(i.id) === String(rawInvoiceId));
        if (invIdx >= 0) {
          const inv = { ...invoices[invIdx] };
          const alreadyLogged = Array.isArray(inv.payments) && inv.payments.some((p: any) => p.cashTxId === txId);
          if (!alreadyLogged) {
            const nextPaid = (Number(inv.paidAmount) || 0) + numAmount;
            inv.paidAmount = nextPaid;
            inv.remainingBalance = Math.max(0, (Number(inv.grandTotal) || 0) - nextPaid);
            inv.status = inv.remainingBalance <= 0 ? 'PAID' : 'PARTIAL';
            inv.payments = [
              ...(inv.payments || []),
              {
                id: `pay-cb-${Date.now()}`,
                cashTxId: txId,
                date: txDate,
                amount: numAmount,
                method: paymentMethod || 'CASH',
                cashBookId,
                reference: `Cashbook Voucher #${vch}`,
                notes: notes || '',
              },
            ];
            inv.updatedAt = new Date().toISOString();
            invoices[invIdx] = inv;
            await writeCloudSetting(SETTING_KEYS.INVOICES, invoices);
          }
        }
      }

      // 2) DRIVER LEDGER
      if (targetAccountType === 'DRIVER' && (driverId || targetAccountId)) {
        const dId = String(driverId || targetAccountId);
        const drvLedger = await readCloudSetting<any[]>(SETTING_KEYS.DRIVER_LEDGER, []);
        if (!drvLedger.some((e: any) => String(e.linkedCashTxId || '') === txId)) {
          const catLow = String(category || '').toLowerCase();
          const drvEntryType = isCashIn
            ? 'RETURN'
            : catLow.includes('salary')
            ? 'SALARY_PAID'
            : catLow.includes('allowance')
            ? 'TRIP_ALLOWANCE'
            : 'CASH_ADVANCE';
          drvLedger.push({
            id: `dl-${Date.now()}`,
            driverId: dId,
            driverName: rawDriverName || targetAccountName || resolvedParty,
            date: txDate,
            type: drvEntryType,
            description: newTx.description,
            credit: 0,
            debit: isCashIn ? 0 : numAmount,
            returnAmount: isCashIn ? numAmount : 0,
            amount: numAmount,
            voucherNumber: vch,
            cashBookId,
            cashBookName: sourceBookName,
            linkedCashTxId: txId,
            createdAt: new Date().toISOString(),
            createdBy: auth.user.email,
          });
          await writeCloudSetting(SETTING_KEYS.DRIVER_LEDGER, drvLedger);
        }
      }

      // 3) MARKET VEHICLE OR BROKER LEDGER
      if (targetAccountType === 'MARKET_VEHICLE' || targetAccountType === 'BROKER') {
        const mList = await readCloudSetting<any[]>(SETTING_KEYS.MARKET_VEHICLES, []);
        const targetTruck = String(rawVehicleNumber || '').trim().toLowerCase();
        const targetBroker = String(targetAccountName || resolvedParty || '').trim().toLowerCase();
        const matchedIdx = mList.findIndex(
          (m: any) =>
            (targetAccountId && String(m.id) === String(targetAccountId)) ||
            (targetTruck && String(m.vehicleNumber || '').trim().toLowerCase() === targetTruck) ||
            (targetAccountType === 'BROKER' && targetBroker && String(m.brokerName || '').trim().toLowerCase() === targetBroker)
        );

        const payRecord = {
          id: `mvp-${Date.now()}`,
          date: txDate,
          amount: isCashIn ? -numAmount : numAmount,
          voucherNumber: vch,
          cashBookId,
          cashBookName: sourceBookName,
          description: newTx.description,
          paymentMethod,
          linkedCashTxId: txId,
          createdBy: auth.user.email,
        };

        if (matchedIdx >= 0) {
          const item = { ...mList[matchedIdx] };
          const already = Array.isArray(item.payments) && item.payments.some((p: any) => p.linkedCashTxId === txId);
          if (!already) {
            const delta = isCashIn ? -numAmount : numAmount;
            item.totalAdvancePaid = (Number(item.totalAdvancePaid) || 0) + delta;
            item.totalBalanceDue = Math.max(0, (Number(item.totalFreight) || 0) - item.totalAdvancePaid);
            item.payments = Array.isArray(item.payments) ? [...item.payments, payRecord] : [payRecord];
            item.updatedAt = new Date().toISOString();
            mList[matchedIdx] = item;
            await writeCloudSetting(SETTING_KEYS.MARKET_VEHICLES, mList);
          }
        } else {
          mList.push({
            id: targetAccountId || `mv-${Date.now()}`,
            vehicleNumber: rawVehicleNumber || targetAccountName || resolvedParty,
            brokerName: targetAccountType === 'BROKER' ? (targetAccountName || resolvedParty) : '',
            ownerName: targetAccountName || resolvedParty,
            totalChakars: 0,
            totalFreight: 0,
            totalAdvancePaid: isCashIn ? 0 : numAmount,
            totalBalanceDue: 0,
            payments: [payRecord],
            createdAt: new Date().toISOString(),
          });
          await writeCloudSetting(SETTING_KEYS.MARKET_VEHICLES, mList);
        }
      }

      // 4) COMPANY VEHICLE TRIP / EXPENSE LEDGER (only if targetAccountType === 'COMPANY_VEHICLE_TRIP')
      if (targetAccountType === 'COMPANY_VEHICLE_TRIP' && (vehicleId || targetAccountId)) {
        const vId = String(vehicleId || targetAccountId);
        const vAcc = await readCloudSetting<Record<string, any>>(SETTING_KEYS.VEHICLE_ACCOUNTING, {});
        const current = vAcc[vId] || { trips: [], expenses: [] };
        current.expenses = Array.isArray(current.expenses) ? [...current.expenses] : [];
        if (!current.expenses.some((e: any) => String(e.linkedCashTxId || '') === txId)) {
          current.expenses.push({
            id: `ve-${Date.now()}`,
            date: txDate,
            category: resolvedFolder,
            description: `${newTx.description} (via ${sourceBookName})`,
            amount: isCashIn ? -numAmount : numAmount,
            paidAmount: isCashIn ? 0 : numAmount,
            creditAmount: 0,
            vendor: resolvedParty,
            voucherNumber: vch,
            cashBookId,
            cashBookName: sourceBookName,
            linkedCashTxId: txId,
            createdAt: new Date().toISOString(),
            createdBy: auth.user.email,
          });
          vAcc[vId] = current;
          await writeCloudSetting(SETTING_KEYS.VEHICLE_ACCOUNTING, vAcc);
        }
      }

      // 5) STAFF / EMPLOYEE PAYROLL LEDGER
      if (targetAccountType === 'STAFF_EMPLOYEE' && targetAccountId) {
        const staffList = await readCloudSetting<any[]>(SETTING_KEYS.STAFF_EMPLOYEES, []);
        const idx = staffList.findIndex((s: any) => String(s.id) === String(targetAccountId));
        if (idx >= 0) {
          const curLedger = Array.isArray(staffList[idx].ledger) ? staffList[idx].ledger : [];
          if (!curLedger.some((e: any) => String(e.linkedCashTxId || '') === txId)) {
            const entry = {
              id: `sl-${Date.now()}`,
              date: txDate,
              type: isCashIn ? 'ADVANCE_RETURN' : 'PAYMENT_OR_ADVANCE',
              description: newTx.description,
              credit: isCashIn ? numAmount : 0,
              debit: isCashIn ? 0 : numAmount,
              voucherNumber: vch,
              cashBookId,
              cashBookName: sourceBookName,
              linkedCashTxId: txId,
            };
            staffList[idx].ledger = [...curLedger, entry];
            staffList[idx].currentBalance = (Number(staffList[idx].currentBalance) || 0) + (isCashIn ? numAmount : -numAmount);
            staffList[idx].updatedAt = new Date().toISOString();
            await writeCloudSetting(SETTING_KEYS.STAFF_EMPLOYEES, staffList);
          }
        }
      }

      // 6) SUPPLIER / VENDOR LEDGER
      if (targetAccountType === 'SUPPLIER' && targetAccountId) {
        const supList = await readCloudSetting<any[]>(SETTING_KEYS.SUPPLIERS, []);
        const idx = supList.findIndex((s: any) => String(s.id) === String(targetAccountId));
        if (idx >= 0) {
          const curLedger = Array.isArray(supList[idx].ledger) ? supList[idx].ledger : [];
          if (!curLedger.some((e: any) => String(e.linkedCashTxId || '') === txId)) {
            const entry = {
              id: `spl-${Date.now()}`,
              date: txDate,
              type: isCashIn ? 'REFUND' : 'PAYMENT',
              description: newTx.description,
              credit: isCashIn ? numAmount : 0,
              debit: isCashIn ? 0 : numAmount,
              voucherNumber: vch,
              cashBookId,
              cashBookName: sourceBookName,
              linkedCashTxId: txId,
            };
            supList[idx].ledger = [...curLedger, entry];
            supList[idx].currentBalance = (Number(supList[idx].currentBalance) || 0) + (isCashIn ? numAmount : -numAmount);
            supList[idx].updatedAt = new Date().toISOString();
            await writeCloudSetting(SETTING_KEYS.SUPPLIERS, supList);
          }
        }
      }

      // 7) CHALLAN EXPENSE SYNC (authoritative link by challanId + linkedCashTxId, zero duplicate!)
      if (challanId && !isCashIn && targetAccountType !== 'CASH_BOOK_TRANSFER') {
        const cMeta = await readCloudSetting<Record<string, any>>(SETTING_KEYS.CHALLAN_META, {});
        const curMeta = cMeta[challanId] || {};
        const expList = Array.isArray(curMeta.cashExpenses) ? curMeta.cashExpenses : [];
        if (!expList.some((e: any) => String(e.linkedCashTxId || '') === txId)) {
          curMeta.cashExpenses = [
            ...expList,
            {
              linkedCashTxId: txId,
              date: txDate,
              amount: numAmount,
              category: newTx.category,
              biltyId: biltyId || null,
              biltyNumber: rawBiltyNumber || null,
              voucherNumber: vch,
              cashBookId,
              cashBookName: sourceBookName,
              description: newTx.description,
            },
          ];
          const catLow = String(category || '').toLowerCase();
          if (catLow.includes('diesel') || catLow.includes('fuel') || catLow.includes('maintenance') || catLow.includes('tyre')) {
            curMeta.vehicleExpense = (Number(curMeta.vehicleExpense) || 0) + numAmount;
          } else if (catLow.includes('labour') || catLow.includes('labor')) {
            curMeta.labourCost = (Number(curMeta.labourCost) || 0) + numAmount;
          } else {
            curMeta.otherExpenses = (Number(curMeta.otherExpenses) || 0) + numAmount;
          }
          cMeta[challanId] = curMeta;
          await writeCloudSetting(SETTING_KEYS.CHALLAN_META, cMeta);
        }
      }
    } catch (syncErr) {
      console.warn('Linked ledger sync warning:', syncErr);
    }

    if (idempotencyKey) {
      await recordIdempotencyResult(String(idempotencyKey), savedRowWithRunning).catch(() => {});
    }

    return jsonNoStore({
      success: true,
      message: isInternalTransfer
        ? `Transfer Rs ${numAmount.toLocaleString()} completed between ${sourceBookName} (#${vch}) and ${targetAccountName} (#${pairedVch})!`
        : `Voucher #${vch} saved cleanly!`,
      data: savedRowWithRunning,
      nextVoucherNumber: String(parseInt(vch, 10) + 1),
      bookSummary: {
        totalCredits: computedAfter.totalCredits,
        totalDebits: computedAfter.totalDebits,
        currentBalance: computedAfter.currentBalance,
        transactionCount: computedAfter.chronological.length,
      },
    });
  } catch (error: any) {
    console.error('Error in cashbook POST:', error);
    return jsonNoStore({ success: false, error: error?.message || 'Operation failed' }, 500);
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const txId = searchParams.get('txId') || searchParams.get('id');
    const cashBookId = (searchParams.get('cashBookId') || '').trim();
    const mode = searchParams.get('mode') || 'delete'; // 'delete' (empty) | 'archive' (has transactions)

    // Never accept deletion password via URL query string (prevents URL/access-log leakage)
    let deletionPassword =
      request.headers.get('x-safe-delete-password') ||
      request.headers.get('x-admin-password') ||
      '';
    if (!deletionPassword) {
      try {
        const parsedBody = await request.clone().json();
        deletionPassword =
          parsedBody?.deletionPassword ||
          parsedBody?.safeDeletePassword ||
          parsedBody?.adminPassword ||
          '';
      } catch {}
    }

    // Permanent deletion of an entire Cashbook strictly requires 'allow_delete' permission
    const requiredPerm = cashBookId && !txId && mode !== 'archive' ? 'allow_delete' : 'cash_books';
    const auth = await validateAdminPermission(request, requiredPerm);
    if (auth.errorResponse) return auth.errorResponse;

    if (txId) {
      const existingTxs = await readCloudSetting<any[]>(SETTING_KEYS.CASH_TRANSACTIONS, []);
      const targetTx = existingTxs.find((t: any) => String(t.id) === String(txId));
      const idsToRemove = new Set<string>([String(txId)]);
      if (targetTx?.linkedTxId) {
        idsToRemove.add(String(targetTx.linkedTxId));
      }

      const nextTxs = existingTxs.filter(
        (t: any) => !idsToRemove.has(String(t.id)) && !idsToRemove.has(String(t.linkedTxId || ''))
      );
      await writeCloudSetting(SETTING_KEYS.CASH_TRANSACTIONS, nextTxs);

      // Reconcile linked sub-ledgers safely
      try {
        const drvLedger = await readCloudSetting<any[]>(SETTING_KEYS.DRIVER_LEDGER, []);
        const filteredDrv = drvLedger.filter((e: any) => String(e.linkedCashTxId || '') !== String(txId));
        if (filteredDrv.length !== drvLedger.length) {
          await writeCloudSetting(SETTING_KEYS.DRIVER_LEDGER, filteredDrv);
        }

        const vAcc = await readCloudSetting<Record<string, any>>(SETTING_KEYS.VEHICLE_ACCOUNTING, {});
        let vChanged = false;
        for (const k of Object.keys(vAcc)) {
          const exps = vAcc[k]?.expenses || [];
          const kept = exps.filter((e: any) => String(e.linkedCashTxId || '') !== String(txId));
          if (kept.length !== exps.length) {
            vAcc[k].expenses = kept;
            vChanged = true;
          }
        }
        if (vChanged) await writeCloudSetting(SETTING_KEYS.VEHICLE_ACCOUNTING, vAcc);

        if (targetTx?.challanId) {
          const cMeta = await readCloudSetting<Record<string, any>>(SETTING_KEYS.CHALLAN_META, {});
          if (cMeta[targetTx.challanId]?.cashExpenses) {
            cMeta[targetTx.challanId].cashExpenses = cMeta[targetTx.challanId].cashExpenses.filter(
              (e: any) => String(e.linkedCashTxId || '') !== String(txId)
            );
            await writeCloudSetting(SETTING_KEYS.CHALLAN_META, cMeta);
          }
        }

        if (targetTx?.invoiceId) {
          const invoices = await readCloudSetting<any[]>(SETTING_KEYS.INVOICES, []);
          const invIdx = invoices.findIndex((i: any) => String(i.id) === String(targetTx.invoiceId));
          if (invIdx >= 0 && Array.isArray(invoices[invIdx].payments)) {
            const keptPmts = invoices[invIdx].payments.filter((p: any) => p.cashTxId !== txId);
            if (keptPmts.length !== invoices[invIdx].payments.length) {
              const sumPaid = keptPmts.reduce((s: number, p: any) => s + (Number(p.amount) || 0), 0);
              invoices[invIdx].payments = keptPmts;
              invoices[invIdx].paidAmount = sumPaid;
              invoices[invIdx].remainingBalance = Math.max(0, (Number(invoices[invIdx].grandTotal) || 0) - sumPaid);
              invoices[invIdx].status = sumPaid <= 0 ? 'UNPAID' : invoices[invIdx].remainingBalance <= 0 ? 'PAID' : 'PARTIAL';
              await writeCloudSetting(SETTING_KEYS.INVOICES, invoices);
            }
          }
        }
      } catch {}

      try { await prisma.cashBookTransaction.delete({ where: { id: txId } }); } catch {}
      deleteCentralRecord('cashTransactions', txId);
      if (targetTx?.linkedTxId) deleteCentralRecord('cashTransactions', targetTx.linkedTxId);

      return jsonNoStore({ success: true, message: 'Transaction deleted and linked ledgers reconciled.' });
    }

    if (cashBookId) {
      if (activeCashbookLocks.has(cashBookId)) {
        return jsonNoStore(
          { success: false, error: 'Cashbook deletion or archival is already in progress. Please wait.' },
          409
        );
      }

      activeCashbookLocks.add(cashBookId);
      try {
        // Explicit Archive mode via DELETE ?mode=archive (never deletes data)
        if (mode === 'archive') {
          const { bookMap, cloudBooks, deletedIdSet } = await getMergedBooksAndTxs();
          if (deletedIdSet.has(cashBookId)) {
            return jsonNoStore({ success: false, error: 'Cashbook was already deleted.' }, 404);
          }
          const targetBook = bookMap.get(cashBookId);
          if (!targetBook) {
            return jsonNoStore({ success: false, error: 'Cashbook not found.' }, 404);
          }
          const cleanBooks = [...cloudBooks];
          const idx = cleanBooks.findIndex((b: any) => String(b.id) === cashBookId);
          const archivedEntry = {
            ...targetBook,
            status: 'ARCHIVED',
            archivedAt: new Date().toISOString(),
            archivedBy: auth.user.email,
          };
          delete archivedEntry.transactions;
          if (idx >= 0) cleanBooks[idx] = { ...cleanBooks[idx], ...archivedEntry };
          else cleanBooks.push(archivedEntry);
          const saveRes = await writeCloudSetting(SETTING_KEYS.CUSTOM_CASH_BOOKS, cleanBooks);
          if (!saveRes.success) {
            return jsonNoStore({ success: false, error: saveRes.error || 'Failed to archive Cashbook' }, 500);
          }
          try { await prisma.cashBook.update({ where: { id: cashBookId }, data: { status: 'ARCHIVED' } }); } catch {}
          updateCentralRecord('cashBooks', cashBookId, { status: 'ARCHIVED' });
          return jsonNoStore({
            success: true,
            archived: true,
            message: `"${targetBook.name}" archived safely and removed from active Cashbooks.`,
          });
        }

        // Permanent deletion workflow: recheck server permissions, password, transactions, and dependencies immediately before delete
        const [mergedState, prismaCount, drvLedger, vehAcc, chMeta, invoices] = await Promise.all([
          getMergedBooksAndTxs(),
          prisma.cashBookTransaction.count({ where: { cashBookId } }).catch(() => 0),
          readCloudSetting<any[]>(SETTING_KEYS.DRIVER_LEDGER, []),
          readCloudSetting<Record<string, any>>(SETTING_KEYS.VEHICLE_ACCOUNTING, {}),
          readCloudSetting<Record<string, any>>(SETTING_KEYS.CHALLAN_META, {}),
          readCloudSetting<any[]>(SETTING_KEYS.INVOICES, []),
        ]);

        const { bookMap, cloudBooks, allMergedTxs, deletedIdSet } = mergedState;
        const targetBook = bookMap.get(cashBookId);
        const dependencies = inspectCashbookDependencies(cashBookId, {
          cloudTxs: allMergedTxs,
          prismaCount,
          driverLedger: drvLedger,
          vehicleAccounting: vehAcc,
          challanMeta: chMeta,
          invoices,
        });

        const evaluation = evaluateCashbookPermanentDelete({
          hasDeletePermission: hasPermission(auth.user, 'allow_delete'),
          submittedPassword: deletionPassword,
          bookExists: Boolean(targetBook),
          isAlreadyDeleted: deletedIdSet.has(cashBookId),
          isLocked: false,
          dependencies,
          bookName: targetBook?.name,
        });

        if (!evaluation.allowed) {
          return jsonNoStore(
            {
              success: false,
              hasTransactions: evaluation.hasTransactions,
              transactionCount: evaluation.transactionCount,
              error: evaluation.error,
            },
            evaluation.status
          );
        }

        // Final immediate emptiness recheck right before persisting permanent tombstone (guards against concurrent writes)
        const [recheckState, recheckPrismaCount] = await Promise.all([
          getMergedBooksAndTxs(),
          prisma.cashBookTransaction.count({ where: { cashBookId } }).catch(() => 0),
        ]);
        const recheckDeps = inspectCashbookDependencies(cashBookId, {
          cloudTxs: recheckState.allMergedTxs,
          prismaCount: recheckPrismaCount,
        });
        if (recheckDeps.totalDependencies > 0) {
          return jsonNoStore(
            {
              success: false,
              hasTransactions: true,
              transactionCount: recheckDeps.totalDependencies,
              error: `Permanent deletion aborted: ${recheckDeps.totalDependencies} transaction(s) detected immediately before deletion.`,
            },
            409
          );
        }

        // EMPTY CASHBOOK -> PERMANENT TOMBSTONE SO IT NEVER REAPPEARS!
        const nextDeletedIds = Array.from(new Set([...Array.from(recheckState.deletedIdSet), cashBookId]));
        const delIdsRes = await writeCloudSetting(SETTING_KEYS.CASHBOOK_DELETED_IDS, nextDeletedIds);
        if (!delIdsRes.success) {
          return jsonNoStore({ success: false, error: delIdsRes.error || 'Failed to record deletion in database.' }, 500);
        }

        const cleanBooks = [...recheckState.cloudBooks];
        const idx = cleanBooks.findIndex((b: any) => String(b.id) === cashBookId);
        const deletedEntry = {
          ...targetBook,
          status: 'DELETED',
          deletedAt: new Date().toISOString(),
          deletedBy: auth.user.email,
        };
        delete deletedEntry.transactions;
        if (idx >= 0) cleanBooks[idx] = { ...cleanBooks[idx], ...deletedEntry };
        else cleanBooks.push(deletedEntry);
        await writeCloudSetting(SETTING_KEYS.CUSTOM_CASH_BOOKS, cleanBooks);

        try {
          await prisma.cashBook.delete({ where: { id: cashBookId } });
        } catch {
          try {
            await prisma.cashBook.update({ where: { id: cashBookId }, data: { status: 'DELETED' } });
          } catch {}
        }
        deleteCentralRecord('cashBooks', cashBookId);

        return jsonNoStore({
          success: true,
          deleted: true,
          message: `"${targetBook.name}" permanently deleted and verified from cloud database.`,
        });
      } finally {
        activeCashbookLocks.delete(cashBookId);
      }
    }

    return jsonNoStore({ success: false, error: 'Missing txId or cashBookId' }, 400);
  } catch (error: any) {
    return jsonNoStore({ success: false, error: error?.message || 'Internal server error' }, 500);
  }
}

export async function PUT(request: Request) {
  try {
    const auth = await validateAdminPermission(request, 'cash_books');
    if (auth.errorResponse) return auth.errorResponse;

    const body = await request.json();

    // ACTION A: PASSWORD-PROTECTED TRANSACTION EDIT WITH FULL AUDIT TRAIL & SUB-LEDGER RECONCILIATION
    if (body.action === 'EDIT_TRANSACTION') {
      const {
        txId,
        adminPassword,
        editReason,
        date,
        amount,
        category,
        expenseFolder,
        paymentMethod,
        supplierBillNumber,
        party,
        description,
        notes,
        vehicleId,
        vehicleNumber,
        driverId,
        driverName,
        challanId,
        challanNumber,
        biltyId,
        biltyNumber,
        invoiceId,
        invoiceNumber,
        route,
      } = body;

      if (!txId) {
        return jsonNoStore({ success: false, error: 'Transaction ID is required' }, 400);
      }

      const passValid = await verifyAuthorizedAdminPassword(auth.user.email, adminPassword || '');
      if (!passValid) {
        return jsonNoStore(
          { success: false, error: 'Incorrect Admin Password. Editing Cashbook entries is unauthorized.' },
          403
        );
      }

      const numAmount = parseFloat(String(amount));
      if (isNaN(numAmount) || numAmount <= 0) {
        return jsonNoStore({ success: false, error: 'Amount must be greater than 0' }, 400);
      }

      const existingTxs = await readCloudSetting<any[]>(SETTING_KEYS.CASH_TRANSACTIONS, []);
      const idx = existingTxs.findIndex((t: any) => String(t.id) === String(txId));
      if (idx < 0) {
        return jsonNoStore({ success: false, error: 'Transaction record not found in cloud store.' }, 404);
      }

      const oldTx = { ...existingTxs[idx] };
      const { credit: oldCred } = normalizeTxCreditDebit(oldTx);
      const isCashIn = oldCred > 0 || String(oldTx.type || '').toUpperCase() === 'IN';
      const newDate = normalizeTxDateKey(date, oldTx.date) || oldTx.date;
      const newCredit = isCashIn ? numAmount : 0;
      const newDebit = isCashIn ? 0 : numAmount;

      const auditEntry = {
        editedAt: new Date().toISOString(),
        editedBy: auth.user.email,
        reason: String(editReason || 'Authorized voucher correction').trim(),
        previous: {
          date: oldTx.date,
          amount: Number(oldTx.amount ?? (oldCred || oldTx.debit)) || 0,
          category: oldTx.category,
          paymentMethod: oldTx.paymentMethod,
          supplierBillNumber: oldTx.supplierBillNumber || null,
          party: oldTx.party,
          description: oldTx.description,
          notes: oldTx.notes,
        },
        updated: {
          date: newDate,
          amount: numAmount,
          category: category || oldTx.category,
          paymentMethod: paymentMethod || oldTx.paymentMethod,
          supplierBillNumber: supplierBillNumber !== undefined ? (String(supplierBillNumber || '').trim() || null) : (oldTx.supplierBillNumber || null),
          party: party !== undefined ? party : oldTx.party,
          description: description !== undefined ? description : oldTx.description,
          notes: notes !== undefined ? notes : oldTx.notes,
        },
      };

      const updatedTx = {
        ...oldTx,
        date: newDate,
        amount: numAmount,
        credit: newCredit,
        debit: newDebit,
        category: category || oldTx.category,
        expenseFolder: expenseFolder || oldTx.expenseFolder || inferExpenseFolder(category || oldTx.category, isCashIn, oldTx.targetAccountType),
        paymentMethod: paymentMethod || oldTx.paymentMethod || 'CASH',
        supplierBillNumber:
          supplierBillNumber !== undefined
            ? (String(supplierBillNumber || '').trim() || null)
            : (oldTx.supplierBillNumber || null),
        party: party !== undefined ? party : oldTx.party,
        accountPerson: party !== undefined ? party : oldTx.accountPerson,
        targetAccountName: party !== undefined ? party : oldTx.targetAccountName,
        linkedAccountName: party !== undefined ? party : oldTx.linkedAccountName,
        description: description !== undefined ? String(description).trim() : oldTx.description,
        notes: notes !== undefined ? notes : oldTx.notes,
        vehicleId: vehicleId !== undefined ? (vehicleId || null) : oldTx.vehicleId,
        vehicleNumber: vehicleNumber !== undefined ? (vehicleNumber || null) : oldTx.vehicleNumber,
        driverId: driverId !== undefined ? (driverId || null) : oldTx.driverId,
        driverName: driverName !== undefined ? (driverName || null) : oldTx.driverName,
        challanId: challanId !== undefined ? (challanId || null) : oldTx.challanId,
        challanNumber: challanNumber !== undefined ? (challanNumber || null) : oldTx.challanNumber,
        biltyId: biltyId !== undefined ? (biltyId || null) : oldTx.biltyId,
        biltyNumber: biltyNumber !== undefined ? (biltyNumber || null) : oldTx.biltyNumber,
        invoiceId: invoiceId !== undefined ? (invoiceId || null) : oldTx.invoiceId,
        invoiceNumber: invoiceNumber !== undefined ? (invoiceNumber || null) : oldTx.invoiceNumber,
        route: route !== undefined ? (route || null) : oldTx.route,
        auditTrail: [...(Array.isArray(oldTx.auditTrail) ? oldTx.auditTrail : []), auditEntry],
        updatedAt: new Date().toISOString(),
        updatedBy: auth.user.email,
      };

      const nextTxs = [...existingTxs];
      nextTxs[idx] = updatedTx;

      // If internal paired transfer, keep BOTH sides reconciled cleanly
      if (oldTx.linkedTxId) {
        const pairIdx = nextTxs.findIndex((t: any) => String(t.id) === String(oldTx.linkedTxId));
        if (pairIdx >= 0) {
          const oldPair = nextTxs[pairIdx];
          const pairIsIn = Number(oldPair.credit || 0) > 0;
          nextTxs[pairIdx] = {
            ...oldPair,
            date: newDate,
            amount: numAmount,
            credit: pairIsIn ? numAmount : 0,
            debit: pairIsIn ? 0 : numAmount,
            paymentMethod: paymentMethod || oldPair.paymentMethod,
            supplierBillNumber: updatedTx.supplierBillNumber,
            auditTrail: [...(Array.isArray(oldPair.auditTrail) ? oldPair.auditTrail : []), auditEntry],
            updatedAt: new Date().toISOString(),
            updatedBy: auth.user.email,
          };
        }
      }

      const writeRes = await writeCloudSetting(SETTING_KEYS.CASH_TRANSACTIONS, nextTxs);
      if (!writeRes.success) {
        return jsonNoStore({ success: false, error: writeRes.error || 'Failed to update transaction' }, 500);
      }
      saveCentralRecord('cashTransactions', updatedTx);

      // Update linked Driver Ledger / Vehicle Accounting / Staff / Supplier / Invoice amounts cleanly
      try {
        const drvLedger = await readCloudSetting<any[]>(SETTING_KEYS.DRIVER_LEDGER, []);
        let dChanged = false;
        const nextDrv = drvLedger.map((e: any) => {
          if (String(e.linkedCashTxId || '') === String(txId)) {
            dChanged = true;
            return {
              ...e,
              date: newDate,
              amount: numAmount,
              debit: isCashIn ? 0 : numAmount,
              returnAmount: isCashIn ? numAmount : 0,
              description: updatedTx.description,
            };
          }
          return e;
        });
        if (dChanged) await writeCloudSetting(SETTING_KEYS.DRIVER_LEDGER, nextDrv);

        const vAcc = await readCloudSetting<Record<string, any>>(SETTING_KEYS.VEHICLE_ACCOUNTING, {});
        let vChanged = false;
        for (const k of Object.keys(vAcc)) {
          const exps = vAcc[k]?.expenses || [];
          vAcc[k].expenses = exps.map((e: any) => {
            if (String(e.linkedCashTxId || '') === String(txId)) {
              vChanged = true;
              return { ...e, date: newDate, amount: numAmount, paidAmount: numAmount, description: updatedTx.description };
            }
            return e;
          });
        }
        if (vChanged) await writeCloudSetting(SETTING_KEYS.VEHICLE_ACCOUNTING, vAcc);

        if (updatedTx.invoiceId) {
          const invoices = await readCloudSetting<any[]>(SETTING_KEYS.INVOICES, []);
          const invIdx = invoices.findIndex((i: any) => String(i.id) === String(updatedTx.invoiceId));
          if (invIdx >= 0 && Array.isArray(invoices[invIdx].payments)) {
            let invChanged = false;
            invoices[invIdx].payments = invoices[invIdx].payments.map((p: any) => {
              if (p.cashTxId === txId) {
                invChanged = true;
                return { ...p, date: newDate, amount: numAmount, method: updatedTx.paymentMethod };
              }
              return p;
            });
            if (invChanged) {
              const totalPaid = invoices[invIdx].payments.reduce((s: number, p: any) => s + (Number(p.amount) || 0), 0);
              invoices[invIdx].paidAmount = totalPaid;
              invoices[invIdx].remainingBalance = Math.max(0, (Number(invoices[invIdx].grandTotal) || 0) - totalPaid);
              invoices[invIdx].status = totalPaid <= 0 ? 'UNPAID' : invoices[invIdx].remainingBalance <= 0 ? 'PAID' : 'PARTIAL';
              await writeCloudSetting(SETTING_KEYS.INVOICES, invoices);
            }
          }
        }
      } catch {}

      return jsonNoStore({
        success: true,
        message: `Voucher #${updatedTx.voucherNumber} updated cleanly with audit log.`,
        data: updatedTx,
      });
    }

    // ACTION B: RENAME / UPDATE CASHBOOK DETAILS
    const { id, name, description, city } = body;
    if (!id || !name || !String(name).trim()) {
      return jsonNoStore({ success: false, error: 'Cashbook ID and Name are required' }, 400);
    }

    const cleanName = String(name).trim();
    const cleanDesc = description ? String(description).trim() : null;
    const cleanCity = city ? String(city).trim() : null;

    let updated: any = null;
    try {
      updated = await prisma.cashBook.update({
        where: { id },
        data: { name: cleanName, description: cleanDesc, city: cleanCity },
      });
    } catch {}

    updateCentralRecord('cashBooks', id, { name: cleanName, description: cleanDesc, city: cleanCity, updatedAt: new Date().toISOString() });

    const { bookMap, cloudBooks } = await getMergedBooksAndTxs();
    const existing = bookMap.get(id) || {};
    const booksList = [...cloudBooks];
    const idx = booksList.findIndex((b: any) => b.id === id);
    const mergedBook = {
      ...existing,
      id,
      name: cleanName,
      description: cleanDesc,
      city: cleanCity || existing.city || 'Lahore',
      status: existing.status || 'ACTIVE',
      updatedAt: new Date().toISOString(),
    };
    delete mergedBook.transactions;
    if (idx >= 0) booksList[idx] = mergedBook;
    else booksList.push(mergedBook);
    await writeCloudSetting(SETTING_KEYS.CUSTOM_CASH_BOOKS, booksList);

    return jsonNoStore({
      success: true,
      message: 'Cashbook updated successfully',
      data: updated || mergedBook,
    });
  } catch (error: any) {
    return jsonNoStore({ success: false, error: error?.message || 'Failed to update cashbook' }, 500);
  }
}
