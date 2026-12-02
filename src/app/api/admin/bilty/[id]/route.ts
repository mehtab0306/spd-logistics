import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { validateAdminPermission, validateAdminSession } from '@/lib/auth';
import { hasPermission } from '@/lib/permissions';
import { getCentralCollection, saveCentralRecord, deleteCentralRecord } from '@/lib/server-store';
import { supabase, isSupabaseConfigured, isValidUUID } from '@/lib/supabase';
import { readCloudSetting, writeCloudSetting, SETTING_KEYS } from '@/lib/cloud-meta';
import { calculateConsignmentFinancials, formatActualCargoItems } from '@/lib/accounting-math';

export const dynamic = 'force-dynamic';

async function resolveParams(params: Promise<{ id: string }> | { id: string }) {
  if (params && typeof (params as any).then === 'function') {
    return await params;
  }
  return params as { id: string };
}

function findBiltyMeta(metaMap: Record<string, any>, idOrNum: string, biltyNum?: string) {
  if (!metaMap || typeof metaMap !== 'object') return {};
  if (metaMap[idOrNum]) return metaMap[idOrNum];
  if (biltyNum && metaMap[biltyNum]) return metaMap[biltyNum];
  const found = Object.values(metaMap).find(
    (m: any) =>
      m &&
      (String(m.id || '') === String(idOrNum) ||
        String(m.biltyNumber || '').toUpperCase() === String(idOrNum).toUpperCase() ||
        (biltyNum && String(m.biltyNumber || '').toUpperCase() === String(biltyNum).toUpperCase()))
  );
  return found || {};
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const auth = await validateAdminPermission(request, 'bilty_view');
    if (auth.errorResponse) return auth.errorResponse;

    const { id: rawId } = await resolveParams(params);
    const id = decodeURIComponent(rawId || '').trim();

    if (!id) {
      return NextResponse.json({ success: false, error: 'Bilty identifier is required' }, { status: 400 });
    }

    let single: any = null;
    const biltyMetaMap = await readCloudSetting<Record<string, any>>(SETTING_KEYS.BILTY_META, {});

    // 1. Supabase cloud database lookup (prefer live cloud record)
    if (isSupabaseConfigured) {
      try {
        let sbQuery = supabase.from('bilties').select('*');
        if (isValidUUID(id)) {
          sbQuery = sbQuery.or(`id.eq.${id},bilty_number.eq.${id},manual_bilty_number.eq.${id}`);
        } else {
          sbQuery = sbQuery.or(`bilty_number.eq.${id},manual_bilty_number.eq.${id}`);
        }
        const { data: sbRow } = await sbQuery.maybeSingle();

        if (sbRow) {
          const meta = findBiltyMeta(biltyMetaMap, sbRow.id, sbRow.bilty_number);
          const cargoSummary = formatActualCargoItems({ ...meta, items: meta.items });
          const freightBase = Number(meta.freightAmount ?? sbRow.freight_amount ?? 0);
          const totalPackages = Number(sbRow.total_packages ?? sbRow.packages_count ?? meta.packagesCount ?? cargoSummary.totalPackages) || 1;
          const weightVal = Number(sbRow.actual_weight ?? sbRow.weight ?? meta.weight ?? cargoSummary.totalWeight) || 0;

          single = {
            ...meta,
            id: sbRow.id || sbRow.bilty_number,
            biltyNumber: sbRow.bilty_number || sbRow.id,
            manualBiltyNumber: sbRow.manual_bilty_number || sbRow.bilty_number,
            trackingId: meta.trackingId || sbRow.bilty_number || sbRow.id,
            bookingDate: sbRow.booking_date || meta.bookingDate || sbRow.created_at || new Date().toISOString(),
            date: sbRow.booking_date || meta.bookingDate || sbRow.created_at || new Date().toISOString(),
            senderName: sbRow.sender_name || meta.senderName || 'Walk-in Shipper',
            senderPhone: sbRow.sender_phone || meta.senderPhone || '',
            receiverName: sbRow.receiver_name || meta.receiverName || 'Consignee',
            receiverPhone: sbRow.receiver_phone || meta.receiverPhone || '',
            origin: sbRow.origin_station || meta.origin || 'Karachi',
            destination: sbRow.destination_station || meta.destination || 'Lahore',
            freightAmount: freightBase,
            freight: freightBase,
            totalFreight: Number(meta.totalAmount ?? sbRow.freight_amount ?? 0),
            totalAmount: Number(meta.totalAmount ?? sbRow.freight_amount ?? 0),
            paidAmount: Number(sbRow.advance_paid ?? meta.paidAmount ?? 0),
            remainingBalance: Number(sbRow.remaining_balance ?? meta.remainingBalance ?? 0),
            paymentMode: sbRow.payment_mode || meta.paymentMode || 'TO-PAY',
            status: sbRow.status || meta.status || 'Booked',
            shipmentStatus: (sbRow.status || meta.shipmentStatus || 'BOOKED').toUpperCase(),
            itemDescription: meta.itemDescription || meta.packageDetails || cargoSummary.summary || 'General Cargo',
            packageDetails: meta.packageDetails || meta.itemDescription || cargoSummary.summary || 'General Cargo',
            packagesCount: totalPackages,
            quantity: totalPackages,
            weight: weightVal,
            actualWeight: weightVal,
            chargedWeight: Number(sbRow.charged_weight ?? meta.chargedWeight ?? weightVal) || weightVal,
          };
        }
      } catch (sbErr) {
        console.warn('Supabase lookup in /api/admin/bilty/[id] notice:', sbErr);
      }
    }

    // 2. Prisma database lookup fallback
    if (!single) {
      try {
        single = await prisma.consignment.findFirst({
          where: {
            OR: [
              { id },
              { biltyNumber: { equals: id } },
              { biltyNumber: { equals: id.toUpperCase() } },
              { trackingId: { equals: id } },
              { trackingId: { equals: id.toUpperCase() } },
            ],
          },
          include: {
            customer: true,
            sender: true,
            receiver: true,
            driver: true,
            vehicle: true,
            challan: true,
            trackingEvents: { orderBy: { timestamp: 'desc' } },
            payments: { orderBy: { date: 'desc' } },
          },
        });
        if (single) {
          const meta = findBiltyMeta(biltyMetaMap, single.id, single.biltyNumber);
          single = { ...single, ...meta };
        }
      } catch (dbErr) {
        console.warn('[API /admin/bilty/[id]] DB lookup warning:', dbErr);
      }
    }

    // 3. Central serverless collection lookup
    if (!single) {
      const central = getCentralCollection('bilties');
      const hit = central.find(
        (b: any) =>
          String(b.id) === String(id) ||
          String(b.biltyNumber || '').toUpperCase() === String(id).toUpperCase() ||
          String(b.trackingId || '').toUpperCase() === String(id).toUpperCase()
      );
      if (hit) {
        const meta = findBiltyMeta(biltyMetaMap, hit.id, hit.biltyNumber);
        single = { ...hit, ...meta };
      }
    }

    if (single) {
      return NextResponse.json({ success: true, data: single });
    }

    return NextResponse.json({ success: false, error: `Bilty record #${id} not found` }, { status: 404 });
  } catch (error: any) {
    console.error('[API /admin/bilty/[id]] Error:', error);
    return NextResponse.json({ success: false, error: error.message || 'Internal error' }, { status: 500 });
  }
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const auth = await validateAdminSession(request);
    if (auth.errorResponse) return auth.errorResponse;
    if (
      !hasPermission(auth.session, 'bilty_edit') &&
      !hasPermission(auth.session, 'delivery') &&
      !hasPermission(auth.session, 'challan')
    ) {
      return NextResponse.json({ success: false, error: 'Forbidden: Missing permission to update bilty' }, { status: 403 });
    }

    const { id: rawId } = await resolveParams(params);
    const id = decodeURIComponent(rawId || '').trim();
    const body = await request.json();

    const calc =
      body.freight !== undefined || body.freightAmount !== undefined
        ? calculateConsignmentFinancials({
            freight: body.freightAmount ?? body.freight ?? 0,
            additionalChargesBreakdown: body.additionalChargesBreakdown,
            additionalCharges: body.additionalCharges,
            labourCharges: body.labourCharges,
            godownCharges: body.godownCharges ?? body.godownStorage,
            otherCharges: body.otherCharges,
            discount: body.discount,
            salesTaxRate: body.salesTaxRate,
            incomeTaxRate: body.incomeTaxRate,
            paidAmount: body.paidAmount ?? 0,
          })
        : null;

    let updated: any = null;
    try {
      updated = await prisma.consignment.update({
        where: { id },
        data: {
          biltyNumber: body.biltyNumber,
          shipmentStatus: body.shipmentStatus,
          notes: body.notes,
        },
      });
    } catch {
      // Fallback update when using cloud-only record
    }

    const biltyMetaMap = await readCloudSetting<Record<string, any>>(SETTING_KEYS.BILTY_META, {});
    const existingMeta = findBiltyMeta(biltyMetaMap, id, body.biltyNumber);
    const metaKey = existingMeta?.id || id;

    const updatedMeta = {
      ...existingMeta,
      ...body,
      id: metaKey,
      ...(calc
        ? {
            freightAmount: calc.baseFreight,
            additionalCharges: calc.additionalChargesTotal,
            discount: calc.discount,
            subTotal: calc.subTotal,
            salesTaxRate: calc.salesTaxRate,
            salesTaxAmount: calc.salesTaxAmount,
            incomeTaxRate: calc.incomeTaxRate,
            incomeTaxAmount: calc.incomeTaxAmount,
            totalAmount: calc.grandTotal,
            paidAmount: calc.paidAmount,
            remainingBalance: calc.remainingBalance,
          }
        : {}),
      updatedAt: new Date().toISOString(),
    };
    biltyMetaMap[metaKey] = updatedMeta;
    await writeCloudSetting(SETTING_KEYS.BILTY_META, biltyMetaMap);

    if (isSupabaseConfigured) {
      try {
        const updatePayload: Record<string, any> = { updated_at: new Date().toISOString() };
        if (body.senderName) updatePayload.sender_name = body.senderName;
        if (body.senderPhone !== undefined) updatePayload.sender_phone = body.senderPhone || null;
        if (body.receiverName) updatePayload.receiver_name = body.receiverName;
        if (body.receiverPhone !== undefined) updatePayload.receiver_phone = body.receiverPhone || null;
        if (body.origin) updatePayload.origin_station = body.origin;
        if (body.destination) updatePayload.destination_station = body.destination;
        if (body.packagesCount || body.quantity) {
          updatePayload.total_packages = Number(body.packagesCount || body.quantity) || 1;
        }
        if (body.weight !== undefined) {
          updatePayload.actual_weight = Number(body.weight) || 0;
          updatePayload.charged_weight = Number(body.chargedWeight ?? body.weight) || 0;
        }
        if (calc) {
          updatePayload.freight_amount = calc.grandTotal;
          updatePayload.advance_paid = calc.paidAmount;
          updatePayload.remaining_balance = calc.remainingBalance;
        } else {
          if (body.totalAmount !== undefined || body.totalFreight !== undefined) {
            updatePayload.freight_amount = Number(body.totalAmount || body.totalFreight) || 0;
          }
          if (body.paidAmount !== undefined) updatePayload.advance_paid = Number(body.paidAmount) || 0;
          if (body.remainingBalance !== undefined) updatePayload.remaining_balance = Number(body.remainingBalance) || 0;
        }
        if (body.shipmentStatus || body.status) updatePayload.status = body.shipmentStatus || body.status;
        if (body.paymentMode) updatePayload.payment_mode = body.paymentMode;
        if (body.bookingDate) updatePayload.booking_date = body.bookingDate;

        const matchExpr = isValidUUID(id)
          ? `id.eq.${id},bilty_number.eq.${id}`
          : `bilty_number.eq.${id}`;
        await supabase.from('bilties').update(updatePayload).or(matchExpr);
      } catch (sbErr) {
        console.warn('Supabase update in /api/admin/bilty/[id] notice:', sbErr);
      }
    }

    const merged = { ...(updated || {}), ...updatedMeta };
    saveCentralRecord('bilties', merged);

    return NextResponse.json({ success: true, data: merged });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const auth = await validateAdminPermission(request, 'allow_delete');
    if (auth.errorResponse) return auth.errorResponse;

    const { id: rawId } = await resolveParams(params);
    const id = decodeURIComponent(rawId || '').trim();

    try {
      await prisma.consignment.update({
        where: { id },
        data: { shipmentStatus: 'DELETED' },
      });
    } catch {}

    if (isSupabaseConfigured) {
      try {
        const matchExpr = isValidUUID(id)
          ? `id.eq.${id},bilty_number.eq.${id}`
          : `bilty_number.eq.${id}`;
        await supabase
          .from('bilties')
          .update({ is_deleted: true, deleted_at: new Date().toISOString(), status: 'DELETED' })
          .or(matchExpr);
      } catch (sbErr) {
        console.warn('Supabase delete in /api/admin/bilty/[id] notice:', sbErr);
      }
    }

    deleteCentralRecord('bilties', id);

    return NextResponse.json({ success: true, message: 'Bilty moved to deleted/trash' });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
