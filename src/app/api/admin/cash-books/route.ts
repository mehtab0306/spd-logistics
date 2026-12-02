import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { validateAdminPermission } from '@/lib/auth';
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

export const dynamic = 'force-dynamic';

const DEFAULT_CASH_BOOKS = INITIAL_CASH_BOOKS;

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

export async function GET(request: Request) {
  try {
    const auth = await validateAdminPermission(request, 'cash_books');
    if (auth.errorResponse) return auth.errorResponse;

    const { searchParams } = new URL(request.url);
    const cashBookId = searchParams.get('cashBookId');
    const search = (searchParams.get('search') || '').trim().toLowerCase();
    const statusParam = searchParams.get('status');
    const isDeletedQuery = statusParam === 'DELETED' || searchParams.get('deleted') === 'true';
    const category = searchParams.get('category');
    const expenseFolder = searchParams.get('expenseFolder');
    const paymentMethod = searchParams.get('paymentMethod');
    const typeFilter = searchParams.get('type');
    const startDate = searchParams.get('startDate');
    const endDate = searchParams.get('endDate');

    const [cloudBooks, cloudTxs] = await Promise.all([
      readCloudSetting<any[]>(SETTING_KEYS.CUSTOM_CASH_BOOKS, []),
      readCloudSetting<any[]>(SETTING_KEYS.CASH_TRANSACTIONS, []),
    ]);

    // Load Prisma books cleanly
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

    const centralBooks = (getCentralCollection('cashBooks') || []) as any[];
    const centralTxs = (getCentralCollection('cashTransactions') || []) as any[];

    // Merge unique books
    const bookMap = new Map<string, any>();
    for (const def of DEFAULT_CASH_BOOKS) {
      if (def?.id) bookMap.set(def.id, { ...def });
    }
    for (const pb of prismaBooks) {
      if (pb?.id) bookMap.set(pb.id, { ...pb, transactions: pb.transactions || [] });
    }
    for (const cb of centralBooks) {
      if (cb?.id) {
        const prev = bookMap.get(cb.id) || {};
        bookMap.set(cb.id, { ...prev, ...cb });
      }
    }
    for (const sb of Array.isArray(cloudBooks) ? cloudBooks : []) {
      if (sb?.id) {
        const prev = bookMap.get(sb.id) || {};
        bookMap.set(sb.id, { ...prev, ...sb });
      }
    }

    // Merge all transactions keyed strictly by transaction ID
    const allTxMap = new Map<string, any>();
    for (const pb of prismaBooks) {
      for (const tx of pb.transactions || []) {
        allTxMap.set(tx.id, tx);
      }
    }
    for (const tx of centralTxs) {
      if (tx?.id) allTxMap.set(tx.id, { ...(allTxMap.get(tx.id) || {}), ...tx });
    }
    for (const tx of Array.isArray(cloudTxs) ? cloudTxs : []) {
      if (tx?.id) allTxMap.set(tx.id, { ...(allTxMap.get(tx.id) || {}), ...tx });
    }
    const allMergedTxs = Array.from(allTxMap.values());

    // 1. SPECIFIC CASH BOOK DETAILS & TRANSACTIONS
    if (cashBookId) {
      const book =
        bookMap.get(cashBookId) ||
        Array.from(bookMap.values()).find((b) => String(b.id).toLowerCase() === cashBookId.toLowerCase()) ||
        DEFAULT_CASH_BOOKS[0];

      const bookTxs = allMergedTxs
        .filter((t) => String(t.cashBookId) === String(book.id))
        .sort((a, b) => new Date(a.date || a.createdAt || 0).getTime() - new Date(b.date || b.createdAt || 0).getTime());

      let running = Number(book.openingBalance) || 0;
      const allWithRunning = bookTxs.map((t: any) => {
        const cred = Number(t.credit) || 0;
        const deb = Number(t.debit) || 0;
        running = running + cred - deb;
        return {
          ...t,
          credit: cred,
          debit: deb,
          expenseFolder: t.expenseFolder || inferExpenseFolder(t.category, cred > 0, t.targetAccountType),
          runningBalance: running,
        };
      });

      let filtered = [...allWithRunning];

      if (search) {
        filtered = filtered.filter((t: any) =>
          t.description?.toLowerCase().includes(search) ||
          t.accountPerson?.toLowerCase().includes(search) ||
          t.party?.toLowerCase().includes(search) ||
          t.targetAccountName?.toLowerCase().includes(search) ||
          t.voucherNumber?.toLowerCase().includes(search) ||
          t.category?.toLowerCase().includes(search) ||
          t.expenseFolder?.toLowerCase().includes(search) ||
          t.vehicleNumber?.toLowerCase().includes(search) ||
          t.driverName?.toLowerCase().includes(search) ||
          t.challanNumber?.toLowerCase().includes(search) ||
          t.biltyNumber?.toLowerCase().includes(search) ||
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
        const sTime = new Date(startDate).getTime();
        filtered = filtered.filter((t: any) => new Date(t.date || t.createdAt).getTime() >= sTime);
      }
      if (endDate) {
        const eTime = new Date(endDate).getTime() + 86400000;
        filtered = filtered.filter((t: any) => new Date(t.date || t.createdAt).getTime() <= eTime);
      }

      const filteredCredits = filtered.reduce((acc, t) => acc + (Number(t.credit) || 0), 0);
      const filteredDebits = filtered.reduce((acc, t) => acc + (Number(t.debit) || 0), 0);
      const allCredits = allWithRunning.reduce((acc, t) => acc + (Number(t.credit) || 0), 0);
      const allDebits = allWithRunning.reduce((acc, t) => acc + (Number(t.debit) || 0), 0);
      const currentBalance = (Number(book.openingBalance) || 0) + allCredits - allDebits;

      return NextResponse.json({
        success: true,
        data: {
          ...book,
          openingBalance: Number(book.openingBalance) || 0,
          currentBalance,
          totalCredits: filteredCredits,
          totalDebits: filteredDebits,
          netMovement: filteredCredits - filteredDebits,
          transactionCount: filtered.length,
          totalTransactionCount: allWithRunning.length,
          transactions: filtered.reverse(),
        },
      });
    }

    // 2. LIST ALL CASH BOOKS WITH REAL CLOUD TOTALS
    const dedupedList: any[] = [];
    const seenIds = new Set<string>();
    const seenNormNames = new Set<string>();

    for (const b of Array.from(bookMap.values())) {
      if (!b || !b.id || !b.name) continue;
      const status = b.status || 'ACTIVE';
      if (isDeletedQuery ? status !== 'DELETED' : status === 'DELETED') continue;

      const idKey = String(b.id).trim().toLowerCase();
      const normName = String(b.name).trim().toLowerCase();
      if (seenIds.has(idKey) || seenNormNames.has(normName)) continue;

      seenIds.add(idKey);
      seenNormNames.add(normName);

      const bookTxs = allMergedTxs.filter((t) => String(t.cashBookId) === String(b.id));
      const totalCredits = bookTxs.reduce((acc, t) => acc + (Number(t.credit) || 0), 0);
      const totalDebits = bookTxs.reduce((acc, t) => acc + (Number(t.debit) || 0), 0);
      const openBal = Number(b.openingBalance) || 0;
      const currentBalance = openBal + totalCredits - totalDebits;

      dedupedList.push({
        id: b.id,
        name: b.name,
        city: b.city || 'Lahore',
        description: b.description || `Operating cash book for ${b.city || 'Lahore'}`,
        operatorName: b.operatorName || '',
        officeAddress: b.officeAddress || '',
        openingBalance: openBal,
        totalCredits,
        totalDebits,
        currentBalance,
        transactionCount: bookTxs.length,
        status,
        updatedAt: b.updatedAt || b.createdAt || new Date().toISOString(),
      });
    }

    return NextResponse.json({ success: true, data: dedupedList });
  } catch (error: any) {
    console.error('Error fetching cash books:', error);
    return NextResponse.json({ success: false, error: error?.message || 'Failed to fetch cash books' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await validateAdminPermission(request, 'cash_books');
    if (auth.errorResponse) return auth.errorResponse;

    const body = await request.json();
    const { action, idempotencyKey } = body;

    if (action === 'CREATE_BOOK') {
      const { name, city, description, openingBalance = 0, operatorName, officeAddress } = body;
      if (!name || !city) {
        return NextResponse.json({ success: false, error: 'Name and city are required' }, { status: 400 });
      }
      const cleanName = String(name).trim();
      const normName = cleanName.toLowerCase();
      const openBal = parseFloat(String(openingBalance)) || 0;

      const cloudBooks = await readCloudSetting<any[]>(SETTING_KEYS.CUSTOM_CASH_BOOKS, []);
      const existing = cloudBooks.find((b: any) => String(b.name || '').trim().toLowerCase() === normName && b.status !== 'DELETED');
      if (existing) {
        return NextResponse.json({ success: true, message: 'Cash book with this name already exists', data: existing });
      }

      let newBook: any = null;
      try {
        newBook = await prisma.cashBook.create({
          data: {
            name: cleanName,
            city: String(city).trim(),
            description: description || `Operating cash book for ${city}`,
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
            description: description || `Operating cash book for ${city}`,
            openingBalance: openBal,
            totalCredits: 0,
            totalDebits: 0,
            currentBalance: openBal,
            transactionCount: 0,
            status: 'ACTIVE',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          };

      saveCentralRecord('cashBooks', bookToSave);
      cloudBooks.push(bookToSave);
      await writeCloudSetting(SETTING_KEYS.CUSTOM_CASH_BOOKS, cloudBooks);

      return NextResponse.json({ success: true, message: 'Cash book created successfully', data: bookToSave });
    }

    if (action === 'RESTORE_BOOK') {
      const targetId = body.cashBookId || body.id;
      if (!targetId) {
        return NextResponse.json({ success: false, error: 'Cash Book ID is required' }, { status: 400 });
      }
      try {
        await prisma.cashBook.update({ where: { id: targetId }, data: { status: 'ACTIVE' } });
      } catch {}
      updateCentralRecord('cashBooks', targetId, { status: 'ACTIVE' });
      const cloudBooks = await readCloudSetting<any[]>(SETTING_KEYS.CUSTOM_CASH_BOOKS, []);
      const nextBooks = cloudBooks.map((b: any) => (b.id === targetId ? { ...b, status: 'ACTIVE' } : b));
      await writeCloudSetting(SETTING_KEYS.CUSTOM_CASH_BOOKS, nextBooks);
      return NextResponse.json({ success: true, message: 'Cash Book restored successfully.', data: { id: targetId, status: 'ACTIVE' } });
    }

    // ACTION: CREATE TRANSACTION (WITH IDEMPOTENCY + LINKED ACCOUNT PROPAGATION)
    if (idempotencyKey) {
      const idem = await checkAndMarkIdempotencyKey(String(idempotencyKey));
      if (idem.isDuplicate && idem.previousResult) {
        return NextResponse.json({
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
      voucherNumber,
      category,
      expenseFolder: rawExpenseFolder,
      party,
      accountPerson,
      description,
      paymentMethod = 'CASH',
      notes,
      targetAccountType = 'NONE', // NONE | CUSTOMER | DRIVER | BROKER | MARKET_VEHICLE | COMPANY_VEHICLE_TRIP | STAFF_EMPLOYEE | SUPPLIER | CASH_BOOK_TRANSFER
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
      challanId,
      challanNumber: rawChallanNumber,
      route,
      attachment,
    } = body;

    if (!cashBookId) {
      return NextResponse.json({ success: false, error: 'Cash Book ID is required' }, { status: 400 });
    }

    const numAmount = parseFloat(String(amount));
    if (isNaN(numAmount) || numAmount <= 0) {
      return NextResponse.json({ success: false, error: 'Valid amount greater than 0 is required' }, { status: 400 });
    }

    if (targetAccountType === 'CASH_BOOK_TRANSFER') {
      if (!targetCashBookId || targetCashBookId === cashBookId) {
        return NextResponse.json({ success: false, error: 'Please select a different destination Cash Book for transfer' }, { status: 400 });
      }
    }

    const isCashIn = type === 'IN' || type === 'CREDIT';
    const credit = isCashIn ? numAmount : 0;
    const debit = isCashIn ? 0 : numAmount;
    const txDate = date || new Date().toISOString().slice(0, 10);
    const vch = voucherNumber || `VCH-${Date.now().toString().slice(-6)}`;

    const cloudBooks = await readCloudSetting<any[]>(SETTING_KEYS.CUSTOM_CASH_BOOKS, []);
    const allBooks = [...DEFAULT_CASH_BOOKS, ...cloudBooks];
    const sourceBook = allBooks.find((b: any) => String(b.id) === String(cashBookId));
    const sourceBookName = sourceBook?.name || cashBookId;

    const customerId = rawCustomerId || (targetAccountType === 'CUSTOMER' ? targetAccountId : undefined);
    const driverId = rawDriverId || (targetAccountType === 'DRIVER' ? targetAccountId : undefined);
    const vehicleId = rawVehicleId || (targetAccountType === 'COMPANY_VEHICLE_TRIP' ? targetAccountId : undefined);

    const resolvedParty =
      targetAccountName ||
      party ||
      accountPerson ||
      (isCashIn ? 'Customer Receipt' : 'Operating Expense');
    const resolvedFolder =
      rawExpenseFolder || inferExpenseFolder(category, isCashIn, targetAccountType);
    const isInternalTransfer = targetAccountType === 'CASH_BOOK_TRANSFER';
    const defaultDesc = isInternalTransfer
      ? `Inter-Cash-Book Transfer (${sourceBookName} → ${targetAccountName || targetCashBookId})`
      : isCashIn
      ? `${category || 'Cash IN'} received from ${resolvedParty}`
      : `${category || resolvedFolder} — ${resolvedParty}${rawVehicleNumber ? ` (${rawVehicleNumber})` : ''}`;

    const txId = `cbt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const pairedTxId = isInternalTransfer ? `cbt-${Date.now() + 1}-${Math.random().toString(36).slice(2, 6)}` : undefined;

    const newTx: any = {
      id: txId,
      cashBookId,
      cashBookName: sourceBookName,
      date: txDate,
      voucherNumber: vch,
      category: category || (isCashIn ? 'Freight Collection' : resolvedFolder),
      expenseFolder: resolvedFolder,
      party: resolvedParty,
      accountPerson: resolvedParty,
      description: description || defaultDesc,
      debit,
      credit,
      paymentMethod: paymentMethod || 'CASH',
      notes: notes || null,
      targetAccountType,
      targetAccountId: targetAccountId || customerId || driverId || vehicleId || null,
      targetAccountName: targetAccountName || resolvedParty,
      targetCashBookId: targetCashBookId || null,
      isInternalTransfer,
      linkedTxId: pairedTxId || null,
      customerId: customerId || null,
      vehicleId: vehicleId || null,
      vehicleNumber: rawVehicleNumber || null,
      driverId: driverId || null,
      driverName: rawDriverName || (targetAccountType === 'DRIVER' ? targetAccountName : null) || null,
      biltyId: biltyId || null,
      biltyNumber: rawBiltyNumber || null,
      challanId: challanId || null,
      challanNumber: rawChallanNumber || null,
      route: route || null,
      attachment: attachment || null,
      createdBy: auth.user.email,
      createdAt: new Date().toISOString(),
    };

    const existingTxs = await readCloudSetting<any[]>(SETTING_KEYS.CASH_TRANSACTIONS, []);
    const nextTxs = [...existingTxs, newTx];

    // INTER-CASH-BOOK TRANSFER: create corresponding paired entry in destination book
    if (isInternalTransfer && targetCashBookId) {
      const destBook = allBooks.find((b: any) => String(b.id) === String(targetCashBookId));
      const pairedTx: any = {
        id: pairedTxId,
        cashBookId: targetCashBookId,
        cashBookName: destBook?.name || targetCashBookId,
        date: txDate,
        voucherNumber: `${vch}-IN`,
        category: 'Inter-Cash-Book Transfer In',
        expenseFolder: 'Internal Transfer',
        party: sourceBookName,
        accountPerson: sourceBookName,
        description: `Transfer IN from ${sourceBookName}${notes ? ` (${notes})` : ''}`,
        debit: isCashIn ? numAmount : 0, // normally Cash OUT from Book A => Cash IN to Book B
        credit: isCashIn ? 0 : numAmount,
        paymentMethod: paymentMethod || 'CASH',
        notes: notes || `Paired transfer from ${sourceBookName}`,
        targetAccountType: 'CASH_BOOK_TRANSFER',
        targetAccountId: cashBookId,
        targetAccountName: sourceBookName,
        targetCashBookId: cashBookId,
        isInternalTransfer: true,
        linkedTxId: txId,
        attachment: attachment || null,
        createdBy: auth.user.email,
        createdAt: new Date().toISOString(),
      };
      nextTxs.push(pairedTx);
      saveCentralRecord('cashTransactions', pairedTx);
    }

    await writeCloudSetting(SETTING_KEYS.CASH_TRANSACTIONS, nextTxs);
    saveCentralRecord('cashTransactions', newTx);

    // PROPAGATE TO LINKED CLOUD LEDGERS ACCORDING TO targetAccountType
    try {
      // 1) DRIVER LEDGER
      if (targetAccountType === 'DRIVER' || driverId) {
        const dId = String(driverId || targetAccountId || rawDriverName || resolvedParty);
        const drvLedger = await readCloudSetting<any[]>(SETTING_KEYS.DRIVER_LEDGER, []);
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

      // 2) MARKET VEHICLE / BROKER LEDGER
      if (targetAccountType === 'MARKET_VEHICLE' || targetAccountType === 'BROKER') {
        const mList = await readCloudSetting<any[]>(SETTING_KEYS.MARKET_VEHICLES, []);
        const targetTruck = String(rawVehicleNumber || '').trim().toLowerCase();
        const targetBroker = String(targetAccountName || resolvedParty || '').trim().toLowerCase();
        let matchedIdx = mList.findIndex(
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
          const delta = isCashIn ? -numAmount : numAmount;
          item.totalAdvancePaid = (Number(item.totalAdvancePaid) || 0) + delta;
          item.totalBalanceDue = Math.max(0, (Number(item.totalFreight) || 0) - item.totalAdvancePaid);
          item.payments = Array.isArray(item.payments) ? [...item.payments, payRecord] : [payRecord];
          item.updatedAt = new Date().toISOString();
          mList[matchedIdx] = item;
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
        }
        await writeCloudSetting(SETTING_KEYS.MARKET_VEHICLES, mList);
      }

      // 3) COMPANY VEHICLE TRIP / EXPENSE LEDGER
      if (targetAccountType === 'COMPANY_VEHICLE_TRIP' || (vehicleId && !isCashIn)) {
        const vId = String(vehicleId || targetAccountId || rawVehicleNumber || 'unknown');
        const vAcc = await readCloudSetting<Record<string, any>>(SETTING_KEYS.VEHICLE_ACCOUNTING, {});
        const current = vAcc[vId] || { trips: [], expenses: [] };
        current.expenses = Array.isArray(current.expenses) ? [...current.expenses] : [];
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

      // 4) STAFF / EMPLOYEE PAYROLL LEDGER
      if (targetAccountType === 'STAFF_EMPLOYEE' && targetAccountId) {
        const staffList = await readCloudSetting<any[]>(SETTING_KEYS.STAFF_EMPLOYEES, []);
        const idx = staffList.findIndex((s: any) => String(s.id) === String(targetAccountId));
        if (idx >= 0) {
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
          staffList[idx].ledger = Array.isArray(staffList[idx].ledger) ? [...staffList[idx].ledger, entry] : [entry];
          staffList[idx].currentBalance = (Number(staffList[idx].currentBalance) || 0) + (isCashIn ? numAmount : -numAmount);
          staffList[idx].updatedAt = new Date().toISOString();
          await writeCloudSetting(SETTING_KEYS.STAFF_EMPLOYEES, staffList);
        }
      }

      // 5) SUPPLIER / VENDOR LEDGER
      if (targetAccountType === 'SUPPLIER' && targetAccountId) {
        const supList = await readCloudSetting<any[]>(SETTING_KEYS.SUPPLIERS, []);
        const idx = supList.findIndex((s: any) => String(s.id) === String(targetAccountId));
        if (idx >= 0) {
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
          supList[idx].ledger = Array.isArray(supList[idx].ledger) ? [...supList[idx].ledger, entry] : [entry];
          supList[idx].currentBalance = (Number(supList[idx].currentBalance) || 0) + (isCashIn ? numAmount : -numAmount);
          supList[idx].updatedAt = new Date().toISOString();
          await writeCloudSetting(SETTING_KEYS.SUPPLIERS, supList);
        }
      }

      // 6) CHALLAN EXPENSE SYNC (if linked)
      if (challanId && !isCashIn) {
        try {
          const chl = await prisma.challan.findUnique({ where: { id: challanId } });
          if (chl) {
            const catLow = String(category || '').toLowerCase();
            const updateData: any = {};
            if (catLow.includes('diesel') || catLow.includes('fuel') || catLow.includes('vehicle') || catLow.includes('maintenance')) {
              updateData.vehicleExpense = (chl.vehicleExpense || 0) + numAmount;
            } else if (catLow.includes('labour') || catLow.includes('labor')) {
              updateData.labourCost = (chl.labourCost || 0) + numAmount;
            } else {
              updateData.otherExpenses = (chl.otherExpenses || 0) + numAmount;
            }
            const curVehExp = updateData.vehicleExpense ?? chl.vehicleExpense;
            const curLabExp = updateData.labourCost ?? chl.labourCost;
            const curOthExp = updateData.otherExpenses ?? chl.otherExpenses;
            updateData.estimatedProfit = (chl.totalAmount || 0) - (chl.commissionDeduction || 0) - curLabExp - curVehExp - curOthExp;
            await prisma.challan.update({ where: { id: challanId }, data: updateData });
          }
        } catch {}
      }

      // 7) PRISMA CASHBOOK + CUSTOMER LEDGER (best-effort)
      if (isValidUUID(String(cashBookId))) {
        await prisma.cashBookTransaction.create({
          data: {
            id: txId,
            cashBookId,
            date: new Date(txDate),
            voucherNumber: vch,
            category: newTx.category,
            party: resolvedParty,
            accountPerson: resolvedParty,
            description: newTx.description,
            debit,
            credit,
            balance: 0,
            paymentMethod: paymentMethod || 'CASH',
            notes: notes || null,
          },
        }).catch(() => {});
      }
    } catch (syncErr) {
      console.warn('Linked ledger sync warning:', syncErr);
    }

    if (idempotencyKey) {
      await recordIdempotencyResult(String(idempotencyKey), newTx).catch(() => {});
    }

    return NextResponse.json({
      success: true,
      message: isInternalTransfer
        ? `Transfer Rs ${numAmount.toLocaleString()} completed between ${sourceBookName} and ${targetAccountName || targetCashBookId}!`
        : `Transaction ${vch} saved & synced across linked accounts!`,
      data: newTx,
    });
  } catch (error: any) {
    console.error('Error in cash book operation:', error);
    return NextResponse.json({ success: false, error: error?.message || 'Operation failed' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const txId = searchParams.get('txId') || searchParams.get('id');
    const cashBookId = searchParams.get('cashBookId');

    // Deleting an entire book requires allow_delete permission; deleting an erroneous tx requires cash_books
    const auth = await validateAdminPermission(request, cashBookId && !txId ? 'allow_delete' : 'cash_books');
    if (auth.errorResponse) return auth.errorResponse;

    if (txId) {
      const existingTxs = await readCloudSetting<any[]>(SETTING_KEYS.CASH_TRANSACTIONS, []);
      const targetTx = existingTxs.find((t: any) => String(t.id) === String(txId));
      const idsToRemove = new Set<string>([String(txId)]);
      if (targetTx?.linkedTxId) {
        idsToRemove.add(String(targetTx.linkedTxId));
      }

      const nextTxs = existingTxs.filter((t: any) => !idsToRemove.has(String(t.id)) && !idsToRemove.has(String(t.linkedTxId || '')));
      await writeCloudSetting(SETTING_KEYS.CASH_TRANSACTIONS, nextTxs);

      // Clean up linked cloud entries tagged with linkedCashTxId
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
      } catch {}

      try {
        await prisma.cashBookTransaction.delete({ where: { id: txId } });
      } catch {}
      if (isSupabaseConfigured && isValidUUID(String(txId))) {
        try {
          await supabase.from('cash_books').delete().eq('id', txId);
        } catch {}
      }
      deleteCentralRecord('cashTransactions', txId);
      if (targetTx?.linkedTxId) deleteCentralRecord('cashTransactions', targetTx.linkedTxId);

      return NextResponse.json({ success: true, message: 'Transaction removed and linked ledgers reconciled.' });
    }

    if (cashBookId) {
      const existingTxs = await readCloudSetting<any[]>(SETTING_KEYS.CASH_TRANSACTIONS, []);
      const cloudBookTxs = existingTxs.filter((t: any) => String(t.cashBookId) === String(cashBookId));
      let prismaCount = 0;
      try {
        prismaCount = await prisma.cashBookTransaction.count({ where: { cashBookId } });
      } catch {}
      const totalTxs = Math.max(prismaCount, cloudBookTxs.length);
      if (totalTxs > 0) {
        return NextResponse.json(
          {
            success: false,
            error: `Cannot delete Cash Book with ${totalTxs} recorded financial transaction(s).`,
          },
          { status: 400 }
        );
      }

      const cloudBooks = await readCloudSetting<any[]>(SETTING_KEYS.CUSTOM_CASH_BOOKS, []);
      const nextBooks = cloudBooks.map((b: any) => (b.id === cashBookId ? { ...b, status: 'DELETED' } : b));
      await writeCloudSetting(SETTING_KEYS.CUSTOM_CASH_BOOKS, nextBooks);
      try {
        await prisma.cashBook.update({ where: { id: cashBookId }, data: { status: 'DELETED' } });
      } catch {}

      return NextResponse.json({ success: true, message: 'Cash Book archived/deleted safely.' });
    }

    return NextResponse.json({ success: false, error: 'Missing txId or cashBookId' }, { status: 400 });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error?.message || 'Internal server error' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const auth = await validateAdminPermission(request, 'cash_books');
    if (auth.errorResponse) return auth.errorResponse;

    const body = await request.json();
    const { id, name, description, city } = body;
    if (!id || !name || !String(name).trim()) {
      return NextResponse.json({ success: false, error: 'Cash Book ID and Name are required' }, { status: 400 });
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

    const booksList = await readCloudSetting<any[]>(SETTING_KEYS.CUSTOM_CASH_BOOKS, []);
    const idx = booksList.findIndex((b: any) => b.id === id);
    if (idx >= 0) {
      booksList[idx] = { ...booksList[idx], name: cleanName, description: cleanDesc, city: cleanCity };
    } else {
      booksList.push({ id, name: cleanName, description: cleanDesc, city: cleanCity, status: 'ACTIVE' });
    }
    await writeCloudSetting(SETTING_KEYS.CUSTOM_CASH_BOOKS, booksList);

    return NextResponse.json({
      success: true,
      message: 'Cash book updated successfully',
      data: updated || { id, name: cleanName, description: cleanDesc, city: cleanCity },
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error?.message || 'Failed to update cash book' }, { status: 500 });
  }
}
