import { NextResponse } from 'next/server';
import { validateAdminPermission } from '@/lib/auth';
import { SETTING_KEYS, readCloudSetting, writeCloudSetting, checkAndMarkIdempotencyKey } from '@/lib/cloud-meta';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const auth = await validateAdminPermission(request, 'drivers');
    if (auth.errorResponse) return auth.errorResponse;

    const { searchParams } = new URL(request.url);
    const driverId = searchParams.get('driverId');
    const map = await readCloudSetting<Record<string, any[]>>(SETTING_KEYS.DRIVER_LEDGER, {});

    if (driverId) {
      const entries = (Array.isArray(map[driverId]) ? map[driverId] : []).sort(
        (a: any, b: any) => new Date(b.date || b.createdAt || 0).getTime() - new Date(a.date || a.createdAt || 0).getTime()
      );
      const totalCredit = entries.reduce((s, e) => s + (Number(e.credit) || 0), 0);
      const totalDebit = entries.reduce((s, e) => s + (Number(e.debit) || 0), 0);
      return NextResponse.json({
        success: true,
        data: entries,
        summary: { totalCredit, totalDebit, netBalance: totalCredit - totalDebit },
      });
    }

    return NextResponse.json({ success: true, data: map });
  } catch (error: any) {
    console.error('Driver ledger GET error:', error);
    return NextResponse.json({ success: false, error: error.message || 'Failed to load driver ledger' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await validateAdminPermission(request, 'drivers');
    if (auth.errorResponse) return auth.errorResponse;

    const body = await request.json();
    const {
      idempotencyKey,
      driverId,
      driverName,
      date,
      entryType = 'SALARY_CREDIT', // SALARY_CREDIT | TRIP_ALLOWANCE | ADVANCE_DEBIT | SALARY_PAID | DEDUCTION
      description,
      credit = 0,
      debit = 0,
      cashBookName,
      reference,
    } = body;

    if (!driverId || !description) {
      return NextResponse.json({ success: false, error: 'Driver ID and description are required' }, { status: 400 });
    }

    if (idempotencyKey) {
      const idem = await checkAndMarkIdempotencyKey(`driver-ledger:${idempotencyKey}`);
      if (idem.isDuplicate) {
        return NextResponse.json({ success: true, duplicate: true, message: 'Duplicate entry skipped' });
      }
    }

    const map = await readCloudSetting<Record<string, any[]>>(SETTING_KEYS.DRIVER_LEDGER, {});
    const list = Array.isArray(map[driverId]) ? [...map[driverId]] : [];
    const entry = {
      id: `dl-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      driverId,
      driverName: driverName || '',
      date: date || new Date().toISOString().slice(0, 10),
      entryType,
      description: String(description).trim(),
      credit: Number(credit) || 0,
      debit: Number(debit) || 0,
      cashBookName: cashBookName || null,
      reference: reference || '',
      createdBy: auth.session.email || 'Admin',
      createdAt: new Date().toISOString(),
    };
    list.unshift(entry);
    map[driverId] = list;
    await writeCloudSetting(SETTING_KEYS.DRIVER_LEDGER, map);

    return NextResponse.json({ success: true, data: entry });
  } catch (error: any) {
    console.error('Driver ledger POST error:', error);
    return NextResponse.json({ success: false, error: error.message || 'Failed to save entry' }, { status: 500 });
  }
}
