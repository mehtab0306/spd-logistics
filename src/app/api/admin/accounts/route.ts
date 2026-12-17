import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { validateAdminPermission } from '@/lib/auth';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { SETTING_KEYS, readCloudSetting, writeCloudSetting, checkAndMarkIdempotencyKey } from '@/lib/cloud-meta';
import { calculateConsignmentFinancials, formatActualCargoItems } from '@/lib/accounting-math';

export const dynamic = 'force-dynamic';

function normName(v?: string | null): string {
  return String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export async function GET(request: Request) {
  try {
    const auth = await validateAdminPermission(request, 'accounts_ledger');
    if (auth.errorResponse) return auth.errorResponse;

    const { searchParams } = new URL(request.url);
    const search = (searchParams.get('search') || '').trim().toLowerCase();

    const [
      biltyMetaMap,
      invoicesList,
      cashTxs,
      partyAdjustments,
      customerRelations,
    ] = await Promise.all([
      readCloudSetting<Record<string, any>>(SETTING_KEYS.BILTY_META, {}),
      readCloudSetting<any[]>(SETTING_KEYS.INVOICES, []),
      readCloudSetting<any[]>(SETTING_KEYS.CASH_TRANSACTIONS, []),
      readCloudSetting<any[]>(SETTING_KEYS.PARTY_ADJUSTMENTS, []),
      readCloudSetting<Record<string, any>>(SETTING_KEYS.CUSTOMER_RELATIONS, {}),
    ]);

    // 1. Collect all genuine Customers from Prisma + Supabase
    const customerMap = new Map<string, any>();
    const custNameToId = new Map<string, string>();

    try {
      const pCusts = await prisma.customer.findMany({
        where: { status: { not: 'DELETED' } },
        include: { account: true },
        orderBy: { createdAt: 'desc' },
      });
      for (const c of pCusts) {
        const rel = customerRelations[c.id] || {};
        if (rel.isDeleted) continue;
        customerMap.set(c.id, { ...c, ...rel, id: c.id });
        if (c.name) custNameToId.set(normName(c.name), c.id);
        if (c.companyName) custNameToId.set(normName(c.companyName), c.id);
      }
    } catch {}

    if (isSupabaseConfigured) {
      try {
        const { data: sbCusts } = await supabase
          .from('customers')
          .select('*')
          .order('created_at', { ascending: false });
        if (Array.isArray(sbCusts)) {
          for (const c of sbCusts) {
            const cId = String(c.id || '');
            const rel = customerRelations[cId] || {};
            if (rel.isDeleted) continue;
            if (!customerMap.has(cId)) {
              customerMap.set(cId, {
                id: cId,
                name: c.name,
                companyName: c.company_name || c.name,
                city: c.city || 'Karachi',
                phone: c.phone || '',
                openingBalance: Number(c.opening_balance) || 0,
                accountType: 'CORPORATE_CLIENT',
                ...rel,
              });
            }
            if (c.name) custNameToId.set(normName(c.name), cId);
            if (c.company_name) custNameToId.set(normName(c.company_name), cId);
          }
        }
      } catch {}
    }

    // 2. Collect all genuine non-deleted Bilties from Supabase + Prisma + biltyMetaMap
    const biltiesMap = new Map<string, any>();
    try {
      const pBilties = await prisma.consignment.findMany({
        orderBy: { date: 'asc' },
      });
      for (const b of pBilties) {
        const m = biltyMetaMap[b.id] || biltyMetaMap[b.biltyNumber] || {};
        if (m.isDeleted || b.shipmentStatus === 'DELETED') continue;
        biltiesMap.set(b.id, { ...b, ...m, id: b.id, biltyNumber: b.biltyNumber });
      }
    } catch {}

    if (isSupabaseConfigured) {
      try {
        const { data: sbBilties } = await supabase
          .from('bilties')
          .select('*')
          .order('created_at', { ascending: true });
        if (Array.isArray(sbBilties)) {
          for (const b of sbBilties) {
            const bId = String(b.id || '');
            const bNo = String(b.bilty_number || bId);
            const m = biltyMetaMap[bId] || biltyMetaMap[bNo] || {};
            if (m.isDeleted || b.status === 'DELETED') continue;
            if (biltiesMap.has(bId)) continue;
            const fin = calculateConsignmentFinancials({
              freightCharges: m.freightCharges ?? b.total_amount,
              labourCharges: m.labourCharges ?? 0,
              otherCharges: m.otherCharges ?? 0,
              salesTaxRate: m.salesTaxRate ?? 0,
              incomeTaxRate: m.incomeTaxRate ?? 0,
            });
            biltiesMap.set(bId, {
              id: bId,
              biltyNumber: bNo,
              trackingId: b.tracking_id || bNo,
              senderName: b.sender_name || m.senderName || '',
              receiverName: b.receiver_name || m.receiverName || '',
              senderId: m.senderId || null,
              receiverId: m.receiverId || null,
              customerId: m.customerId || null,
              billTo: m.billTo || 'Sender',
              origin: b.origin || m.origin || '',
              destination: b.destination || m.destination || '',
              quantity: Number(m.quantity ?? b.packages ?? 1),
              weight: Number(m.weight ?? b.weight ?? 0),
              packageDetails: m.packageDetails || '',
              items: m.items || [],
              freightCharges: fin.freightCharges,
              labourCharges: fin.labourCharges,
              otherCharges: fin.otherCharges,
              salesTaxRate: fin.salesTaxRate,
              salesTaxAmount: fin.salesTaxAmount,
              incomeTaxRate: fin.incomeTaxRate,
              incomeTaxAmount: fin.incomeTaxAmount,
              totalAmount: Number(b.total_amount ?? fin.totalAmount) || fin.totalAmount,
              paidAmount: Number(m.paidAmount ?? b.advance_paid ?? 0) || 0,
              paymentType: b.payment_type || m.paymentType || 'CREDIT',
              poNumber: m.poNumber || m.orderNumber || '',
              blNumber: m.blNumber || '',
              invoiceNumber: m.invoiceNumber || m.salesTaxBillNumber || m.billNumber || '',
              date: m.date || b.created_at,
              createdAt: b.created_at,
            });
          }
        }
      } catch {}
    }

    // Index Invoices by biltyNumber & id to attach Bill # cleanly
    const biltyToBillMap = new Map<string, string>();
    const invoicePaidByParty = new Map<string, any[]>();
    for (const inv of Array.isArray(invoicesList) ? invoicesList : []) {
      if (!inv || inv.status === 'CANCELLED') continue;
      for (const bId of inv.biltyIds || []) {
        biltyToBillMap.set(String(bId), inv.invoiceNumber);
      }
      for (const bNo of inv.biltyNumbers || []) {
        biltyToBillMap.set(String(bNo), inv.invoiceNumber);
      }
      const pKey = normName(inv.customerName);
      if (pKey) {
        const list = invoicePaidByParty.get(pKey) || [];
        list.push(inv);
        invoicePaidByParty.set(pKey, list);
      }
    }

    // 3. Build unified list of genuine party accounts
    const accountsList: any[] = [];
    const seenParties = new Set<string>();

    const allBilties = Array.from(biltiesMap.values());
    const now = new Date();
    const curMonthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    const buildAccountLedger = (acc: any) => {
      const custId = acc.customerId || acc.id;
      const partyNames = [acc.accountName, acc.customer?.name, acc.customer?.companyName]
        .map(normName)
        .filter(Boolean);
      const uniqueNames = Array.from(new Set(partyNames));

      // Filter bilties strictly billed to THIS party
      const matchedBilties = allBilties.filter((b: any) => {
        if (b.customerId && custId && String(b.customerId) === String(custId)) return true;
        const billToRecv = String(b.billTo || '').toLowerCase() === 'receiver';
        if (billToRecv) {
          if (b.receiverId && custId && String(b.receiverId) === String(custId)) return true;
          return uniqueNames.includes(normName(b.receiverName));
        } else {
          if (b.senderId && custId && String(b.senderId) === String(custId)) return true;
          return uniqueNames.includes(normName(b.senderName));
        }
      });

      const transactions: any[] = [];
      const opening = Number(acc.openingBalance) || 0;
      if (opening !== 0) {
        transactions.push({
          id: `open-${acc.id}`,
          date: '2026-01-01',
          billNumber: 'OB-001',
          biltyNumber: '-',
          orderNumber: '-',
          blNumber: '-',
          goodsSummary: 'Opening Balance Brought Forward',
          hasSalesTax: false,
          freight: 0,
          tax: 0,
          total: opening,
          debit: opening > 0 ? opening : 0,
          credit: opening < 0 ? Math.abs(opening) : 0,
          balance: opening,
          rowStatus: opening > 0 ? 'Pending' : 'Clear',
          source: 'OPENING',
        });
      }

      const postedPaymentKeys = new Set<string>();
      const opCities = new Set<string>();
      const paymentModes = new Set<string>();
      let monthlyBusiness = 0;

      // Bilty debit entries & inline booking advances
      for (const b of matchedBilties) {
        if (b.origin) opCities.add(String(b.origin).trim());
        if (b.destination) opCities.add(String(b.destination).trim());
        if (b.paymentType) paymentModes.add(String(b.paymentType).toUpperCase());

        const bDate = String(b.date || b.createdAt || '');
        const bFreight = Number(b.freightCharges ?? b.totalAmount ?? 0) || 0;
        const bTax = (Number(b.salesTaxAmount) || 0) + (Number(b.incomeTaxAmount) || 0);
        const bTotal = Number(b.totalAmount ?? bFreight + bTax) || 0;

        if (bDate.slice(0, 7) === curMonthPrefix) {
          monthlyBusiness += bTotal;
        }

        const cargo = formatActualCargoItems(b).summary;
        const goodsSummary = `${b.quantity || 1} Pkgs ${cargo}${b.weight ? ` • ${b.weight}kg` : ''} (${b.origin || ''} → ${b.destination || ''})`;
        const billNo = b.invoiceNumber || biltyToBillMap.get(String(b.id)) || biltyToBillMap.get(String(b.biltyNumber)) || '-';

        transactions.push({
          id: `bilty-deb-${b.id}`,
          date: bDate,
          billNumber: billNo,
          biltyNumber: b.biltyNumber,
          orderNumber: b.poNumber || '-',
          blNumber: b.blNumber || '-',
          goodsSummary,
          hasSalesTax: Number(b.salesTaxAmount || 0) > 0,
          freight: bFreight + (Number(b.labourCharges) || 0) + (Number(b.otherCharges) || 0),
          tax: bTax,
          total: bTotal,
          debit: bTotal,
          credit: 0,
          balance: 0,
          rowStatus: 'Pending',
          source: 'BILTY',
        });

        // If advance was paid on booking and not duplicated via Cash Book / Invoice
        const adv = Number(b.paidAmount) || 0;
        if (adv > 0) {
          postedPaymentKeys.add(`adv-${b.biltyNumber}`);
          transactions.push({
            id: `bilty-adv-${b.id}`,
            date: bDate,
            billNumber: billNo,
            biltyNumber: b.biltyNumber,
            orderNumber: b.poNumber || '-',
            blNumber: b.blNumber || '-',
            goodsSummary: `Advance Received on Bilty #${b.biltyNumber}`,
            hasSalesTax: false,
            freight: 0,
            tax: 0,
            total: adv,
            debit: 0,
            credit: adv,
            balance: 0,
            rowStatus: 'Clear',
            source: 'BILTY_ADVANCE',
          });
        }
      }

      // Cash Book Customer receipts (skip internal transfers!)
      for (const ctx of Array.isArray(cashTxs) ? cashTxs : []) {
        if (!ctx || ctx.isDeleted || ctx.isInternalTransfer) continue;
        const credAmt = Number(ctx.credit ?? (ctx.type === 'IN' || ctx.txType === 'CREDIT' ? ctx.amount : 0)) || 0;
        if (credAmt <= 0) continue;
        const pIdMatch =
          custId &&
          (String(ctx.customerId || '') === String(custId) ||
            String(ctx.targetAccountId || '') === String(custId) ||
            String(ctx.linkedAccountId || '') === String(custId));
        const pNameMatch = uniqueNames.includes(
          normName(ctx.linkedAccountName || ctx.targetAccountName || ctx.party || ctx.accountPerson)
        );
        if (!pIdMatch && !pNameMatch) continue;

        const key = String(ctx.id || ctx.voucherNumber);
        if (postedPaymentKeys.has(key)) continue;
        postedPaymentKeys.add(key);

        transactions.push({
          id: `cash-${ctx.id}`,
          date: ctx.date || ctx.createdAt,
          billNumber: ctx.invoiceNumber || ctx.voucherNumber || '-',
          biltyNumber: ctx.biltyNumber || '-',
          orderNumber: '-',
          blNumber: '-',
          goodsSummary: `Cash Book (${ctx.cashBookName || ctx.bookName || 'Cash'}) — ${ctx.description || 'Payment Received'}`,
          hasSalesTax: false,
          freight: 0,
          tax: 0,
          total: credAmt,
          debit: 0,
          credit: credAmt,
          balance: 0,
          rowStatus: 'Clear',
          source: 'CASH_BOOK',
        });
      }

      // Manual Account Adjustments persisted in PARTY_ADJUSTMENTS
      for (const adj of Array.isArray(partyAdjustments) ? partyAdjustments : []) {
        if (!adj || adj.isDeleted) continue;
        if (adj.accountId !== acc.id && adj.customerId !== custId && !uniqueNames.includes(normName(adj.accountName))) {
          continue;
        }
        const amtDebit = Number(adj.debit) || 0;
        const amtCredit = Number(adj.credit) || 0;
        transactions.push({
          id: `adj-${adj.id}`,
          date: adj.date || adj.createdAt,
          billNumber: adj.voucherNumber || '-',
          biltyNumber: adj.biltyNumber || '-',
          orderNumber: adj.orderNumber || '-',
          blNumber: adj.blNumber || '-',
          goodsSummary: adj.description || 'Ledger Adjustment',
          hasSalesTax: false,
          freight: amtDebit,
          tax: 0,
          total: amtDebit || amtCredit,
          debit: amtDebit,
          credit: amtCredit,
          balance: 0,
          rowStatus: amtCredit > 0 ? 'Clear' : 'Pending',
          source: 'MANUAL',
        });
      }

      // Chronological ascending sort to compute exact running balance & Pending/Clear
      transactions.sort((a, b) => new Date(a.date || 0).getTime() - new Date(b.date || 0).getTime());

      let running = 0;
      let totalDebits = 0;
      let totalCredits = 0;
      for (const tx of transactions) {
        running += (Number(tx.debit) || 0) - (Number(tx.credit) || 0);
        tx.balance = running;
        if (tx.source !== 'OPENING') {
          totalDebits += Number(tx.debit) || 0;
          totalCredits += Number(tx.credit) || 0;
        }
        tx.rowStatus = running <= 0 ? 'Clear' : tx.credit > 0 ? 'Clear' : 'Pending';
      }

      // Determine latest activity timestamp (sorted latest activity to TOP!)
      const latestTx = transactions.length > 0 ? transactions[transactions.length - 1] : null;
      const latestBilty = matchedBilties.length > 0
        ? [...matchedBilties].sort((a, b) => new Date(b.date || b.createdAt || 0).getTime() - new Date(a.date || a.createdAt || 0).getTime())[0]
        : null;

      const lastTxDate = latestTx?.date || acc.createdAt || '';
      const billingType =
        paymentModes.size > 1
          ? 'Credit & Cash'
          : paymentModes.has('CASH') || paymentModes.has('PAID')
            ? 'Cash'
            : 'Credit';

      return {
        id: acc.id,
        accountName: acc.accountName,
        accountNumber: acc.accountNumber || `ACC-${String(custId).slice(-4).toUpperCase()}`,
        accountType: acc.accountType || 'CORPORATE_CLIENT',
        customerId: custId,
        homeCity: acc.customer?.city || acc.homeCity || 'Karachi',
        operatingCities: Array.from(opCities),
        billingType,
        openingBalance: opening,
        totalDebits,
        totalCredits,
        currentBalance: running,
        monthlyBusiness,
        lastTxDate,
        latestBilty: latestBilty
          ? {
              biltyNumber: latestBilty.biltyNumber,
              date: latestBilty.date || latestBilty.createdAt,
              route: `${latestBilty.origin} → ${latestBilty.destination}`,
              amount: Number(latestBilty.totalAmount) || 0,
            }
          : null,
        transactions,
        customer: acc.customer || null,
        status: acc.status || 'ACTIVE',
      };
    };

    for (const c of Array.from(customerMap.values())) {
      const nameKey = normName(c.companyName || c.name);
      if (!nameKey || seenParties.has(nameKey)) continue;
      seenParties.add(nameKey);
      accountsList.push(
        buildAccountLedger({
          id: `acc-${c.id}`,
          accountName: c.companyName || c.name,
          accountNumber: `ACC-${String(c.id).slice(-4).toUpperCase()}`,
          accountType: 'CORPORATE_CLIENT',
          openingBalance: Number(c.openingBalance) || 0,
          customerId: c.id,
          customer: c,
          createdAt: c.createdAt,
        })
      );
    }

    // Sort by latest activity DESCENDING (most active/recent at top!)
    accountsList.sort((a, b) => new Date(b.lastTxDate || 0).getTime() - new Date(a.lastTxDate || 0).getTime());

    let result = accountsList;
    if (search) {
      result = result.filter((a) =>
        [a.accountName, a.accountNumber, a.homeCity, ...(a.operatingCities || [])]
          .filter(Boolean)
          .some((x) => String(x).toLowerCase().includes(search))
      );
    }

    return NextResponse.json({
      success: true,
      accounts: result,
      totalCount: result.length,
    });
  } catch (error: any) {
    console.error('Error fetching accounts:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to fetch accounts', accounts: [] },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const auth = await validateAdminPermission(request, 'accounts_ledger');
    if (auth.errorResponse) return auth.errorResponse;

    const body = await request.json();
    const { action } = body;

    if (action === 'add_transaction') {
      const {
        idempotencyKey,
        accountId,
        customerId,
        accountName,
        voucherNumber,
        description,
        debit = 0,
        credit = 0,
        paymentMethod = 'CASH',
        date = new Date().toISOString().slice(0, 10),
      } = body;

      if (!accountId || !description) {
        return NextResponse.json(
          { success: false, error: 'Account ID and description are required' },
          { status: 400 }
        );
      }

      if (idempotencyKey) {
        const idem = await checkAndMarkIdempotencyKey(`acc-adj:${idempotencyKey}`);
        if (idem.isDuplicate) {
          return NextResponse.json({ success: true, duplicate: true });
        }
      }

      const list = await readCloudSetting<any[]>(SETTING_KEYS.PARTY_ADJUSTMENTS, []);
      const entry = {
        id: `adj-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        accountId,
        customerId: customerId || null,
        accountName: accountName || '',
        voucherNumber: voucherNumber || `VCH-${Math.floor(1000 + Math.random() * 9000)}`,
        description: String(description).trim(),
        debit: Number(debit) || 0,
        credit: Number(credit) || 0,
        paymentMethod,
        date,
        createdBy: auth.session.email || 'Admin',
        createdAt: new Date().toISOString(),
      };
      list.push(entry);
      await writeCloudSetting(SETTING_KEYS.PARTY_ADJUSTMENTS, list);
      return NextResponse.json({ success: true, transaction: entry });
    }

    if (action === 'save_relationship') {
      const { customerId, agreedRates, paymentTerms, portalStatus, accountNotes } = body;
      if (!customerId) {
        return NextResponse.json({ success: false, error: 'Customer ID is required' }, { status: 400 });
      }
      const relMap = await readCloudSetting<Record<string, any>>(SETTING_KEYS.CUSTOMER_RELATIONS, {});
      relMap[customerId] = {
        ...(relMap[customerId] || {}),
        agreedRates: agreedRates || '',
        paymentTerms: paymentTerms || '30 Days Credit',
        portalStatus: portalStatus || 'ACTIVE',
        accountNotes: accountNotes || '',
        updatedAt: new Date().toISOString(),
      };
      await writeCloudSetting(SETTING_KEYS.CUSTOMER_RELATIONS, relMap);
      return NextResponse.json({ success: true, data: relMap[customerId] });
    }

    return NextResponse.json({ success: false, error: 'Invalid action' }, { status: 400 });
  } catch (error: any) {
    console.error('Error in accounts POST:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Operation failed' },
      { status: 500 }
    );
  }
}
