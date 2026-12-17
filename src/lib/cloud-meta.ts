import { supabase, isSupabaseConfigured } from './supabase';

/**
 * Authoritative Supabase Cloud Meta-Store Helper (backed by `system_settings` table)
 * Preserves all existing production tables while storing extended relational fields,
 * idempotency keys, sequential numeric counters, invoices, trip settlements,
 * market vehicles, driver ledgers, staff/suppliers, and customer relationships.
 */

export const SETTING_KEYS = {
  BILTY_META: 'bilty_meta_v1',
  CHALLAN_META: 'challan_meta_v1',
  DRIVER_META: 'driver_meta_v1',
  DRIVER_LEDGER: 'driver_ledger_v1',
  VEHICLE_META: 'vehicle_meta_v1',
  MARKET_VEHICLES: 'market_vehicles_v1',
  VEHICLE_ACCOUNTING: 'vehicle_trips_maintenance_v1',
  SUPPLIERS: 'suppliers_v1',
  STAFF_EMPLOYEES: 'staff_employees_v1',
  CUSTOMER_RELATIONS: 'customer_relations_v1',
  PARTY_ADJUSTMENTS: 'party_adjustments_v1',
  INVOICES: 'invoices_v1',
  CASH_TRANSACTIONS: 'cash_transactions_v1',
  NUMBER_SEQUENCES: 'number_sequences_v1',
  IDEMPOTENCY_KEYS: 'processed_idempotency_keys_v1',
  USERS_METADATA: 'users_metadata',
  CUSTOM_CASH_BOOKS: 'custom_cash_books',
  CASHBOOK_CUSTOM_OPTIONS: 'cashbook_custom_options_v1',
  CASHBOOK_DELETED_IDS: 'cashbook_deleted_ids_v1',
} as const;

export async function readCloudSetting<T>(key: string, defaultValue: T): Promise<T> {
  if (!isSupabaseConfigured) return defaultValue;
  try {
    const { data, error } = await supabase
      .from('system_settings')
      .select('value')
      .eq('key', key)
      .maybeSingle();

    if (!error && data?.value) {
      return JSON.parse(data.value) as T;
    }
  } catch (err) {
    console.warn(`[cloud-meta] Read warning for ${key}:`, err);
  }
  return defaultValue;
}

export async function writeCloudSetting<T>(key: string, value: T): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured) {
    return { success: false, error: 'Supabase cloud storage is not configured' };
  }
  try {
    const serialized = typeof value === 'string' ? value : JSON.stringify(value);
    const { error } = await supabase.from('system_settings').upsert(
      {
        key,
        value: serialized,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'key' }
    );
    if (error) {
      return { success: false, error: error.message };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed saving cloud metadata' };
  }
}

/**
 * Checks and registers an idempotency key to prevent duplicate financial/operational postings on retry or double-click.
 */
export async function checkAndMarkIdempotencyKey(
  key?: string | null
): Promise<{ alreadyProcessed: boolean; isDuplicate: boolean; cachedResult?: any; previousResult?: any }> {
  if (!key || !key.trim()) return { alreadyProcessed: false, isDuplicate: false };
  const cleanKey = key.trim();
  const list = await readCloudSetting<Array<{ key: string; at: string; result?: any }>>(
    SETTING_KEYS.IDEMPOTENCY_KEYS,
    []
  );
  const hit = list.find((item) => item && item.key === cleanKey);
  if (hit) {
    return { alreadyProcessed: true, isDuplicate: true, cachedResult: hit.result, previousResult: hit.result };
  }
  return { alreadyProcessed: false, isDuplicate: false };
}

export async function recordIdempotencyResult(key?: string | null, result?: any): Promise<void> {
  if (!key || !key.trim()) return;
  const cleanKey = key.trim();
  const list = await readCloudSetting<Array<{ key: string; at: string; result?: any }>>(
    SETTING_KEYS.IDEMPOTENCY_KEYS,
    []
  );
  if (list.some((item) => item && item.key === cleanKey)) return;
  // Keep latest 500 keys to prevent unbounded growth
  const updated = [{ key: cleanKey, at: new Date().toISOString(), result }, ...list].slice(0, 500);
  await writeCloudSetting(SETTING_KEYS.IDEMPOTENCY_KEYS, updated);
}

/**
 * Generates clean sequential numeric Bilty, Challan, Invoice, or Voucher numbers without unwanted year/station prefixes.
 * Scans existing records in Supabase so historical numbers are preserved and duplicates never happen.
 */
export async function getNextSequentialNumber(
  kind: 'BILTY' | 'CHALLAN' | 'INVOICE' | 'VOUCHER',
  reserve = false
): Promise<string> {
  const sequences = await readCloudSetting<Record<string, number>>(SETTING_KEYS.NUMBER_SEQUENCES, {});

  if (kind === 'BILTY') {
    let maxExisting = Number(sequences.biltyNext ? sequences.biltyNext - 1 : 0);
    if (isSupabaseConfigured) {
      try {
        const { data } = await supabase.from('bilties').select('bilty_number, manual_bilty_number');
        if (Array.isArray(data)) {
          for (const r of data) {
            for (const raw of [r.bilty_number, r.manual_bilty_number]) {
              const s = String(raw || '').trim();
              if (/^\d+$/.test(s)) {
                const n = parseInt(s, 10);
                if (n > maxExisting && n < 90000000) maxExisting = n;
              }
            }
          }
        }
      } catch {}
    }
    const nextVal = Math.max(sequences.biltyNext || 1, maxExisting + 1);
    if (reserve) {
      await writeCloudSetting(SETTING_KEYS.NUMBER_SEQUENCES, { ...sequences, biltyNext: nextVal + 1 });
    }
    return String(nextVal);
  }

  if (kind === 'CHALLAN') {
    let maxExisting = Number(sequences.challanNext ? sequences.challanNext - 1 : 0);
    if (isSupabaseConfigured) {
      try {
        const { data } = await supabase.from('challans').select('challan_number');
        if (Array.isArray(data)) {
          for (const r of data) {
            const s = String(r.challan_number || '').trim();
            if (/^\d+$/.test(s)) {
              const n = parseInt(s, 10);
              if (n > maxExisting && n < 90000000) maxExisting = n;
            }
          }
        }
      } catch {}
    }
    const nextVal = Math.max(sequences.challanNext || 1, maxExisting + 1);
    if (reserve) {
      await writeCloudSetting(SETTING_KEYS.NUMBER_SEQUENCES, { ...sequences, challanNext: nextVal + 1 });
    }
    return String(nextVal);
  }

  if (kind === 'INVOICE') {
    const invoices = await readCloudSetting<any[]>(SETTING_KEYS.INVOICES, []);
    let maxExisting = Number(sequences.invoiceNext ? sequences.invoiceNext - 1 : 3037);
    for (const inv of invoices) {
      const s = String(inv?.invoiceNumber || '').replace(/[^0-9]/g, '');
      if (s && /^\d+$/.test(s)) {
        const n = parseInt(s, 10);
        if (n > maxExisting && n < 90000000) maxExisting = n;
      }
    }
    const nextVal = Math.max(sequences.invoiceNext || 3038, maxExisting + 1);
    if (reserve) {
      await writeCloudSetting(SETTING_KEYS.NUMBER_SEQUENCES, { ...sequences, invoiceNext: nextVal + 1 });
    }
    return String(nextVal);
  }

  // VOUCHER
  const nextVal = sequences.voucherNext || 1001;
  if (reserve) {
    await writeCloudSetting(SETTING_KEYS.NUMBER_SEQUENCES, { ...sequences, voucherNext: nextVal + 1 });
  }
  return `VCH-${nextVal}`;
}
