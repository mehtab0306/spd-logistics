import { NextResponse } from 'next/server';
import { validateAdminPermission } from '@/lib/auth';
import { supabase, isSupabaseConfigured, isValidUUID } from '@/lib/supabase';
import prisma from '@/lib/prisma';
import { SETTING_KEYS, readCloudSetting, writeCloudSetting } from '@/lib/cloud-meta';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const auth = await validateAdminPermission(request, 'allow_delete');
    if (auth.errorResponse) return auth.errorResponse;

    const [sequences, relMap, biltyMeta, vehMeta, drvMeta] = await Promise.all([
      readCloudSetting<Record<string, number>>(SETTING_KEYS.NUMBER_SEQUENCES, {
        BILTY: 1000,
        CHALLAN: 100,
        INVOICE: 1000,
        ST_BILL: 100,
      }),
      readCloudSetting<Record<string, any>>(SETTING_KEYS.CUSTOMER_RELATIONS, {}),
      readCloudSetting<Record<string, any>>(SETTING_KEYS.BILTY_META, {}),
      readCloudSetting<Record<string, any>>(SETTING_KEYS.VEHICLE_META, {}),
      readCloudSetting<Record<string, any>>(SETTING_KEYS.DRIVER_META, {}),
    ]);

    let customers: any[] = [];
    let vehicles: any[] = [];
    let drivers: any[] = [];
    let bilties: any[] = [];

    if (isSupabaseConfigured) {
      const [cRes, vRes, dRes, bRes] = await Promise.allSettled([
        supabase.from('customers').select('id, name, phone, city').order('name'),
        supabase.from('vehicles').select('id, vehicle_number, vehicle_type').order('vehicle_number'),
        supabase.from('drivers').select('id, name, phone').order('name'),
        supabase.from('bilties').select('id, bilty_number, manual_bilty_number, sender_name, receiver_name, customer_id, status, is_deleted').order('created_at', { ascending: false }).limit(200),
      ]);
      if (cRes.status === 'fulfilled' && Array.isArray(cRes.value.data)) {
        customers = cRes.value.data.filter((c: any) => !relMap[String(c.id)]?.isDeleted);
      }
      if (vRes.status === 'fulfilled' && Array.isArray(vRes.value.data)) {
        vehicles = vRes.value.data.filter((v: any) => !vehMeta[String(v.id)]?.isDeleted);
      }
      if (dRes.status === 'fulfilled' && Array.isArray(dRes.value.data)) {
        drivers = dRes.value.data.filter((d: any) => !drvMeta[String(d.id)]?.isDeleted);
      }
      if (bRes.status === 'fulfilled' && Array.isArray(bRes.value.data)) {
        bilties = bRes.value.data.filter((b: any) => !b.is_deleted && b.status !== 'DELETED' && !biltyMeta[String(b.id)]?.isDeleted);
      }
    }

    return NextResponse.json({
      success: true,
      sequences,
      entities: {
        customers: customers.map((c) => {
          const nameLow = String(c.name || '').trim().toLowerCase();
          const linkedBilties = bilties.filter(
            (b) =>
              String(b.customer_id || '') === String(c.id) ||
              String(b.sender_name || '').trim().toLowerCase() === nameLow ||
              String(b.receiver_name || '').trim().toLowerCase() === nameLow
          ).length;
          return { id: c.id, label: c.name, sublabel: `${c.city || ''} • ${c.phone || ''}`, linkedCount: linkedBilties };
        }),
        vehicles: vehicles.map((v) => ({
          id: v.id,
          label: v.vehicle_number,
          sublabel: v.vehicle_type || 'Company Vehicle',
          linkedCount: 0,
        })),
        drivers: drivers.map((d) => ({
          id: d.id,
          label: d.name,
          sublabel: d.phone || 'Driver',
          linkedCount: 0,
        })),
        bilties: bilties.slice(0, 50).map((b) => ({
          id: b.id,
          label: b.manual_bilty_number || b.bilty_number || b.id,
          sublabel: `${b.sender_name || ''} → ${b.receiver_name || ''}`,
          linkedCount: 0,
        })),
      },
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || 'Failed to load Safe Deletion Hub' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await validateAdminPermission(request, 'allow_delete');
    if (auth.errorResponse) return auth.errorResponse;

    const body = await request.json();
    const { action } = body;

    if (action === 'update_sequences') {
      const current = await readCloudSetting<Record<string, number>>(SETTING_KEYS.NUMBER_SEQUENCES, {});
      const updated = {
        ...current,
        ...(body.BILTY !== undefined ? { BILTY: Math.max(1, Number(body.BILTY) || 1), biltyNext: Math.max(1, Number(body.BILTY) || 1) } : {}),
        ...(body.CHALLAN !== undefined ? { CHALLAN: Math.max(1, Number(body.CHALLAN) || 1), challanNext: Math.max(1, Number(body.CHALLAN) || 1) } : {}),
        ...(body.INVOICE !== undefined ? { INVOICE: Math.max(1, Number(body.INVOICE) || 1), invoiceNext: Math.max(1, Number(body.INVOICE) || 1) } : {}),
        ...(body.ST_BILL !== undefined ? { ST_BILL: Math.max(1, Number(body.ST_BILL) || 1), stBillNext: Math.max(1, Number(body.ST_BILL) || 1) } : {}),
      };
      await writeCloudSetting(SETTING_KEYS.NUMBER_SEQUENCES, updated);
      return NextResponse.json({ success: true, sequences: updated, message: 'Sequential starting numbers saved.' });
    }

    if (action === 'safe_delete') {
      const { entityType, id } = body;
      if (!entityType || !id) {
        return NextResponse.json({ success: false, error: 'entityType and id are required' }, { status: 400 });
      }

      if (entityType === 'CUSTOMER') {
        const relMap = await readCloudSetting<Record<string, any>>(SETTING_KEYS.CUSTOMER_RELATIONS, {});
        relMap[String(id)] = {
          ...(relMap[String(id)] || {}),
          isDeleted: true,
          portalStatus: 'REVOKED',
          deletedAt: new Date().toISOString(),
          deletedBy: auth.user.email,
        };
        await writeCloudSetting(SETTING_KEYS.CUSTOMER_RELATIONS, relMap);
        if (isSupabaseConfigured && isValidUUID(String(id))) {
          try { await supabase.from('customers').delete().eq('id', id); } catch {}
        }
        await prisma.customer.update({ where: { id }, data: { status: 'DELETED' } }).catch(() => {});
        return NextResponse.json({ success: true, message: 'Customer safely archived/removed.' });
      }

      if (entityType === 'VEHICLE') {
        const vehMeta = await readCloudSetting<Record<string, any>>(SETTING_KEYS.VEHICLE_META, {});
        vehMeta[String(id)] = {
          ...(vehMeta[String(id)] || {}),
          isDeleted: true,
          deletedAt: new Date().toISOString(),
          deletedBy: auth.user.email,
        };
        await writeCloudSetting(SETTING_KEYS.VEHICLE_META, vehMeta);
        if (isSupabaseConfigured && isValidUUID(String(id))) {
          try { await supabase.from('vehicles').delete().eq('id', id); } catch {}
        }
        await prisma.vehicle.update({ where: { id }, data: { status: 'DELETED' } }).catch(() => {});
        return NextResponse.json({ success: true, message: 'Vehicle safely archived/removed.' });
      }

      if (entityType === 'DRIVER') {
        const drvMeta = await readCloudSetting<Record<string, any>>(SETTING_KEYS.DRIVER_META, {});
        drvMeta[String(id)] = {
          ...(drvMeta[String(id)] || {}),
          isDeleted: true,
          deletedAt: new Date().toISOString(),
          deletedBy: auth.user.email,
        };
        await writeCloudSetting(SETTING_KEYS.DRIVER_META, drvMeta);
        if (isSupabaseConfigured && isValidUUID(String(id))) {
          try { await supabase.from('drivers').delete().eq('id', id); } catch {}
        }
        await prisma.driver.update({ where: { id }, data: { status: 'DELETED' } }).catch(() => {});
        return NextResponse.json({ success: true, message: 'Driver safely archived/removed.' });
      }

      if (entityType === 'BILTY') {
        const bMeta = await readCloudSetting<Record<string, any>>(SETTING_KEYS.BILTY_META, {});
        bMeta[String(id)] = {
          ...(bMeta[String(id)] || {}),
          isDeleted: true,
          deletedAt: new Date().toISOString(),
          deletedBy: auth.user.email,
        };
        await writeCloudSetting(SETTING_KEYS.BILTY_META, bMeta);
        if (isSupabaseConfigured && isValidUUID(String(id))) {
          try { await supabase.from('bilties').update({ is_deleted: true, status: 'DELETED' }).eq('id', id); } catch {}
        }
        await prisma.consignment.update({ where: { id }, data: { shipmentStatus: 'DELETED' } }).catch(() => {});
        return NextResponse.json({ success: true, message: 'Bilty safely archived (soft-deleted).' });
      }

      return NextResponse.json({ success: false, error: 'Unsupported entityType' }, { status: 400 });
    }

    return NextResponse.json({ success: false, error: 'Unsupported action' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || 'Safe deletion error' }, { status: 500 });
  }
}
