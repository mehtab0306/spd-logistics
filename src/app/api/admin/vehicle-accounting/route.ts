import { NextResponse } from 'next/server';
import { validateAdminPermission } from '@/lib/auth';
import { SETTING_KEYS, readCloudSetting, writeCloudSetting, checkAndMarkIdempotencyKey } from '@/lib/cloud-meta';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const auth = await validateAdminPermission(request, 'vehicles');
    if (auth.errorResponse) return auth.errorResponse;

    const { searchParams } = new URL(request.url);
    const vehicleId = searchParams.get('vehicleId');
    const map = await readCloudSetting<Record<string, any>>(SETTING_KEYS.VEHICLE_ACCOUNTING, {});

    if (vehicleId) {
      const record = map[vehicleId] || { trips: [], expenses: [] };
      const trips = Array.isArray(record.trips) ? record.trips : [];
      const expenses = Array.isArray(record.expenses) ? record.expenses : [];
      const totalTripEarnings = trips.reduce((s: number, t: any) => s + (Number(t.grossEarnings) || 0), 0);
      const totalTripCosts = trips.reduce(
        (s: number, t: any) =>
          s + (Number(t.dieselCost) || 0) + (Number(t.tollCost) || 0) + (Number(t.bhattaCost) || 0) + (Number(t.otherCost) || 0),
        0
      );
      const totalMaintenance = expenses.reduce((s: number, e: any) => s + (Number(e.amount) || 0), 0);
      const totalMaintenanceCreditPending = expenses.reduce(
        (s: number, e: any) => s + Math.max(0, (Number(e.amount) || 0) - (Number(e.paidAmount) || 0)),
        0
      );
      return NextResponse.json({
        success: true,
        data: {
          trips,
          expenses,
          summary: {
            totalTripEarnings,
            totalTripCosts,
            netTripResult: totalTripEarnings - totalTripCosts,
            totalMaintenance,
            totalMaintenanceCreditPending,
          },
        },
      });
    }

    return NextResponse.json({ success: true, data: map });
  } catch (error: any) {
    console.error('Vehicle accounting GET error:', error);
    return NextResponse.json({ success: false, error: error.message || 'Failed to load vehicle accounting' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await validateAdminPermission(request, 'vehicles');
    if (auth.errorResponse) return auth.errorResponse;

    const body = await request.json();
    const { idempotencyKey, vehicleId, recordType } = body; // recordType: 'TRIP' | 'EXPENSE'

    if (!vehicleId || !recordType) {
      return NextResponse.json({ success: false, error: 'Vehicle ID and recordType are required' }, { status: 400 });
    }

    if (idempotencyKey) {
      const idem = await checkAndMarkIdempotencyKey(`veh-acc:${idempotencyKey}`);
      if (idem.isDuplicate) {
        return NextResponse.json({ success: true, duplicate: true });
      }
    }

    const map = await readCloudSetting<Record<string, any>>(SETTING_KEYS.VEHICLE_ACCOUNTING, {});
    const cur = map[vehicleId] || { trips: [], expenses: [] };

    if (recordType === 'TRIP') {
      const grossEarnings = Number(body.grossEarnings) || 0;
      const dieselLiters = Number(body.dieselLiters) || 0;
      const dieselCost = Number(body.dieselCost) || 0;
      const tollCost = Number(body.tollCost) || 0;
      const bhattaCost = Number(body.bhattaCost) || 0;
      const otherCost = Number(body.otherCost) || 0;
      const netBalance = grossEarnings - dieselCost - tollCost - bhattaCost - otherCost;

      const tripEntry = {
        id: `vtrip-${Date.now()}`,
        date: body.date || new Date().toISOString().slice(0, 10),
        challanNumber: body.challanNumber || '',
        route: body.route || '',
        driverName: body.driverName || '',
        grossEarnings,
        dieselLiters,
        dieselCost,
        tollCost,
        bhattaCost,
        otherCost,
        netBalance,
        notes: body.notes || '',
        createdAt: new Date().toISOString(),
      };
      cur.trips = [tripEntry, ...(Array.isArray(cur.trips) ? cur.trips : [])];
    } else {
      const amount = Number(body.amount) || 0;
      const paidAmount = Number(body.paidAmount) || 0;
      const expEntry = {
        id: `vexp-${Date.now()}`,
        date: body.date || new Date().toISOString().slice(0, 10),
        category: body.category || 'SPARE_PARTS', // TYRES | SPARE_PARTS | OIL_SERVICE | CREDIT_PURCHASE | OTHER
        itemName: body.itemName || '',
        supplierName: body.supplierName || '',
        paymentMode: paidAmount >= amount ? 'CASH' : 'CREDIT',
        amount,
        paidAmount,
        creditDue: Math.max(0, amount - paidAmount),
        voucherPhoto: body.voucherPhoto || '',
        notes: body.notes || '',
        createdAt: new Date().toISOString(),
      };
      cur.expenses = [expEntry, ...(Array.isArray(cur.expenses) ? cur.expenses : [])];
    }

    map[vehicleId] = cur;
    await writeCloudSetting(SETTING_KEYS.VEHICLE_ACCOUNTING, map);

    return NextResponse.json({ success: true, data: cur });
  } catch (error: any) {
    console.error('Vehicle accounting POST error:', error);
    return NextResponse.json({ success: false, error: error.message || 'Failed to save entry' }, { status: 500 });
  }
}
