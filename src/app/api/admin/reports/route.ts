import { NextResponse } from 'next/server';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import prisma from '@/lib/prisma';
import { validateAdminPermission } from '@/lib/auth';
import { SETTING_KEYS, readCloudSetting } from '@/lib/cloud-meta';
import { calculateConsignmentFinancials } from '@/lib/accounting-math';
import { INITIAL_CASH_BOOKS } from '@/lib/server-store';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const auth = await validateAdminPermission(request, 'reports');
    if (auth.errorResponse) return auth.errorResponse;

    const [
      biltyMeta,
      challanMeta,
      invoices,
      cashTxs,
      customCashBooks,
      marketVehicles,
      relMap,
      staffList,
      suppliers,
    ] = await Promise.all([
      readCloudSetting<Record<string, any>>(SETTING_KEYS.BILTY_META, {}),
      readCloudSetting<Record<string, any>>(SETTING_KEYS.CHALLAN_META, {}),
      readCloudSetting<any[]>(SETTING_KEYS.INVOICES, []),
      readCloudSetting<any[]>(SETTING_KEYS.CASH_TRANSACTIONS, []),
      readCloudSetting<any[]>(SETTING_KEYS.CUSTOM_CASH_BOOKS, []),
      readCloudSetting<any[]>(SETTING_KEYS.MARKET_VEHICLES, []),
      readCloudSetting<Record<string, any>>(SETTING_KEYS.CUSTOMER_RELATIONS, {}),
      readCloudSetting<any[]>(SETTING_KEYS.STAFF_EMPLOYEES, []),
      readCloudSetting<any[]>(SETTING_KEYS.SUPPLIERS, []),
    ]);

    let rawBilties: any[] = [];
    let rawChallans: any[] = [];
    let rawCustomers: any[] = [];
    let totalDrivers = 0;
    let totalVehicles = 0;

    if (isSupabaseConfigured) {
      const [bRes, chRes, cRes, dRes, vRes] = await Promise.allSettled([
        supabase.from('bilties').select('*').order('created_at', { ascending: false }),
        supabase.from('challans').select('*').order('created_at', { ascending: false }),
        supabase.from('customers').select('*'),
        supabase.from('drivers').select('*', { count: 'exact', head: true }),
        supabase.from('vehicles').select('*', { count: 'exact', head: true }),
      ]);
      if (bRes.status === 'fulfilled' && Array.isArray(bRes.value.data)) rawBilties = bRes.value.data;
      if (chRes.status === 'fulfilled' && Array.isArray(chRes.value.data)) rawChallans = chRes.value.data;
      if (cRes.status === 'fulfilled' && Array.isArray(cRes.value.data)) {
        rawCustomers = cRes.value.data.filter((c: any) => !relMap[String(c.id)]?.isDeleted);
      }
      if (dRes.status === 'fulfilled' && typeof dRes.value.count === 'number') totalDrivers = dRes.value.count;
      if (vRes.status === 'fulfilled' && typeof vRes.value.count === 'number') totalVehicles = vRes.value.count;
    } else {
      const [pC, pD, pV] = await Promise.all([
        prisma.customer.findMany().catch(() => []),
        prisma.driver.count().catch(() => 0),
        prisma.vehicle.count().catch(() => 0),
      ]);
      rawCustomers = (pC as any[]).filter((c: any) => !relMap[String(c.id)]?.isDeleted);
      totalDrivers = pD;
      totalVehicles = pV;
    }

    // Active deduplicated bilties
    const biltyMap = new Map<string, any>();
    for (const b of rawBilties) {
      const m = biltyMeta[String(b.id)] || {};
      if (b.is_deleted || b.status === 'DELETED' || m.isDeleted) continue;
      biltyMap.set(String(b.id), { ...b, ...m });
    }
    const activeBilties = Array.from(biltyMap.values());

    // Revenue, Sales Tax, WHT using single-source-of-truth financials
    let grossBiltyTotal = 0;
    let netFreightRevenue = 0;
    let totalSalesTaxCollected = 0;
    let praTaxTotal = 0;
    let srbTaxTotal = 0;
    let otherTaxTotal = 0;
    let totalWhtDeducted = 0;
    let totalCollectedFromBilties = 0;
    const taxRegisterRows: any[] = [];

    let lahoreCount = 0;
    let karachiCount = 0;
    let deliveredCount = 0;
    let inTransitCount = 0;

    for (const b of activeBilties) {
      const origin = String(b.origin || b.origin_station || '').toLowerCase();
      if (origin.includes('lahore')) lahoreCount++;
      if (origin.includes('karachi')) karachiCount++;
      const st = String(b.status || '').toUpperCase();
      if (st === 'DELIVERED') deliveredCount++;
      if (['IN_TRANSIT', 'DISPATCHED', 'PICKED_UP'].includes(st)) inTransitCount++;

      const baseFreight = Number(b.freightAmount ?? b.freight_amount ?? b.total_amount ?? 0) || 0;
      const addCharges =
        (Number(b.additionalCharges || 0)) ||
        (Number(b.labourCharges || 0) + Number(b.localDelivery || 0) + Number(b.packingCharges || 0) + Number(b.otherCharges || 0));
      const fin = calculateConsignmentFinancials({
        baseFreight,
        additionalCharges: addCharges,
        discount: Number(b.discount || 0),
        salesTaxEnabled: Boolean(b.salesTaxEnabled || Number(b.salesTaxRate || 0) > 0 || Number(b.salesTaxAmount || 0) > 0),
        salesTaxRate: Number(b.salesTaxRate || 0),
        incomeTaxEnabled: Boolean(b.incomeTaxEnabled || Number(b.incomeTaxRate || 0) > 0 || Number(b.incomeTaxAmount || 0) > 0),
        incomeTaxRate: Number(b.incomeTaxRate || 0),
        paidAmount: Number(b.advance_paid ?? b.paidAmount ?? 0),
      });

      const subBeforeTax = fin.subTotalExclTax;
      const stAmt = Number(b.salesTaxAmount ?? fin.salesTaxAmount) || 0;
      const whtAmt = Number(b.incomeTaxAmount ?? fin.incomeTaxAmount) || 0;
      const totalInv = Number(b.total_amount ?? fin.grandTotal) || 0;
      const adv = Number(b.advance_paid ?? b.paidAmount ?? 0) || 0;

      netFreightRevenue += subBeforeTax;
      grossBiltyTotal += totalInv;
      totalSalesTaxCollected += stAmt;
      totalWhtDeducted += whtAmt;
      totalCollectedFromBilties += adv;

      const authority = String(b.taxAuthority || (origin.includes('karachi') ? 'SRB' : 'PRA')).toUpperCase();
      if (stAmt > 0) {
        if (authority === 'SRB') srbTaxTotal += stAmt;
        else if (authority === 'PRA') praTaxTotal += stAmt;
        else otherTaxTotal += stAmt;

        taxRegisterRows.push({
          id: b.id,
          docType: 'BILTY',
          docNumber: b.manual_bilty_number || b.bilty_number || b.biltyNumber || b.id,
          date: b.date || b.created_at,
          party: b.sender_name || b.receiver_name || 'Customer',
          authority,
          baseAmount: subBeforeTax,
          salesTaxRate: Number(b.salesTaxRate || 0),
          salesTaxAmount: stAmt,
          whtAmount: whtAmt,
          netPayable: totalInv - whtAmt,
        });
      }
    }

    // Add Consolidated ST Bills from SETTING_KEYS.INVOICES into Tax Registers (without double counting revenue)
    for (const inv of Array.isArray(invoices) ? invoices : []) {
      const stAmt = Number(inv.salesTaxAmount || 0);
      if (stAmt <= 0) continue;
      const authCode = String(inv.taxAuthority || 'PRA').toUpperCase();
      if (!inv.biltyIds || inv.biltyIds.length === 0) {
        totalSalesTaxCollected += stAmt;
        if (authCode === 'SRB') srbTaxTotal += stAmt;
        else if (authCode === 'PRA') praTaxTotal += stAmt;
        else otherTaxTotal += stAmt;
      }
      taxRegisterRows.push({
        id: inv.id,
        docType: 'ST_BILL',
        docNumber: inv.invoiceNumber || inv.id,
        date: inv.date || inv.createdAt,
        party: inv.customerName || 'Corporate Client',
        authority: authCode,
        baseAmount: Number(inv.freightSubtotal || 0),
        salesTaxRate: Number(inv.salesTaxRate || 0),
        salesTaxAmount: stAmt,
        whtAmount: Number(inv.incomeTaxAmount || 0),
        netPayable: Number(inv.netPayable || inv.grossTotal || 0),
      });
    }

    const deletedCashbookIds = await readCloudSetting<string[]>(SETTING_KEYS.CASHBOOK_DELETED_IDS, []);
    const deletedCbSet = new Set((Array.isArray(deletedCashbookIds) ? deletedCashbookIds : []).map((id) => String(id).trim()));

    // Cash Book balances & Operating Expense Folders (EXCLUDING internal transfers, PRESERVING archived history!)
    const bookMap = new Map<string, any>();
    for (const def of INITIAL_CASH_BOOKS) {
      if (def?.id && !deletedCbSet.has(String(def.id).trim())) {
        bookMap.set(String(def.id).trim(), { ...def });
      }
    }
    for (const cb of Array.isArray(customCashBooks) ? customCashBooks : []) {
      if (!cb?.id) continue;
      const cid = String(cb.id).trim();
      if (deletedCbSet.has(cid) || String(cb.status || '').toUpperCase() === 'DELETED') {
        bookMap.delete(cid);
        continue;
      }
      bookMap.set(cid, { ...(bookMap.get(cid) || {}), ...cb });
    }
    const allBooks = Array.from(bookMap.values());
    const validTxs = (Array.isArray(cashTxs) ? cashTxs : []).filter((t) => t && !t.isDeleted);
    const cashBookSummaries = allBooks.map((b) => {
      const bookTxs = validTxs.filter((t) => String(t.cashBookId) === String(b.id));
      const cr = bookTxs.reduce((acc, t) => acc + (Number(t.credit) || 0), 0);
      const dr = bookTxs.reduce((acc, t) => acc + (Number(t.debit) || 0), 0);
      return {
        id: b.id,
        name: b.name,
        city: b.city || 'Lahore',
        status: b.status || 'ACTIVE',
        openingBalance: Number(b.openingBalance) || 0,
        totalCredits: cr,
        totalDebits: dr,
        balance: (Number(b.openingBalance) || 0) + cr - dr,
      };
    });

    const folderMap = new Map<string, { folder: string; count: number; totalAmount: number }>();
    let operatingExpensesTotal = 0;
    let internalTransfersTotal = 0;
    let internalTransfersCount = 0;
    let nonInternalCashInTotal = 0;

    for (const tx of validTxs) {
      const isTransfer = Boolean(tx.isInternalTransfer || tx.targetAccountType === 'CASH_BOOK_TRANSFER');
      const debit = Number(tx.debit) || 0;
      const credit = Number(tx.credit) || 0;

      if (isTransfer) {
        if (debit > 0) {
          internalTransfersTotal += debit;
          internalTransfersCount++;
        }
        continue;
      }

      if (credit > 0) nonInternalCashInTotal += credit;

      if (debit > 0) {
        operatingExpensesTotal += debit;
        const folder = tx.expenseFolder || tx.category || 'Misc';
        const cur = folderMap.get(folder) || { folder, count: 0, totalAmount: 0 };
        cur.count += 1;
        cur.totalAmount += debit;
        folderMap.set(folder, cur);
      }
    }

    const expenseFolders = Array.from(folderMap.values()).sort((a, b) => b.totalAmount - a.totalAmount);

    // Challan Trip P&L (centralized here instead of Challan In-Transit)
    const challanPnl = rawChallans.map((c: any) => {
      const m = challanMeta[String(c.id)] || {};
      const merged = { ...c, ...m };
      const biltiesTotal = Number(merged.totalBiltiesFreight || merged.total_amount || 0);
      const truckHire = Number(merged.truckFreight || merged.truck_freight || 0);
      const commission = Number(merged.commission || merged.commission_deduction || 0);
      const labourCost = Number(merged.labourCost || 0);
      const vehicleExpense = Number(merged.vehicleExpense || 0);
      const otherExpenses = Number(merged.otherExpenses || 0);
      const netProfit = biltiesTotal - truckHire - commission - labourCost - vehicleExpense - otherExpenses;
      return {
        id: c.id,
        challanNumber: merged.challan_number || merged.challanNumber || c.id,
        date: merged.dispatch_date || merged.created_at,
        truckNumber: merged.truck_number || merged.truckNumber || '-',
        hiringMode: merged.hiringMode || (merged.brokerName ? 'MARKET_BROKER' : 'COMPANY_FLEET'),
        brokerName: merged.brokerName || '',
        origin: merged.origin_hub || merged.origin || '-',
        destination: merged.destination_hub || merged.destination || '-',
        status: merged.status || 'IN_TRANSIT',
        biltiesFreight: biltiesTotal,
        truckHire,
        commission,
        labourCost,
        vehicleExpense,
        otherExpenses,
        netProfit,
      };
    });

    const totalChallanProfit = challanPnl.reduce((s, r) => s + r.netProfit, 0);

    // Party Receivables & Payables
    const cashCustomerPaidMap = new Map<string, number>();
    for (const tx of Array.isArray(cashTxs) ? cashTxs : []) {
      if (tx.customerId && Number(tx.credit) > 0 && !tx.isInternalTransfer) {
        const k = String(tx.customerId);
        cashCustomerPaidMap.set(k, (cashCustomerPaidMap.get(k) || 0) + Number(tx.credit));
      }
    }

    const customerReceivables = rawCustomers.map((c: any) => {
      const cId = String(c.id);
      const cName = String(c.name || '').trim().toLowerCase();
      const matchedBilties = activeBilties.filter(
        (b: any) =>
          String(b.customer_id || '') === cId ||
          String(b.sender_name || '').trim().toLowerCase() === cName ||
          String(b.receiver_name || '').trim().toLowerCase() === cName
      );
      const billed = matchedBilties.reduce((s: number, b: any) => s + (Number(b.total_amount || 0)), 0);
      const adv = matchedBilties.reduce((s: number, b: any) => s + (Number(b.advance_paid || 0)), 0);
      const cashPaid = cashCustomerPaidMap.get(cId) || 0;
      const openBal = Number(c.opening_balance || 0);
      const balance = openBal + billed - adv - cashPaid;
      return {
        id: c.id,
        name: c.name,
        city: c.city || 'Karachi',
        phone: c.phone || '',
        billed,
        paid: adv + cashPaid,
        balance,
      };
    });

    const totalReceivables = customerReceivables.reduce((s, r) => s + (r.balance > 0 ? r.balance : 0), 0);
    const totalCollected = totalCollectedFromBilties + nonInternalCashInTotal;
    const netOperatingProfit = netFreightRevenue - operatingExpensesTotal;

    const marketPayables = (Array.isArray(marketVehicles) ? marketVehicles : []).map((mv: any) => ({
      id: mv.id,
      name: mv.vehicleNumber,
      sublabel: mv.brokerName || mv.ownerName || 'Market Truck',
      totalFreight: Number(mv.totalFreight || 0),
      totalPaid: Number(mv.totalAdvancePaid || 0),
      balanceDue: Number(mv.totalBalanceDue || 0),
    }));

    const supplierStaffPayables = [
      ...(Array.isArray(staffList) ? staffList : []).map((s: any) => ({
        id: s.id,
        name: s.name,
        kind: 'STAFF',
        balanceDue: Number(s.currentBalance || 0),
      })),
      ...(Array.isArray(suppliers) ? suppliers : []).map((s: any) => ({
        id: s.id,
        name: s.name,
        kind: 'SUPPLIER',
        balanceDue: Number(s.currentBalance || 0),
      })),
    ];

    return NextResponse.json({
      success: true,
      data: {
        summary: {
          totalCustomers: rawCustomers.length,
          totalDrivers,
          totalVehicles,
          totalConsignments: activeBilties.length,
          deliveredConsignments: deliveredCount,
          inTransitConsignments: inTransitCount,
          grossBiltyTotal,
          netFreightRevenue,
          totalFreightRevenue: netFreightRevenue,
          totalSalesTaxCollected,
          praTaxTotal,
          srbTaxTotal,
          otherTaxTotal,
          totalWhtDeducted,
          totalCollected,
          totalOutstanding: totalReceivables,
          operatingExpensesTotal,
          netOperatingProfit,
          internalTransfersTotal,
          internalTransfersCount,
          totalChallanProfit,
        },
        warehouseComparison: {
          lahore: {
            count: lahoreCount,
            percentage: activeBilties.length > 0 ? Math.round((lahoreCount / activeBilties.length) * 100) : 0,
          },
          karachi: {
            count: karachiCount,
            percentage: activeBilties.length > 0 ? Math.round((karachiCount / activeBilties.length) * 100) : 0,
          },
        },
        cashBooks: cashBookSummaries,
        expenseFolders,
        taxRegisterRows: taxRegisterRows.sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime()),
        challanPnl,
        customerReceivables: customerReceivables.sort((a, b) => b.balance - a.balance),
        marketPayables,
        supplierStaffPayables,
      },
    });
  } catch (error: any) {
    console.error('Error generating reports:', error);
    return NextResponse.json({ success: false, error: error?.message || 'Failed to generate reports' }, { status: 500 });
  }
}
