import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { validateAdminPermission } from '@/lib/auth';
import { supabase, isSupabaseConfigured, safeUpsertVehicle, generateUUID, isValidUUID } from '@/lib/supabase';
import { SETTING_KEYS, readCloudSetting, writeCloudSetting } from '@/lib/cloud-meta';

export const dynamic = 'force-dynamic';

function normalizePlateKey(plate: string): string {
  return String(plate || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export async function GET(request: Request) {
  try {
    const auth = await validateAdminPermission(request, 'vehicles');
    if (auth.errorResponse) return auth.errorResponse;

    const { searchParams } = new URL(request.url);
    const search = (searchParams.get('search') || '').trim().toLowerCase();
    const status = (searchParams.get('status') || '').trim();

    const [vehicleMetaMap, challanMetaMap, vehAccMap] = await Promise.all([
      readCloudSetting<Record<string, any>>(SETTING_KEYS.VEHICLE_META, {}),
      readCloudSetting<Record<string, any>>(SETTING_KEYS.CHALLAN_META, {}),
      readCloudSetting<Record<string, any>>(SETTING_KEYS.VEHICLE_ACCOUNTING, {}),
    ]);

    const vehiclesList: any[] = [];
    const seenIds = new Set<string>();
    const seenPlates = new Set<string>();

    const pushMerged = (raw: any) => {
      const vId = String(raw.id || '');
      const plate = String(raw.vehicleNumber || raw.registration_number || raw.registrationNumber || '').trim().toUpperCase();
      const plateKey = normalizePlateKey(plate);
      const meta = vehicleMetaMap[vId] || (plateKey ? vehicleMetaMap[plateKey] : null) || {};
      if (meta.isDeleted || raw.status === 'DELETED') return;
      if (vId && seenIds.has(vId)) return;
      if (plateKey && seenPlates.has(plateKey)) return;

      // Compute active/last route & trip count
      const matchedChallans = Object.values(challanMetaMap).filter(
        (c: any) => c && !c.isDeleted && (c.vehicleId === vId || (plateKey && normalizePlateKey(c.truckNumber) === plateKey))
      );
      const acc = vehAccMap[vId] || (plateKey ? vehAccMap[plateKey] : null) || { trips: [], expenses: [] };

      const merged = {
        ...raw,
        ...meta,
        id: vId || plateKey,
        vehicleNumber: plate || meta.vehicleNumber || meta.registrationNumber || 'N/A',
        registrationNumber: raw.registrationNumber || raw.registration_number || plate || meta.registrationNumber || '',
        vehicleType: meta.vehicleType || raw.vehicleType || raw.type || 'Heavy Truck',
        make: meta.make || raw.make || '',
        model: meta.model || raw.model || '',
        capacity: meta.capacity ?? raw.capacity ?? 0,
        authorizedCapacity: meta.authorizedCapacity ?? raw.capacity ?? '',
        loadedCapacity: meta.loadedCapacity ?? '',
        currentLocation: meta.currentLocation || raw.currentLocation || raw.current_location || 'Hub',
        currentRoute: meta.currentRoute || raw.route || '',
        status: meta.operationalStatus || meta.status || raw.status || 'AVAILABLE',
        tripCount: matchedChallans.length,
        tripsLoggedCount: Array.isArray(acc.trips) ? acc.trips.length : 0,
        maintenanceExpensesCount: Array.isArray(acc.expenses) ? acc.expenses.length : 0,
        createdAt: raw.createdAt || raw.created_at || meta.createdAt || new Date().toISOString(),
      };
      vehiclesList.push(merged);
      if (vId) seenIds.add(vId);
      if (plateKey) seenPlates.add(plateKey);
    };

    try {
      const pVehicles = await prisma.vehicle.findMany({
        include: {
          driver: { select: { id: true, name: true, phone: true, status: true } },
          _count: { select: { consignments: true } },
        },
        orderBy: { createdAt: 'desc' },
      });
      for (const r of pVehicles) pushMerged(r);
    } catch {}

    if (isSupabaseConfigured) {
      try {
        const { data: sbVehicles } = await supabase
          .from('vehicles')
          .select('*')
          .order('created_at', { ascending: false });
        if (Array.isArray(sbVehicles)) {
          for (const r of sbVehicles) pushMerged(r);
        }
      } catch (sbErr) {
        console.warn('Supabase vehicles query notice:', sbErr);
      }
    }

    for (const [k, m] of Object.entries(vehicleMetaMap)) {
      if (m && !m.isDeleted) {
        pushMerged({ id: k, ...m });
      }
    }

    let result = vehiclesList;
    if (status && status !== 'ALL') {
      result = result.filter((v) => String(v.status || '').toUpperCase() === status.toUpperCase());
    }
    if (search) {
      result = result.filter((v) =>
        [v.vehicleNumber, v.registrationNumber, v.vehicleType, v.make, v.model, v.currentLocation, v.currentRoute]
          .filter(Boolean)
          .some((f) => String(f).toLowerCase().includes(search))
      );
    }

    return NextResponse.json({ success: true, data: result });
  } catch (error: any) {
    console.error('Error fetching vehicles:', error);
    return NextResponse.json({ success: false, error: error.message || 'Failed to fetch vehicles', data: [] }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await validateAdminPermission(request, 'vehicles');
    if (auth.errorResponse) return auth.errorResponse;

    const body = await request.json();
    const {
      id: bodyId,
      vehicleNumber,
      registrationNumber,
      vehicleType,
      make,
      model,
      year,
      capacity,
      authorizedCapacity,
      loadedCapacity,
      fuelConsumptionKmPerLiter,
      engineOilSpec,
      gearOilSpec,
      diffOilSpec,
      tyreSize,
      dualTankLiters,
      documentPhotos = [],
      ownerName,
      currentLocation,
      route,
      insuranceExpiry,
      fitnessExpiry,
      driverId,
      status = 'AVAILABLE',
      notes,
    } = body;

    const plate = String(vehicleNumber || registrationNumber || '').trim().toUpperCase();
    if (!plate) {
      return NextResponse.json({ success: false, error: 'Vehicle number / plate is required' }, { status: 400 });
    }

    let vehicleId = bodyId && isValidUUID(bodyId) ? bodyId : generateUUID();

    try {
      const pVeh = await prisma.vehicle.create({
        data: {
          vehicleNumber: plate,
          registrationNumber: registrationNumber || plate,
          vehicleType: vehicleType || 'Heavy Truck',
          make: make || null,
          model: model || null,
          year: year ? parseInt(year) : null,
          capacity: capacity ? parseFloat(capacity) : null,
          ownerName: ownerName || 'SPD Logistics Fleet',
          currentLocation: currentLocation || 'Karachi Hub',
          route: route || '',
          insuranceExpiry: insuranceExpiry ? new Date(insuranceExpiry) : null,
          fitnessExpiry: fitnessExpiry ? new Date(fitnessExpiry) : null,
          driverId: driverId || null,
          status,
          notes: notes || null,
        },
      });
      vehicleId = pVeh.id;
    } catch {}

    if (isSupabaseConfigured) {
      try {
        const { data: sbRes } = await safeUpsertVehicle({
          id: vehicleId,
          vehicle_number: plate,
          registration_number: registrationNumber || plate,
          vehicle_type: vehicleType || 'Heavy Truck',
          capacity: capacity ? String(capacity) : null,
          status,
        });
        if (sbRes?.id) vehicleId = sbRes.id;
      } catch {}
    }

    const vehicleMetaMap = await readCloudSetting<Record<string, any>>(SETTING_KEYS.VEHICLE_META, {});
    const metaEntry = {
      id: vehicleId,
      vehicleNumber: plate,
      registrationNumber: registrationNumber || plate,
      vehicleType: vehicleType || 'Heavy Truck',
      make: make || '',
      model: model || '',
      year: year || '',
      capacity: capacity || '',
      authorizedCapacity: authorizedCapacity || capacity || '',
      loadedCapacity: loadedCapacity || '',
      fuelConsumptionKmPerLiter: fuelConsumptionKmPerLiter || '',
      engineOilSpec: engineOilSpec || '',
      gearOilSpec: gearOilSpec || '',
      diffOilSpec: diffOilSpec || '',
      tyreSize: tyreSize || '',
      dualTankLiters: dualTankLiters || '',
      documentPhotos: Array.isArray(documentPhotos) ? documentPhotos : [],
      ownerName: ownerName || 'SPD Logistics Fleet',
      currentLocation: currentLocation || 'Karachi Hub',
      currentRoute: route || '',
      insuranceExpiry: insuranceExpiry || '',
      fitnessExpiry: fitnessExpiry || '',
      driverId: driverId || null,
      status,
      notes: notes || '',
      createdAt: new Date().toISOString(),
    };
    vehicleMetaMap[vehicleId] = metaEntry;
    await writeCloudSetting(SETTING_KEYS.VEHICLE_META, vehicleMetaMap);

    return NextResponse.json({ success: true, data: metaEntry });
  } catch (error: any) {
    console.error('Error creating vehicle:', error);
    return NextResponse.json({ success: false, error: error.message || 'Internal server error' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const auth = await validateAdminPermission(request, 'vehicles');
    if (auth.errorResponse) return auth.errorResponse;

    const body = await request.json();
    const { id, ...updateData } = body;

    if (!id) {
      return NextResponse.json({ success: false, error: 'Vehicle ID is required' }, { status: 400 });
    }

    try {
      await prisma.vehicle.update({
        where: { id },
        data: {
          vehicleNumber: updateData.vehicleNumber,
          registrationNumber: updateData.registrationNumber,
          vehicleType: updateData.vehicleType,
          make: updateData.make,
          model: updateData.model,
          year: updateData.year ? parseInt(updateData.year) : undefined,
          capacity: updateData.capacity ? parseFloat(updateData.capacity) : undefined,
          ownerName: updateData.ownerName,
          currentLocation: updateData.currentLocation,
          route: updateData.route,
          insuranceExpiry: updateData.insuranceExpiry ? new Date(updateData.insuranceExpiry) : undefined,
          fitnessExpiry: updateData.fitnessExpiry ? new Date(updateData.fitnessExpiry) : undefined,
          driverId: updateData.driverId !== undefined ? updateData.driverId : undefined,
          status: updateData.status,
          notes: updateData.notes,
        },
      });
    } catch {}

    if (isSupabaseConfigured && isValidUUID(id)) {
      const sbPatch: any = {};
      if (updateData.vehicleNumber) sbPatch.registration_number = String(updateData.vehicleNumber).trim().toUpperCase();
      if (updateData.vehicleType) sbPatch.type = updateData.vehicleType;
      if (updateData.capacity !== undefined) sbPatch.capacity = updateData.capacity ? String(updateData.capacity) : null;
      if (updateData.status) sbPatch.status = updateData.status;
      if (Object.keys(sbPatch).length > 0) {
        await supabase.from('vehicles').update(sbPatch).eq('id', id);
      }
    }

    const vehicleMetaMap = await readCloudSetting<Record<string, any>>(SETTING_KEYS.VEHICLE_META, {});
    const merged = {
      ...(vehicleMetaMap[id] || {}),
      ...updateData,
      id,
      updatedAt: new Date().toISOString(),
    };
    vehicleMetaMap[id] = merged;
    await writeCloudSetting(SETTING_KEYS.VEHICLE_META, vehicleMetaMap);

    return NextResponse.json({ success: true, data: merged });
  } catch (error: any) {
    console.error('Error updating vehicle:', error);
    return NextResponse.json({ success: false, error: error.message || 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await validateAdminPermission(request, 'allow_delete');
    if (auth.errorResponse) return auth.errorResponse;

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    const force = searchParams.get('force') === '1';

    if (!id) {
      return NextResponse.json({ success: false, error: 'Vehicle ID is required' }, { status: 400 });
    }

    if (!force) {
      const [challanMetaMap, vehAccMap] = await Promise.all([
        readCloudSetting<Record<string, any>>(SETTING_KEYS.CHALLAN_META, {}),
        readCloudSetting<Record<string, any>>(SETTING_KEYS.VEHICLE_ACCOUNTING, {}),
      ]);
      const hasTrips = Object.values(challanMetaMap).some((c: any) => c && !c.isDeleted && c.vehicleId === id);
      const acc = vehAccMap[id];
      const hasAccounting = (Array.isArray(acc?.trips) && acc.trips.length > 0) || (Array.isArray(acc?.expenses) && acc.expenses.length > 0);
      if (hasTrips || hasAccounting) {
        return NextResponse.json(
          {
            success: false,
            error: 'Cannot delete vehicle with linked trip or maintenance accounting history. Use Settings Deletion Hub to archive.',
          },
          { status: 409 }
        );
      }
    }

    const vehicleMetaMap = await readCloudSetting<Record<string, any>>(SETTING_KEYS.VEHICLE_META, {});
    vehicleMetaMap[id] = { ...(vehicleMetaMap[id] || {}), id, isDeleted: true, status: 'DELETED', deletedAt: new Date().toISOString() };
    await writeCloudSetting(SETTING_KEYS.VEHICLE_META, vehicleMetaMap);

    try {
      await prisma.vehicle.update({ where: { id }, data: { status: 'DELETED' } });
    } catch {}

    if (isSupabaseConfigured && isValidUUID(id)) {
      await supabase.from('vehicles').update({ status: 'DELETED' }).eq('id', id);
    }

    return NextResponse.json({ success: true, message: 'Vehicle archived/deleted successfully.' });
  } catch (error: any) {
    console.error('Error deleting vehicle:', error);
    return NextResponse.json({ success: false, error: error.message || 'Internal server error' }, { status: 500 });
  }
}
