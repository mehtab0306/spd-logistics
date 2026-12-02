import { NextResponse } from 'next/server';
import { validateAdminPermission } from '@/lib/auth';
import { SETTING_KEYS, readCloudSetting, writeCloudSetting } from '@/lib/cloud-meta';

export const dynamic = 'force-dynamic';

function normalizePlateKey(plate: string): string {
  return String(plate || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export async function GET(request: Request) {
  try {
    const auth = await validateAdminPermission(request, 'market_vehicles');
    if (auth.errorResponse) return auth.errorResponse;

    const { searchParams } = new URL(request.url);
    const search = (searchParams.get('search') || '').trim().toLowerCase();

    const [mMap, challanMetaMap] = await Promise.all([
      readCloudSetting<Record<string, any>>(SETTING_KEYS.MARKET_VEHICLES, {}),
      readCloudSetting<Record<string, any>>(SETTING_KEYS.CHALLAN_META, {}),
    ]);

    const merged = new Map<string, any>();

    for (const [k, v] of Object.entries(mMap)) {
      if (v && !v.isDeleted) {
        const key = normalizePlateKey(v.vehicleNumber || k);
        merged.set(key, {
          ...v,
          id: key,
          trips: Array.isArray(v.trips) ? [...v.trips] : [],
        });
      }
    }

    // Backfill from existing CHALLAN_META where hiringMode === MARKET_BROKER or brokerName is set
    for (const c of Object.values(challanMetaMap)) {
      if (!c || c.isDeleted) continue;
      if (c.hiringMode !== 'MARKET_BROKER' && !c.brokerName) continue;
      const plate = String(c.truckNumber || '').trim().toUpperCase();
      const plateKey = normalizePlateKey(plate);
      if (!plateKey) continue;

      const existing = merged.get(plateKey) || {
        id: plateKey,
        vehicleNumber: plate,
        ownerName: c.truckOwnerName || c.driverName || '',
        ownerPhone: c.truckOwnerPhone || '',
        driverName: c.driverName || '',
        driverPhone: c.driverPhone || '',
        brokerId: c.brokerId || null,
        brokerName: c.brokerName || '',
        brokerPhone: c.brokerPhone || '',
        tripCount: 0,
        totalFreight: 0,
        totalAdvance: 0,
        lastChallanId: c.id,
        lastChallanNumber: c.challanNumber,
        lastRoute: `${c.origin} -> ${c.destination}`,
        lastDispatchDate: c.date || c.createdAt,
        trips: [],
      };

      const alreadyRecorded = existing.trips.some(
        (t: any) => t.challanId === c.id || t.challanNumber === c.challanNumber
      );
      if (!alreadyRecorded) {
        const freight = Number(c.brokerFreight || c.truckFreight || 0) || 0;
        const adv = Number(c.brokerAdvance || c.advancePaidToDriver || 0) || 0;
        existing.tripCount = (Number(existing.tripCount) || 0) + 1;
        existing.totalFreight = (Number(existing.totalFreight) || 0) + freight;
        existing.totalAdvance = (Number(existing.totalAdvance) || 0) + adv;
        existing.trips.push({
          challanId: c.id,
          challanNumber: c.challanNumber,
          route: `${c.origin} -> ${c.destination}`,
          dispatchDate: c.date || c.createdAt,
          driverName: c.driverName,
          brokerName: c.brokerName || null,
          freight,
          advance: adv,
          balance: Math.max(0, freight - adv),
          status: c.status || 'IN_TRANSIT',
        });
      }
      if (!existing.ownerPhone && c.truckOwnerPhone) existing.ownerPhone = c.truckOwnerPhone;
      if (!existing.brokerPhone && c.brokerPhone) existing.brokerPhone = c.brokerPhone;
      merged.set(plateKey, existing);
    }

    let list = Array.from(merged.values()).map((mv) => ({
      ...mv,
      balancePayable: Math.max(0, (Number(mv.totalFreight) || 0) - (Number(mv.totalAdvance) || 0)),
      trips: (mv.trips || []).sort(
        (a: any, b: any) => new Date(b.dispatchDate || 0).getTime() - new Date(a.dispatchDate || 0).getTime()
      ),
    }));

    list.sort((a, b) => new Date(b.lastDispatchDate || 0).getTime() - new Date(a.lastDispatchDate || 0).getTime());

    if (search) {
      list = list.filter((m) =>
        [m.vehicleNumber, m.ownerName, m.ownerPhone, m.driverName, m.driverPhone, m.brokerName, m.lastChallanNumber]
          .filter(Boolean)
          .some((f) => String(f).toLowerCase().includes(search))
      );
    }

    return NextResponse.json({ success: true, data: list });
  } catch (error: any) {
    console.error('Market vehicles GET error:', error);
    return NextResponse.json({ success: false, error: error.message || 'Failed to load market vehicles' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await validateAdminPermission(request, 'market_vehicles');
    if (auth.errorResponse) return auth.errorResponse;

    const body = await request.json();
    const plate = String(body.vehicleNumber || '').trim().toUpperCase();
    if (!plate) {
      return NextResponse.json({ success: false, error: 'Vehicle number is required' }, { status: 400 });
    }
    const key = normalizePlateKey(plate);
    const mMap = await readCloudSetting<Record<string, any>>(SETTING_KEYS.MARKET_VEHICLES, {});
    const existing = mMap[key] || { id: key, vehicleNumber: plate, tripCount: 0, totalFreight: 0, totalAdvance: 0, trips: [] };
    mMap[key] = {
      ...existing,
      vehicleNumber: plate,
      ownerName: body.ownerName ?? existing.ownerName ?? '',
      ownerPhone: body.ownerPhone ?? existing.ownerPhone ?? '',
      driverName: body.driverName ?? existing.driverName ?? '',
      driverPhone: body.driverPhone ?? existing.driverPhone ?? '',
      brokerName: body.brokerName ?? existing.brokerName ?? '',
      brokerPhone: body.brokerPhone ?? existing.brokerPhone ?? '',
      notes: body.notes ?? existing.notes ?? '',
      updatedAt: new Date().toISOString(),
    };
    await writeCloudSetting(SETTING_KEYS.MARKET_VEHICLES, mMap);
    return NextResponse.json({ success: true, data: mMap[key] });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message || 'Internal error' }, { status: 500 });
  }
}
