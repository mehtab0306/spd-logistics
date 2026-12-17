import { NextResponse } from 'next/server';
import { validateAdminPermission, validateAdminSession } from '@/lib/auth';
import { hasPermission } from '@/lib/permissions';
import { generateUUID } from '@/lib/supabase';
import {
  SETTING_KEYS,
  readCloudSetting,
  writeCloudSetting,
  checkAndMarkIdempotencyKey,
  recordIdempotencyResult,
  getNextSequentialNumber,
} from '@/lib/cloud-meta';
import { calculateConsignmentFinancials } from '@/lib/accounting-math';

export const dynamic = 'force-dynamic';

export interface InvoiceRecord {
  id: string;
  invoiceNumber: string;
  invoiceType: 'SALES_TAX' | 'COMMERCIAL';
  taxAuthority: 'PRA' | 'SRB' | 'Other';
  customerId?: string | null;
  customerName: string;
  customerNtn?: string;
  customerAddress?: string;
  customerPhone?: string;
  billingMonth?: string;
  invoiceDate: string;
  dueDate?: string;
  biltyIds: string[];
  biltyNumbers: string[];
  lineItems: Array<{
    biltyId: string;
    biltyNumber: string;
    date: string;
    origin: string;
    destination: string;
    poNumber?: string;
    blNumber?: string;
    lcNumber?: string;
    serviceType?: string;
    description: string;
    baseFreight: number;
    additionalCharges: number;
    discount: number;
    subTotal: number;
    salesTaxRate: number;
    salesTaxAmount: number;
    incomeTaxRate: number;
    incomeTaxAmount: number;
    total: number;
  }>;
  baseFreight: number;
  additionalCharges: number;
  discount: number;
  subTotal: number;
  salesTaxRate: number;
  salesTaxAmount: number;
  incomeTaxRate: number;
  incomeTaxAmount: number;
  grandTotal: number;
  paidAmount: number;
  remainingBalance: number;
  status: 'UNPAID' | 'PARTIAL' | 'PAID' | 'CANCELLED';
  payments: Array<{
    id: string;
    date: string;
    amount: number;
    method: string;
    cashBookId?: string;
    reference?: string;
    notes?: string;
  }>;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export async function GET(request: Request) {
  try {
    const auth = await validateAdminSession(request);
    if (auth.errorResponse) return auth.errorResponse;
    if (
      !hasPermission(auth.session, 'invoices') &&
      !hasPermission(auth.session, 'tax_reports') &&
      !hasPermission(auth.session, 'accounts_ledger')
    ) {
      return NextResponse.json({ success: false, error: 'Forbidden: Missing invoices permission' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const customerId = searchParams.get('customerId') || '';
    const month = searchParams.get('month') || '';
    const authority = searchParams.get('taxAuthority') || '';
    const status = searchParams.get('status') || '';

    const invoices = await readCloudSetting<InvoiceRecord[]>(SETTING_KEYS.INVOICES, []);
    const nextInvoiceNumber = await getNextSequentialNumber('INVOICE', false);

    const filtered = (Array.isArray(invoices) ? invoices : [])
      .filter((inv) => {
        if (!inv) return false;
        if (customerId && inv.customerId !== customerId && !inv.customerName?.toLowerCase().includes(customerId.toLowerCase())) {
          return false;
        }
        if (month) {
          const invMonth = inv.billingMonth || String(inv.invoiceDate || '').slice(0, 7);
          if (invMonth !== month) return false;
        }
        if (authority && authority !== 'ALL' && inv.taxAuthority !== authority) {
          return false;
        }
        if (status && status !== 'ALL' && inv.status !== status) {
          return false;
        }
        return true;
      })
      .sort((a, b) => new Date(b.createdAt || b.invoiceDate).getTime() - new Date(a.createdAt || a.invoiceDate).getTime());

    // Tax register summary grouped by authority (PRA / SRB / Other)
    const activeTaxInvoices = filtered.filter((i) => i.status !== 'CANCELLED');
    const summary = {
      totalInvoices: activeTaxInvoices.length,
      totalExclTax: activeTaxInvoices.reduce((s, i) => s + (Number(i.subTotal) || 0), 0),
      totalSalesTax: activeTaxInvoices.reduce((s, i) => s + (Number(i.salesTaxAmount) || 0), 0),
      totalIncomeTax: activeTaxInvoices.reduce((s, i) => s + (Number(i.incomeTaxAmount) || 0), 0),
      totalGrandTotal: activeTaxInvoices.reduce((s, i) => s + (Number(i.grandTotal) || 0), 0),
      totalPaid: activeTaxInvoices.reduce((s, i) => s + (Number(i.paidAmount) || 0), 0),
      totalRemaining: activeTaxInvoices.reduce((s, i) => s + (Number(i.remainingBalance) || 0), 0),
      byAuthority: {
        PRA: activeTaxInvoices.filter((i) => i.taxAuthority === 'PRA').reduce((s, i) => s + (Number(i.salesTaxAmount) || 0), 0),
        SRB: activeTaxInvoices.filter((i) => i.taxAuthority === 'SRB').reduce((s, i) => s + (Number(i.salesTaxAmount) || 0), 0),
        Other: activeTaxInvoices.filter((i) => i.taxAuthority === 'Other').reduce((s, i) => s + (Number(i.salesTaxAmount) || 0), 0),
      },
    };

    return NextResponse.json({
      success: true,
      data: filtered,
      summary,
      nextInvoiceNumber,
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message || 'Failed fetching invoices' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await validateAdminPermission(request, 'invoices');
    if (auth.errorResponse) return auth.errorResponse;

    const body = await request.json();
    if (body.idempotencyKey) {
      const idem = await checkAndMarkIdempotencyKey(body.idempotencyKey);
      if (idem.alreadyProcessed && idem.cachedResult) {
        return NextResponse.json({ success: true, data: idem.cachedResult, deduplicated: true });
      }
    }

    const biltyIds: string[] = Array.isArray(body.biltyIds) ? body.biltyIds.map(String) : [];
    const lineItemsInput: any[] = Array.isArray(body.lineItems) ? body.lineItems : [];
    if (biltyIds.length === 0 && lineItemsInput.length === 0) {
      return NextResponse.json({ success: false, error: 'Select at least one Bilty to generate an invoice.' }, { status: 400 });
    }

    const existingInvoices = await readCloudSetting<InvoiceRecord[]>(SETTING_KEYS.INVOICES, []);
    const activeInvoices = (Array.isArray(existingInvoices) ? existingInvoices : []).filter((i) => i.status !== 'CANCELLED');

    // Double-billing prevention check across active invoices
    const alreadyBilledMap = new Map<string, string>();
    for (const inv of activeInvoices) {
      for (const bid of inv.biltyIds || []) {
        alreadyBilledMap.set(String(bid), inv.invoiceNumber);
      }
      for (const bnum of inv.biltyNumbers || []) {
        alreadyBilledMap.set(String(bnum), inv.invoiceNumber);
      }
    }

    const conflicting: string[] = [];
    for (const bid of biltyIds) {
      if (alreadyBilledMap.has(String(bid))) {
        conflicting.push(`${bid} (already on Bill #${alreadyBilledMap.get(String(bid))})`);
      }
    }
    for (const li of lineItemsInput) {
      const num = String(li.biltyNumber || '');
      if (num && alreadyBilledMap.has(num)) {
        conflicting.push(`Bilty #${num} (already on Bill #${alreadyBilledMap.get(num)})`);
      }
    }
    if (conflicting.length > 0 && !body.allowRebillOverride) {
      return NextResponse.json(
        {
          success: false,
          error: `Double-billing blocked: ${conflicting.join(', ')}. Cancel the existing bill first if you need to re-issue.`,
        },
        { status: 409 }
      );
    }

    const invoiceType: 'SALES_TAX' | 'COMMERCIAL' = body.invoiceType === 'COMMERCIAL' ? 'COMMERCIAL' : 'SALES_TAX';
    const taxAuthority: 'PRA' | 'SRB' | 'Other' =
      body.taxAuthority === 'SRB' ? 'SRB' : body.taxAuthority === 'Other' ? 'Other' : 'PRA';
    const defaultSalesTaxRate =
      body.salesTaxRate !== undefined ? Number(body.salesTaxRate) : invoiceType === 'SALES_TAX' ? 15 : 0;
    const defaultIncomeTaxRate = body.incomeTaxRate !== undefined ? Number(body.incomeTaxRate) : 0;

    const computedLines = lineItemsInput.map((li) => {
      const calc = calculateConsignmentFinancials({
        freight: Number(li.baseFreight ?? li.freightAmount ?? li.freight) || 0,
        additionalCharges: Number(li.additionalCharges) || 0,
        discount: Number(li.discount) || 0,
        salesTaxRate: li.salesTaxRate !== undefined ? Number(li.salesTaxRate) : defaultSalesTaxRate,
        incomeTaxRate: li.incomeTaxRate !== undefined ? Number(li.incomeTaxRate) : defaultIncomeTaxRate,
      });
      return {
        biltyId: String(li.biltyId || li.id || ''),
        biltyNumber: String(li.biltyNumber || ''),
        date: li.date || li.bookingDate || new Date().toISOString().slice(0, 10),
        origin: li.origin || 'Karachi',
        destination: li.destination || 'Lahore',
        poNumber: li.poNumber || '',
        blNumber: li.blNumber || '',
        lcNumber: li.lcNumber || '',
        serviceType: li.serviceType || li.consignmentType || 'Freight',
        description: li.description || li.itemDescription || 'Inter-City Freight Transport',
        baseFreight: calc.baseFreight,
        additionalCharges: calc.additionalChargesTotal,
        discount: calc.discount,
        subTotal: calc.subTotal,
        salesTaxRate: calc.salesTaxRate,
        salesTaxAmount: calc.salesTaxAmount,
        incomeTaxRate: calc.incomeTaxRate,
        incomeTaxAmount: calc.incomeTaxAmount,
        total: calc.grandTotal,
      };
    });

    const baseFreight = computedLines.reduce((s, l) => s + l.baseFreight, 0);
    const additionalCharges = computedLines.reduce((s, l) => s + l.additionalCharges, 0);
    const discount = computedLines.reduce((s, l) => s + l.discount, 0);
    const subTotal = computedLines.reduce((s, l) => s + l.subTotal, 0);
    const salesTaxAmount = computedLines.reduce((s, l) => s + l.salesTaxAmount, 0);
    const incomeTaxAmount = computedLines.reduce((s, l) => s + l.incomeTaxAmount, 0);
    const grandTotal = subTotal + salesTaxAmount + incomeTaxAmount;
    const paidAmount = Math.min(grandTotal, Math.max(0, Number(body.paidAmount) || 0));
    const remainingBalance = Math.max(0, grandTotal - paidAmount);

    const invoiceNumber =
      body.manualInvoiceNumber && String(body.manualInvoiceNumber).trim()
        ? String(body.manualInvoiceNumber).trim()
        : await getNextSequentialNumber('INVOICE', true);

    const nowIso = new Date().toISOString();
    const invoiceDate = body.invoiceDate || nowIso.slice(0, 10);

    const record: InvoiceRecord = {
      id: generateUUID(),
      invoiceNumber,
      invoiceType,
      taxAuthority,
      customerId: body.customerId || null,
      customerName: body.customerName || 'Valued Client',
      customerNtn: body.customerNtn || '',
      customerAddress: body.customerAddress || '',
      customerPhone: body.customerPhone || '',
      billingMonth: body.billingMonth || invoiceDate.slice(0, 7),
      invoiceDate,
      dueDate: body.dueDate || undefined,
      biltyIds: computedLines.map((l) => l.biltyId).filter(Boolean),
      biltyNumbers: computedLines.map((l) => l.biltyNumber).filter(Boolean),
      lineItems: computedLines,
      baseFreight,
      additionalCharges,
      discount,
      subTotal,
      salesTaxRate: defaultSalesTaxRate,
      salesTaxAmount,
      incomeTaxRate: defaultIncomeTaxRate,
      incomeTaxAmount,
      grandTotal,
      paidAmount,
      remainingBalance,
      status: remainingBalance <= 0 && grandTotal > 0 ? 'PAID' : paidAmount > 0 ? 'PARTIAL' : 'UNPAID',
      payments: paidAmount > 0
        ? [
            {
              id: `pay-${Date.now()}`,
              date: invoiceDate,
              amount: paidAmount,
              method: body.paymentMethod || 'Initial Advance',
              notes: 'Applied at billing',
            },
          ]
        : [],
      notes: body.notes || '',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await writeCloudSetting(SETTING_KEYS.INVOICES, [record, ...existingInvoices]);

    // Link invoiceNumber / salesTaxBillNumber back onto each Bilty's cloud meta so Bilty list & print reflect it immediately
    try {
      const biltyMetaMap = await readCloudSetting<Record<string, any>>(SETTING_KEYS.BILTY_META, {});
      let changed = false;
      for (const li of computedLines) {
        for (const key of Object.keys(biltyMetaMap)) {
          const m = biltyMetaMap[key];
          if (m && (m.id === li.biltyId || m.biltyNumber === li.biltyNumber)) {
            biltyMetaMap[key] = {
              ...m,
              invoiceId: record.id,
              invoiceNumber: record.invoiceNumber,
              ...(invoiceType === 'SALES_TAX' ? { salesTaxBillNumber: record.invoiceNumber, taxAuthority } : {}),
            };
            changed = true;
          }
        }
        if (li.biltyId && !biltyMetaMap[li.biltyId]) {
          biltyMetaMap[li.biltyId] = {
            id: li.biltyId,
            biltyNumber: li.biltyNumber,
            invoiceId: record.id,
            invoiceNumber: record.invoiceNumber,
            ...(invoiceType === 'SALES_TAX' ? { salesTaxBillNumber: record.invoiceNumber, taxAuthority } : {}),
          };
          changed = true;
        }
      }
      if (changed) {
        await writeCloudSetting(SETTING_KEYS.BILTY_META, biltyMetaMap);
      }
    } catch (linkErr) {
      console.warn('[Invoices] bilty_meta link warning:', linkErr);
    }

    if (body.idempotencyKey) {
      await recordIdempotencyResult(body.idempotencyKey, record);
    }

    return NextResponse.json({ success: true, data: record });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message || 'Failed creating invoice' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const auth = await validateAdminPermission(request, 'invoices');
    if (auth.errorResponse) return auth.errorResponse;

    const body = await request.json();
    const { id, action, paymentAmount, paymentDate, paymentMethod, cashBookId, reference, notes, idempotencyKey } = body;

    if (!id) {
      return NextResponse.json({ success: false, error: 'Invoice ID is required' }, { status: 400 });
    }

    if (idempotencyKey) {
      const idem = await checkAndMarkIdempotencyKey(idempotencyKey);
      if (idem.alreadyProcessed && idem.cachedResult) {
        return NextResponse.json({ success: true, data: idem.cachedResult, deduplicated: true });
      }
    }

    const invoices = await readCloudSetting<InvoiceRecord[]>(SETTING_KEYS.INVOICES, []);
    const idx = invoices.findIndex((inv) => inv.id === id || inv.invoiceNumber === id);
    if (idx === -1) {
      return NextResponse.json({ success: false, error: 'Invoice not found' }, { status: 404 });
    }

    const target = { ...invoices[idx] };

    if (action === 'CANCEL') {
      target.status = 'CANCELLED';
      target.updatedAt = new Date().toISOString();
      invoices[idx] = target;
      await writeCloudSetting(SETTING_KEYS.INVOICES, invoices);

      // Unlink bilties cleanly so they become billable again
      try {
        const biltyMetaMap = await readCloudSetting<Record<string, any>>(SETTING_KEYS.BILTY_META, {});
        let changed = false;
        for (const k of Object.keys(biltyMetaMap)) {
          if (biltyMetaMap[k]?.invoiceId === target.id) {
            delete biltyMetaMap[k].invoiceId;
            delete biltyMetaMap[k].invoiceNumber;
            delete biltyMetaMap[k].salesTaxBillNumber;
            changed = true;
          }
        }
        if (changed) await writeCloudSetting(SETTING_KEYS.BILTY_META, biltyMetaMap);
      } catch {}

      return NextResponse.json({ success: true, data: target });
    }

    if (action === 'RECORD_PAYMENT') {
      const amt = Math.max(0, Number(paymentAmount) || 0);
      if (amt <= 0) {
        return NextResponse.json({ success: false, error: 'Payment amount must be greater than zero' }, { status: 400 });
      }
      const nextPaid = Number(target.paidAmount || 0) + amt;
      target.paidAmount = nextPaid;
      target.remainingBalance = Math.max(0, Number(target.grandTotal || 0) - nextPaid);
      target.status = target.remainingBalance <= 0 ? 'PAID' : 'PARTIAL';
      target.payments = [
        ...(target.payments || []),
        {
          id: `pay-${Date.now()}`,
          date: paymentDate || new Date().toISOString().slice(0, 10),
          amount: amt,
          method: paymentMethod || 'Bank / Cash',
          cashBookId: cashBookId || undefined,
          reference: reference || target.invoiceNumber,
          notes: notes || '',
        },
      ];
      target.updatedAt = new Date().toISOString();
      invoices[idx] = target;
      await writeCloudSetting(SETTING_KEYS.INVOICES, invoices);

      // If Cash Book selected, post Cash IN into cash_transactions_v1 atomically!
      if (cashBookId) {
        try {
          const txs = await readCloudSetting<any[]>(SETTING_KEYS.CASH_TRANSACTIONS, []);
          const alreadyPosted = idempotencyKey && txs.some((t) => t.idempotencyKey === idempotencyKey);
          if (!alreadyPosted) {
            txs.unshift({
              id: generateUUID(),
              idempotencyKey: idempotencyKey || `inv-pay-${target.id}-${Date.now()}`,
              cashBookId,
              type: 'IN',
              txType: 'CREDIT',
              date: paymentDate || new Date().toISOString().slice(0, 10),
              amount: amt,
              credit: amt,
              debit: 0,
              category: 'Invoice Collection',
              targetAccountType: 'CUSTOMER',
              targetAccountId: target.customerId || null,
              targetAccountName: target.customerName,
              customerId: target.customerId || null,
              linkedAccountId: target.customerId || null,
              linkedAccountName: target.customerName,
              party: target.customerName,
              accountPerson: target.customerName,
              invoiceId: target.id,
              invoiceNumber: target.invoiceNumber,
              referenceNo: reference || target.invoiceNumber,
              description: `Bill #${target.invoiceNumber} payment from ${target.customerName}`,
              createdAt: new Date().toISOString(),
            });
            await writeCloudSetting(SETTING_KEYS.CASH_TRANSACTIONS, txs);
          }
        } catch (cbErr) {
          console.warn('[Invoices] cash_transactions sync warning:', cbErr);
        }
      }

      if (idempotencyKey) {
        await recordIdempotencyResult(idempotencyKey, target);
      }

      return NextResponse.json({ success: true, data: target });
    }

    return NextResponse.json({ success: false, error: 'Unsupported action' }, { status: 400 });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message || 'Failed updating invoice' }, { status: 500 });
  }
}
