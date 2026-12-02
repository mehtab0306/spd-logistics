import { NextResponse } from 'next/server';
import { validateAdminPermission } from '@/lib/auth';
import { SETTING_KEYS, readCloudSetting, writeCloudSetting } from '@/lib/cloud-meta';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const auth = await validateAdminPermission(request, 'cash_books');
    if (auth.errorResponse) return auth.errorResponse;

    const [staff, suppliers] = await Promise.all([
      readCloudSetting<any[]>(SETTING_KEYS.STAFF_EMPLOYEES, []),
      readCloudSetting<any[]>(SETTING_KEYS.SUPPLIERS, []),
    ]);

    return NextResponse.json({
      success: true,
      staff: Array.isArray(staff) ? staff : [],
      suppliers: Array.isArray(suppliers) ? suppliers : [],
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || 'Failed to load staff & suppliers' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await validateAdminPermission(request, 'cash_books');
    if (auth.errorResponse) return auth.errorResponse;

    const body = await request.json();
    const { kind, action = 'create', id, name, phone, roleOrCategory, city, openingBalance = 0, salaryMonthly = 0, notes } = body;

    if (!kind || !['STAFF', 'SUPPLIER'].includes(kind)) {
      return NextResponse.json({ success: false, error: 'Invalid kind (STAFF or SUPPLIER required)' }, { status: 400 });
    }

    const settingKey = kind === 'STAFF' ? SETTING_KEYS.STAFF_EMPLOYEES : SETTING_KEYS.SUPPLIERS;
    const list = await readCloudSetting<any[]>(settingKey, []);

    if (action === 'add_bill' && id) {
      const idx = list.findIndex((item: any) => String(item.id) === String(id));
      if (idx < 0) {
        return NextResponse.json({ success: false, error: 'Record not found' }, { status: 404 });
      }
      const amt = Number(body.amount) || 0;
      if (amt <= 0) {
        return NextResponse.json({ success: false, error: 'Valid amount > 0 required' }, { status: 400 });
      }
      const entry = {
        id: `ent-${Date.now()}`,
        date: body.date || new Date().toISOString().slice(0, 10),
        type: body.entryType || 'CREDIT_BILL',
        description: body.description || (kind === 'STAFF' ? 'Salary / Payable Accrued' : 'Purchase Bill / Service Credit'),
        credit: amt, // Payable owed by company increases
        debit: 0,
        reference: body.reference || '',
        createdAt: new Date().toISOString(),
        createdBy: auth.user.email,
      };
      list[idx].ledger = Array.isArray(list[idx].ledger) ? [...list[idx].ledger, entry] : [entry];
      list[idx].currentBalance = (Number(list[idx].currentBalance) || 0) + amt;
      list[idx].updatedAt = new Date().toISOString();
      await writeCloudSetting(settingKey, list);
      return NextResponse.json({ success: true, data: list[idx] });
    }

    if (!name || !String(name).trim()) {
      return NextResponse.json({ success: false, error: 'Name is required' }, { status: 400 });
    }

    const cleanName = String(name).trim();
    const newItem = {
      id: `${kind.toLowerCase()}-${Date.now()}`,
      kind,
      name: cleanName,
      phone: phone ? String(phone).trim() : '',
      roleOrCategory: roleOrCategory ? String(roleOrCategory).trim() : kind === 'STAFF' ? 'Office Staff' : 'Parts / Fuel Supplier',
      city: city ? String(city).trim() : 'Lahore',
      openingBalance: Number(openingBalance) || 0,
      currentBalance: Number(openingBalance) || 0,
      salaryMonthly: kind === 'STAFF' ? Number(salaryMonthly) || 0 : 0,
      notes: notes ? String(notes).trim() : '',
      ledger: [],
      createdAt: new Date().toISOString(),
      createdBy: auth.user.email,
    };

    const next = [...list, newItem];
    await writeCloudSetting(settingKey, next);

    return NextResponse.json({ success: true, data: newItem });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || 'Failed to save record' }, { status: 500 });
  }
}
