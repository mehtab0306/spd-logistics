import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { hashPassword, validateAdminPermission } from '@/lib/auth';
import { supabase, isSupabaseConfigured, safeUpsertDriver, generateUUID, isValidUUID } from '@/lib/supabase';
import { SETTING_KEYS, readCloudSetting, writeCloudSetting } from '@/lib/cloud-meta';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const auth = await validateAdminPermission(request, 'drivers');
    if (auth.errorResponse) return auth.errorResponse;

    const { searchParams } = new URL(request.url);
    const search = (searchParams.get('search') || '').trim().toLowerCase();
    const status = (searchParams.get('status') || '').trim();

    const [driverMetaMap, driverLedgerMap, challanMetaMap] = await Promise.all([
      readCloudSetting<Record<string, any>>(SETTING_KEYS.DRIVER_META, {}),
      readCloudSetting<Record<string, any[]>>(SETTING_KEYS.DRIVER_LEDGER, {}),
      readCloudSetting<Record<string, any>>(SETTING_KEYS.CHALLAN_META, {}),
    ]);

    const tripCounts = new Map<string, number>();
    for (const c of Object.values(challanMetaMap)) {
      if (c && !c.isDeleted) {
        const key = c.driverId || String(c.driverName || '').trim().toLowerCase();
        if (key) tripCounts.set(key, (tripCounts.get(key) || 0) + 1);
      }
    }

    const driverList: any[] = [];
    const seenIds = new Set<string>();

    const pushMerged = (raw: any) => {
      const dId = String(raw.id || '');
      if (!dId || seenIds.has(dId)) return;
      const meta = driverMetaMap[dId] || {};
      if (meta.isDeleted || raw.status === 'DELETED') return;

      const ledgerEntries = Array.isArray(driverLedgerMap[dId]) ? driverLedgerMap[dId] : [];
      const ledgerBalance = ledgerEntries.reduce(
        (sum: number, e: any) => sum + ((Number(e.credit) || 0) - (Number(e.debit) || 0)),
        0
      );
      const nameKey = String(raw.name || meta.name || '').trim().toLowerCase();
      const chakarCount =
        (tripCounts.get(dId) || 0) ||
        (nameKey ? tripCounts.get(nameKey) || 0 : 0) ||
        Number(raw._count?.consignments || 0);

      driverList.push({
        ...raw,
        ...meta,
        id: dId,
        name: raw.name || meta.name || 'Unnamed Driver',
        phone: raw.phone || meta.phone || '',
        contact: raw.contact || raw.phone || meta.phone || '',
        cnic: raw.cnic || meta.cnic || '',
        licenseNumber: raw.licenseNumber || raw.license_number || meta.licenseNumber || '',
        vehicleNumber: raw.vehicleNumber || raw.vehicle_number || meta.vehicleNumber || '',
        status: meta.status || raw.status || 'AVAILABLE',
        photo: meta.photo || raw.photo || raw.avatar_url || null,
        tripCount: chakarCount,
        ledgerEntriesCount: ledgerEntries.length,
        ledgerBalance,
        createdAt: raw.createdAt || raw.created_at || meta.createdAt || new Date().toISOString(),
      });
      seenIds.add(dId);
    };

    try {
      const pDrivers = await prisma.driver.findMany({
        where: { status: { not: 'DELETED' } },
        include: {
          user: { select: { id: true, email: true, status: true, lastLoginAt: true } },
          vehicles: true,
          consignments: {
            take: 5,
            orderBy: { date: 'desc' },
            select: { id: true, biltyNumber: true, shipmentStatus: true, origin: true, destination: true, date: true },
          },
          _count: { select: { consignments: true } },
        },
        orderBy: { createdAt: 'desc' },
      });
      for (const r of pDrivers) pushMerged(r);
    } catch {}

    if (isSupabaseConfigured) {
      try {
        const { data: sbDrivers } = await supabase
          .from('drivers')
          .select('*')
          .order('created_at', { ascending: false });
        if (Array.isArray(sbDrivers)) {
          for (const r of sbDrivers) pushMerged(r);
        }
      } catch (sbErr) {
        console.warn('Supabase drivers query notice:', sbErr);
      }
    }

    for (const [k, m] of Object.entries(driverMetaMap)) {
      if (m && !m.isDeleted && !seenIds.has(k)) {
        pushMerged({ id: k, ...m });
      }
    }

    let result = driverList;
    if (status && status !== 'ALL') {
      result = result.filter((d) => String(d.status || '').toUpperCase() === status.toUpperCase());
    }
    if (search) {
      result = result.filter((d) =>
        [d.name, d.phone, d.cnic, d.licenseNumber, d.vehicleNumber, d.driverRank, d.employmentType]
          .filter(Boolean)
          .some((f) => String(f).toLowerCase().includes(search))
      );
    }

    return NextResponse.json({ success: true, data: result });
  } catch (error: any) {
    console.error('Error fetching drivers:', error);
    return NextResponse.json({ success: false, error: error.message || 'Failed to fetch drivers', data: [] }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await validateAdminPermission(request, 'drivers');
    if (auth.errorResponse) return auth.errorResponse;

    const body = await request.json();
    const {
      id: bodyId,
      name,
      phone,
      email,
      password = 'driver123',
      cnic,
      licenseNumber,
      licenseExpiry,
      licenseTypes = [],
      drivenVehicleTypes = [],
      experienceYears,
      driverRank = 'Senior Driver',
      joiningDate,
      employmentType = 'Permanent',
      cnicFrontPhoto,
      cnicBackPhoto,
      licenseFrontPhoto,
      licenseBackPhoto,
      salary,
      salaryBasis = 'Monthly Salary',
      address,
      emergencyContact,
      assignedVehicleId,
      vehicleNumber,
      status = 'AVAILABLE',
      photo,
      notes,
    } = body;

    if (!name || !String(name).trim()) {
      return NextResponse.json({ success: false, error: 'Driver name is required' }, { status: 400 });
    }

    const cleanPhone = phone ? String(phone).trim() : null;
    const cleanPhoneDigits = cleanPhone ? cleanPhone.replace(/[^0-9]/g, '') : '';
    const driverEmail = (
      email?.trim() ||
      (cleanPhoneDigits
        ? `driver.${cleanPhoneDigits}@spdlogistics.com`
        : `driver.${Date.now().toString().slice(-6)}${Math.floor(100 + Math.random() * 900)}@spdlogistics.com`)
    ).toLowerCase();

    let driverId = bodyId && isValidUUID(bodyId) ? bodyId : generateUUID();
    let result: any = null;

    try {
      const hashedPassword = await hashPassword(password);
      result = await prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email: driverEmail,
            password: hashedPassword,
            name: String(name).trim(),
            phone: cleanPhone,
            role: 'DRIVER',
            avatar: photo || null,
            status: status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
          },
        });
        const driver = await tx.driver.create({
          data: {
            userId: user.id,
            name: String(name).trim(),
            phone: cleanPhone,
            contact: cleanPhone,
            cnic: cnic || null,
            licenseNumber: licenseNumber || null,
            licenseExpiry: licenseExpiry ? new Date(licenseExpiry) : null,
            address: address || null,
            emergencyContact: emergencyContact || null,
            vehicleNumber: vehicleNumber || null,
            assignedVehicleId: assignedVehicleId || null,
            status,
            photo: photo || null,
            notes: notes || null,
          },
        });
        driverId = driver.id;
        return { driver, user };
      });
    } catch {}

    if (isSupabaseConfigured) {
      try {
        const { data: sbRes } = await safeUpsertDriver({
          id: driverId,
          name: String(name).trim(),
          phone: cleanPhone,
          cnic: cnic?.trim() || null,
          license_number: licenseNumber?.trim() || null,
          vehicle_number: vehicleNumber?.trim() || null,
          status: status || 'AVAILABLE',
          avatar_url: photo || null,
        });
        if (sbRes?.id) driverId = sbRes.id;
      } catch (sbErr) {
        console.warn('Supabase driver upsert notice:', sbErr);
      }
    }

    const driverMetaMap = await readCloudSetting<Record<string, any>>(SETTING_KEYS.DRIVER_META, {});
    const metaEntry = {
      id: driverId,
      name: String(name).trim(),
      phone: cleanPhone || '',
      cnic: cnic?.trim() || '',
      licenseNumber: licenseNumber?.trim() || '',
      licenseExpiry: licenseExpiry || '',
      licenseTypes: Array.isArray(licenseTypes) ? licenseTypes : [],
      drivenVehicleTypes: Array.isArray(drivenVehicleTypes) ? drivenVehicleTypes : [],
      experienceYears: experienceYears || '',
      driverRank,
      joiningDate: joiningDate || '',
      employmentType,
      cnicFrontPhoto: cnicFrontPhoto || '',
      cnicBackPhoto: cnicBackPhoto || '',
      licenseFrontPhoto: licenseFrontPhoto || '',
      licenseBackPhoto: licenseBackPhoto || '',
      salary: salary || '',
      salaryBasis,
      address: address?.trim() || '',
      emergencyContact: emergencyContact?.trim() || '',
      vehicleNumber: vehicleNumber?.trim() || '',
      assignedVehicleId: assignedVehicleId || null,
      status: status || 'AVAILABLE',
      photo: photo || '',
      notes: notes?.trim() || '',
      createdAt: new Date().toISOString(),
    };
    driverMetaMap[driverId] = metaEntry;
    await writeCloudSetting(SETTING_KEYS.DRIVER_META, driverMetaMap);

    return NextResponse.json({
      success: true,
      data: {
        driver: result?.driver ? { ...result.driver, ...metaEntry } : metaEntry,
        user: result?.user || { id: generateUUID(), email: driverEmail, status: 'ACTIVE' },
      },
    });
  } catch (error: any) {
    console.error('Error creating driver:', error);
    return NextResponse.json({ success: false, error: error.message || 'Internal server error' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const auth = await validateAdminPermission(request, 'drivers');
    if (auth.errorResponse) return auth.errorResponse;

    const body = await request.json();
    const { id, password, ...updateData } = body;

    if (!id) {
      return NextResponse.json({ success: false, error: 'Driver ID is required' }, { status: 400 });
    }

    try {
      const driver = await prisma.driver.findUnique({ where: { id }, include: { user: true } });
      if (driver) {
        if (password && driver.userId) {
          const hashedPassword = await hashPassword(password);
          await prisma.user.update({ where: { id: driver.userId }, data: { password: hashedPassword } }).catch(() => {});
        }
        await prisma.driver.update({
          where: { id },
          data: {
            name: updateData.name ?? driver.name,
            phone: updateData.phone ?? driver.phone,
            contact: updateData.phone ?? driver.contact,
            cnic: updateData.cnic !== undefined ? updateData.cnic : driver.cnic,
            licenseNumber: updateData.licenseNumber !== undefined ? updateData.licenseNumber : driver.licenseNumber,
            licenseExpiry: updateData.licenseExpiry ? new Date(updateData.licenseExpiry) : driver.licenseExpiry,
            address: updateData.address !== undefined ? updateData.address : driver.address,
            emergencyContact: updateData.emergencyContact !== undefined ? updateData.emergencyContact : driver.emergencyContact,
            vehicleNumber: updateData.vehicleNumber !== undefined ? updateData.vehicleNumber : driver.vehicleNumber,
            assignedVehicleId: updateData.assignedVehicleId !== undefined ? updateData.assignedVehicleId : driver.assignedVehicleId,
            status: updateData.status ?? driver.status,
            photo: updateData.photo !== undefined ? updateData.photo : driver.photo,
            notes: updateData.notes !== undefined ? updateData.notes : driver.notes,
          },
        });
      }
    } catch {}

    if (isSupabaseConfigured && isValidUUID(id)) {
      try {
        const sbPatch: any = {};
        if (updateData.name) sbPatch.name = String(updateData.name).trim();
        if (updateData.phone !== undefined) sbPatch.phone = updateData.phone || null;
        if (updateData.cnic !== undefined) sbPatch.cnic = updateData.cnic || null;
        if (updateData.licenseNumber !== undefined) sbPatch.license_number = updateData.licenseNumber || null;
        if (updateData.vehicleNumber !== undefined) sbPatch.vehicle_number = updateData.vehicleNumber || null;
        if (updateData.status !== undefined) sbPatch.status = updateData.status;
        if (Object.keys(sbPatch).length > 0) {
          await supabase.from('drivers').update(sbPatch).eq('id', id);
        }
      } catch {}
    }

    const driverMetaMap = await readCloudSetting<Record<string, any>>(SETTING_KEYS.DRIVER_META, {});
    const merged = {
      ...(driverMetaMap[id] || {}),
      ...updateData,
      id,
      updatedAt: new Date().toISOString(),
    };
    driverMetaMap[id] = merged;
    await writeCloudSetting(SETTING_KEYS.DRIVER_META, driverMetaMap);

    return NextResponse.json({ success: true, data: merged });
  } catch (error: any) {
    console.error('Error updating driver:', error);
    return NextResponse.json({ success: false, error: error.message || 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await validateAdminPermission(request, 'allow_delete');
    if (auth.errorResponse) return auth.errorResponse;

    const { searchParams } = new URL(request.url);
    let id = searchParams.get('id');
    let force = searchParams.get('force') === '1';
    if (!id) {
      try {
        const body = await request.json();
        id = body.id;
        force = Boolean(body.force);
      } catch {}
    }
    if (!id) {
      return NextResponse.json({ success: false, error: 'Driver ID is required' }, { status: 400 });
    }

    // History protection check (unless force=true from Settings hub)
    if (!force) {
      const [challanMetaMap, driverLedgerMap] = await Promise.all([
        readCloudSetting<Record<string, any>>(SETTING_KEYS.CHALLAN_META, {}),
        readCloudSetting<Record<string, any[]>>(SETTING_KEYS.DRIVER_LEDGER, {}),
      ]);
      const hasTrips = Object.values(challanMetaMap).some((c: any) => c && !c.isDeleted && c.driverId === id);
      const hasLedger = Array.isArray(driverLedgerMap[id]) && driverLedgerMap[id].length > 0;
      if (hasTrips || hasLedger) {
        return NextResponse.json(
          {
            success: false,
            error: 'Cannot delete driver with active trip or salary ledger history. Archive or mark INACTIVE instead, or use Settings Deletion Hub.',
          },
          { status: 409 }
        );
      }
    }

    const driverMetaMap = await readCloudSetting<Record<string, any>>(SETTING_KEYS.DRIVER_META, {});
    driverMetaMap[id] = { ...(driverMetaMap[id] || {}), id, isDeleted: true, status: 'DELETED', deletedAt: new Date().toISOString() };
    await writeCloudSetting(SETTING_KEYS.DRIVER_META, driverMetaMap);

    try {
      await prisma.driver.update({ where: { id }, data: { status: 'DELETED' } });
    } catch {}

    if (isSupabaseConfigured && isValidUUID(id)) {
      await supabase.from('drivers').update({ status: 'DELETED' }).eq('id', id);
    }

    return NextResponse.json({ success: true, message: 'Driver archived/deleted successfully.' });
  } catch (error: any) {
    console.error('Error deleting driver:', error);
    return NextResponse.json({ success: false, error: error.message || 'Internal server error' }, { status: 500 });
  }
}
