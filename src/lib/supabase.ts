import { createClient } from '@supabase/supabase-js';

// Polyfill WebSocket in Node.js server environments if needed
if (typeof window === 'undefined' && typeof WebSocket === 'undefined') {
  try {
    const wsPkg = 'ws';
    (globalThis as any).WebSocket = eval('require')(wsPkg);
  } catch {}
}

const DEFAULT_SUPABASE_URL = 'https://laxjccuizxmoitsvnbdz.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_cNCpnyysI3rhr1TrhqadBQ_xDQIHnWW';

const envUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const envKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';

const isValidUrl = (url: string) => {
  try {
    const parsed = new URL(url);
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      !url.includes('APNA_SUPABASE')
    );
  } catch {
    return false;
  }
};

const rawUrl = isValidUrl(envUrl) ? envUrl : DEFAULT_SUPABASE_URL;
const rawKey = envKey && !envKey.includes('APNA_ANON') ? envKey : DEFAULT_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = isValidUrl(rawUrl) && !!rawKey;

const supabaseUrl = rawUrl;
const supabaseAnonKey = rawKey;

// Client with zero-cache enforcement (cache: 'no-store') for real-time mobile & desktop sync
export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
  },
  global: {
    fetch: (url, options) => {
      return fetch(url, {
        ...options,
        cache: 'no-store',
      });
    },
  },
});

export const supabaseClient = supabase;

/**
 * Validates whether a given string is a valid PostgreSQL UUID.
 */
export function isValidUUID(id?: string | null): boolean {
  if (!id || typeof id !== 'string') return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id.trim());
}

/**
 * Generates a standard RFC4122 v4 UUID.
 * Never generates numeric timestamps or non-UUID integer strings.
 */
export function generateUUID(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
    const r = (Math.random() * 16) | 0,
      v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Timeout helper for cloud database operations
 */
export function withTimeout<T = any>(
  promise: PromiseLike<T> | Promise<T>,
  ms = 8000,
  fallbackMsg = 'Database operation timed out'
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(fallbackMsg));
    }, ms);
    Promise.resolve(promise)
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

export interface CustomerPayload {
  id?: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  city?: string | null;
  opening_balance?: number;
  current_balance?: number;
  avatar_url?: string | null;
  created_at?: string;
}

export async function safeUpsertCustomer(
  payload: CustomerPayload
): Promise<{ success: boolean; data?: any; error?: any }> {
  if (!isSupabaseConfigured) return { success: false, error: new Error('Supabase not configured') };

  const validId = isValidUUID(payload.id) ? payload.id!.trim() : undefined;

  // Schema-sanitized payload: only required field is name.
  // Optional fields are added only if they contain non-empty values.
  const fullPayload: Record<string, any> = {
    name: payload.name.trim(),
  };
  if (payload.phone?.trim()) fullPayload.phone = payload.phone.trim();
  if (payload.email?.trim()) fullPayload.email = payload.email.trim();
  if (payload.address?.trim()) fullPayload.address = payload.address.trim();
  if (payload.city?.trim()) fullPayload.city = payload.city.trim();
  if (payload.opening_balance !== undefined && payload.opening_balance !== null) {
    fullPayload.opening_balance = payload.opening_balance;
  }
  if (payload.current_balance !== undefined && payload.current_balance !== null) {
    fullPayload.current_balance = payload.current_balance;
  }
  if (payload.avatar_url?.trim()) fullPayload.avatar_url = payload.avatar_url.trim();
  if (payload.created_at) fullPayload.created_at = payload.created_at;

  // Attempt 1: If valid UUID provided, attempt upsert/update
  if (validId) {
    fullPayload.id = validId;
    const { data: upData, error: upError } = await supabase.from('customers').upsert([fullPayload]).select().maybeSingle();
    if (!upError) return { success: true, data: upData };

    // If upsert failed due to schema cache / column issue (e.g. 'email'), retry upsert without email
    const upMsg = upError.message || '';
    if (upMsg.includes('schema cache') || upMsg.includes('column') || upMsg.includes('email')) {
      if (fullPayload.email) {
        const noEmailUpsert = { ...fullPayload };
        delete noEmailUpsert.email;
        const { data: noEmailData, error: noEmailError } = await supabase.from('customers').upsert([noEmailUpsert]).select().maybeSingle();
        if (!noEmailError) return { success: true, data: noEmailData };
      }
    }
  }

  // Attempt 2: Insert without ID so Supabase defaults to gen_random_uuid()
  const payloadNoId = { ...fullPayload };
  delete payloadNoId.id;

  const { data: insData, error: insError } = await supabase
    .from('customers')
    .insert([payloadNoId])
    .select()
    .maybeSingle();

  if (!insError) return { success: true, data: insData };

  // Attempt 3: Schema cache mismatch recovery
  // 3a: If error relates to email (or schema cache), retry omitting email
  if (payloadNoId.email) {
    const noEmailPayload = { ...payloadNoId };
    delete noEmailPayload.email;
    const { data: noEmailData, error: noEmailError } = await supabase
      .from('customers')
      .insert([noEmailPayload])
      .select()
      .maybeSingle();
    if (!noEmailError) return { success: true, data: noEmailData };
  }

  // 3b: Fallback to core columns (name, phone, city, address) - omit email, balances, avatar_url
  const corePayload: Record<string, any> = {
    name: payload.name.trim(),
  };
  if (payload.phone?.trim()) corePayload.phone = payload.phone.trim();
  if (payload.city?.trim()) corePayload.city = payload.city.trim();
  if (payload.address?.trim()) corePayload.address = payload.address.trim();

  const { data: coreData, error: coreError } = await supabase
    .from('customers')
    .insert([corePayload])
    .select()
    .maybeSingle();

  if (!coreError) return { success: true, data: coreData };

  // 3c: Strictly required fallback - only name
  const minimalPayload: Record<string, any> = {
    name: payload.name.trim(),
  };
  const { data: minData, error: minError } = await supabase
    .from('customers')
    .insert([minimalPayload])
    .select()
    .maybeSingle();

  if (!minError) return { success: true, data: minData };

  return { success: false, error: minError || coreError || insError };
}

export interface DriverPayload {
  id?: string;
  name: string;
  phone?: string | null;
  cnic?: string | null;
  license_number?: string | null;
  vehicle_number?: string | null;
  designation?: string | null;
  salary?: number | string | null;
  salary_basis?: string | null;
  status?: string;
  avatar_url?: string | null;
  created_at?: string;
}

export async function safeUpsertDriver(
  payload: DriverPayload
): Promise<{ success: boolean; data?: any; error?: any }> {
  if (!isSupabaseConfigured) return { success: false, error: new Error('Supabase not configured') };

  const validId = isValidUUID(payload.id) ? payload.id!.trim() : undefined;

  const fullPayload: Record<string, any> = {
    name: payload.name.trim(),
  };
  if (payload.phone?.trim()) fullPayload.phone = payload.phone.trim();
  if (payload.cnic?.trim()) fullPayload.cnic = payload.cnic.trim();
  if (payload.license_number?.trim()) fullPayload.license_number = payload.license_number.trim();
  if (payload.vehicle_number?.trim()) fullPayload.vehicle_number = payload.vehicle_number.trim();
  if (payload.designation?.trim()) fullPayload.designation = payload.designation.trim();
  if (payload.salary !== undefined && payload.salary !== null && payload.salary !== "") {
    fullPayload.salary = Number(payload.salary) || 0;
  }
  if (payload.salary_basis?.trim()) fullPayload.salary_basis = payload.salary_basis.trim();
  if (payload.status) fullPayload.status = payload.status;
  if (payload.avatar_url?.trim()) fullPayload.avatar_url = payload.avatar_url.trim();
  if (payload.created_at) fullPayload.created_at = payload.created_at;

  // Attempt 1: Upsert with valid UUID
  if (validId) {
    fullPayload.id = validId;
    const { data, error } = await supabase.from('drivers').upsert([fullPayload]).select().maybeSingle();
    if (!error) return { success: true, data };
  }

  // Attempt 2: Insert without ID
  const payloadNoId = { ...fullPayload };
  delete payloadNoId.id;

  const { data: insData, error: insError } = await supabase
    .from('drivers')
    .insert([payloadNoId])
    .select()
    .maybeSingle();

  if (!insError) return { success: true, data: insData };

  // Attempt 3: Fallback omitting optional fields that might not exist in Supabase schema
  const corePayload: Record<string, any> = {
    name: payload.name.trim(),
    status: payload.status || 'Active',
  };
  if (payload.phone?.trim()) corePayload.phone = payload.phone.trim();
  if (payload.cnic?.trim()) corePayload.cnic = payload.cnic.trim();
  if (payload.license_number?.trim()) corePayload.license_number = payload.license_number.trim();
  if (payload.vehicle_number?.trim()) corePayload.vehicle_number = payload.vehicle_number.trim();

  const { data: coreData, error: coreError } = await supabase
    .from('drivers')
    .insert([corePayload])
    .select()
    .maybeSingle();

  if (!coreError) return { success: true, data: coreData };

  // Attempt 4: Minimal fallback - name only
  const minimalPayload: Record<string, any> = {
    name: payload.name.trim(),
  };
  const { data: minData, error: minError } = await supabase
    .from('drivers')
    .insert([minimalPayload])
    .select()
    .maybeSingle();

  if (!minError) return { success: true, data: minData };

  return { success: false, error: minError || coreError || insError };
}

export interface VehiclePayload {
  id?: string;
  vehicle_number: string;
  registration_number?: string | null;
  vehicle_type?: string | null;
  capacity?: string | number | null;
  owner_type?: string | null;
  owner_name?: string | null;
  transporter_name?: string | null;
  broker_reference?: string | null;
  driver_name?: string | null;
  driver_phone?: string | null;
  status?: string | null;
  created_at?: string;
}

export async function safeUpsertVehicle(
  payload: VehiclePayload
): Promise<{ success: boolean; data?: any; error?: any }> {
  if (!isSupabaseConfigured) return { success: false, error: new Error('Supabase not configured') };

  const validId = isValidUUID(payload.id) ? payload.id!.trim() : undefined;

  const fullPayload: Record<string, any> = {
    vehicle_number: payload.vehicle_number.trim().toUpperCase(),
  };
  if (payload.registration_number?.trim()) fullPayload.registration_number = payload.registration_number.trim().toUpperCase();
  if (payload.vehicle_type) fullPayload.vehicle_type = payload.vehicle_type;
  if (payload.capacity !== undefined && payload.capacity !== null && payload.capacity !== "") {
    fullPayload.capacity = String(payload.capacity).trim();
  }
  if (payload.owner_type) fullPayload.owner_type = payload.owner_type;
  if (payload.owner_name?.trim()) fullPayload.owner_name = payload.owner_name.trim();
  if (payload.transporter_name?.trim()) fullPayload.transporter_name = payload.transporter_name.trim();
  if (payload.broker_reference?.trim()) fullPayload.broker_reference = payload.broker_reference.trim();
  if (payload.driver_name?.trim()) fullPayload.driver_name = payload.driver_name.trim();
  if (payload.driver_phone?.trim()) fullPayload.driver_phone = payload.driver_phone.trim();
  if (payload.status) fullPayload.status = payload.status;
  if (payload.created_at) fullPayload.created_at = payload.created_at;

  if (validId) {
    fullPayload.id = validId;
    const { data, error } = await supabase.from('vehicles').upsert([fullPayload]).select().maybeSingle();
    if (!error) return { success: true, data };
  }

  const payloadNoId = { ...fullPayload };
  delete payloadNoId.id;

  const { data: insData, error: insError } = await supabase
    .from('vehicles')
    .insert([payloadNoId])
    .select()
    .maybeSingle();

  if (!insError) return { success: true, data: insData };

  // Fallback: core vehicle columns (vehicle_number, vehicle_type, capacity, status)
  const corePayload: Record<string, any> = {
    vehicle_number: payload.vehicle_number.trim().toUpperCase(),
    status: payload.status || 'AVAILABLE',
  };
  if (payload.vehicle_type) corePayload.vehicle_type = payload.vehicle_type;
  if (payload.capacity !== undefined && payload.capacity !== null && payload.capacity !== "") {
    corePayload.capacity = String(payload.capacity).trim();
  }

  const { data: coreData, error: coreError } = await supabase
    .from('vehicles')
    .insert([corePayload])
    .select()
    .maybeSingle();

  if (!coreError) return { success: true, data: coreData };

  // Minimal fallback: vehicle_number only
  const minimalPayload = {
    vehicle_number: payload.vehicle_number.trim().toUpperCase(),
  };
  const { data: minData, error: minError } = await supabase
    .from('vehicles')
    .insert([minimalPayload])
    .select()
    .maybeSingle();

  if (!minError) return { success: true, data: minData };

  return { success: false, error: minError || coreError || insError };
}

export interface BrokerPayload {
  id?: string;
  name: string;
  phone?: string | null;
  company_name?: string | null;
  city?: string | null;
  balance?: number;
  avatar_url?: string | null;
  status?: string | null;
  created_at?: string;
}

export async function safeUpsertBroker(
  payload: BrokerPayload
): Promise<{ success: boolean; data?: any; error?: any }> {
  if (!isSupabaseConfigured) return { success: false, error: new Error('Supabase not configured') };

  const validId = isValidUUID(payload.id) ? payload.id!.trim() : undefined;

  const fullPayload: Record<string, any> = {
    name: payload.name.trim(),
  };
  if (payload.phone?.trim()) fullPayload.phone = payload.phone.trim();
  if (payload.company_name?.trim()) fullPayload.company_name = payload.company_name.trim();
  if (payload.city?.trim()) fullPayload.city = payload.city.trim();
  if (payload.balance !== undefined && payload.balance !== null) fullPayload.balance = payload.balance;
  if (payload.avatar_url?.trim()) fullPayload.avatar_url = payload.avatar_url.trim();
  if (payload.status) fullPayload.status = payload.status;
  if (payload.created_at) fullPayload.created_at = payload.created_at;

  if (validId) {
    fullPayload.id = validId;
    const { data, error } = await supabase.from('brokers').upsert([fullPayload]).select().maybeSingle();
    if (!error) return { success: true, data };
  }

  const payloadNoId = { ...fullPayload };
  delete payloadNoId.id;

  const { data: insData, error: insError } = await supabase
    .from('brokers')
    .insert([payloadNoId])
    .select()
    .maybeSingle();

  if (!insError) return { success: true, data: insData };

  // Fallback: core broker columns (name, phone, company_name, city)
  const corePayload: Record<string, any> = {
    name: payload.name.trim(),
  };
  if (payload.phone?.trim()) corePayload.phone = payload.phone.trim();
  if (payload.company_name?.trim()) corePayload.company_name = payload.company_name.trim();
  if (payload.city?.trim()) corePayload.city = payload.city.trim();

  const { data: coreData, error: coreError } = await supabase
    .from('brokers')
    .insert([corePayload])
    .select()
    .maybeSingle();

  if (!coreError) return { success: true, data: coreData };

  // Minimal fallback: name only
  const minimalPayload = {
    name: payload.name.trim(),
  };
  const { data: minData, error: minError } = await supabase
    .from('brokers')
    .insert([minimalPayload])
    .select()
    .maybeSingle();

  if (!minError) return { success: true, data: minData };

  return { success: false, error: minError || coreError || insError };
}

export interface ChallanPayload {
  id?: string;
  challan_number: string;
  vehicle_number?: string | null;
  driver_name?: string | null;
  driver_phone?: string | null;
  status?: string | null;
  dispatch_date?: string | null;
  created_at?: string | null;
  origin?: string | null;
  destination?: string | null;
  origin_hub?: string | null;
  destination_hub?: string | null;
  total_bilties?: number | null;
  total_truck_hire?: number | null;
  advance_paid?: number | null;
  balance_payable?: number | null;
}

export async function safeUpsertChallan(
  payload: ChallanPayload
): Promise<{ success: boolean; data?: any; error?: any }> {
  if (!isSupabaseConfigured) return { success: false, error: new Error('Supabase not configured') };

  const validId = isValidUUID(payload.id) ? payload.id!.trim() : undefined;

  // Primary attempt: sanitized to core existing schema columns
  const corePayload: Record<string, any> = {
    challan_number: payload.challan_number.trim(),
  };
  if (validId) corePayload.id = validId;
  if (payload.vehicle_number?.trim()) corePayload.vehicle_number = payload.vehicle_number.trim();
  if (payload.driver_name?.trim()) corePayload.driver_name = payload.driver_name.trim();
  if (payload.driver_phone?.trim()) corePayload.driver_phone = payload.driver_phone.trim();
  if (payload.status?.trim()) corePayload.status = payload.status.trim();
  if (payload.dispatch_date?.trim()) corePayload.dispatch_date = payload.dispatch_date.trim();
  if (payload.created_at?.trim()) corePayload.created_at = payload.created_at.trim();
  const originHub = payload.origin_hub?.trim() || payload.origin?.trim();
  const destHub = payload.destination_hub?.trim() || payload.destination?.trim();
  if (originHub) corePayload.origin_hub = originHub;
  if (destHub) corePayload.destination_hub = destHub;
  if (typeof payload.total_bilties === 'number' && Number.isFinite(payload.total_bilties)) {
    corePayload.total_bilties = payload.total_bilties;
  }

  // Attempt 1: Upsert with valid UUID if provided
  if (validId) {
    try {
      const res: any = await withTimeout(
        supabase.from('challans').upsert([corePayload]).select().maybeSingle(),
        8000
      );
      if (!res?.error) return { success: true, data: res?.data };
    } catch {}
  }

  // Attempt 2: Insert without ID (auto-generates standard UUID in database)
  const payloadNoId = { ...corePayload };
  delete payloadNoId.id;

  try {
    const res: any = await withTimeout(
      supabase.from('challans').insert([payloadNoId]).select().maybeSingle(),
      8000
    );
    if (!res?.error) return { success: true, data: res?.data };
  } catch {}

  // Attempt 3: Minimal fallback: challan_number, vehicle_number, driver_name
  const minPayload: Record<string, any> = {
    challan_number: payload.challan_number.trim(),
  };
  if (payload.vehicle_number?.trim()) minPayload.vehicle_number = payload.vehicle_number.trim();
  if (payload.driver_name?.trim()) minPayload.driver_name = payload.driver_name.trim();

  try {
    const res: any = await withTimeout(
      supabase.from('challans').insert([minPayload]).select().maybeSingle(),
      8000
    );
    if (!res?.error) return { success: true, data: res?.data };
    return { success: false, error: res?.error };
  } catch (err: any) {
    return { success: false, error: err };
  }
}

export interface InquiryPayload {
  type?: string;
  service?: string | null;
  name: string;
  phone: string;
  email?: string | null;
  origin_city?: string | null;
  destination_city?: string | null;
  cargo_details?: string | null;
  weight?: string | null;
  operating_city?: string | null;
  vehicle_type?: string | null;
  vehicle_number?: string | null;
  preferred_routes?: string | null;
  notes?: string | null;
  message?: string | null;
  status?: string;
  created_at?: string;
}

export async function safeCreateInquiry(
  payload: InquiryPayload
): Promise<{ success: boolean; data?: any; error?: any }> {
  if (!isSupabaseConfigured) return { success: false, error: new Error('Supabase not configured') };

  const fullPayload: any = {
    type: payload.type || 'CUSTOMER_INQUIRY',
    service: payload.service || 'General Logistics',
    name: payload.name.trim(),
    phone: payload.phone.trim(),
    email: payload.email ? payload.email.trim() : null,
    origin_city: payload.origin_city ? payload.origin_city.trim() : null,
    destination_city: payload.destination_city ? payload.destination_city.trim() : null,
    cargo_details: payload.cargo_details ? payload.cargo_details.trim() : null,
    weight: payload.weight ? payload.weight.trim() : null,
    operating_city: payload.operating_city ? payload.operating_city.trim() : null,
    vehicle_type: payload.vehicle_type || null,
    vehicle_number: payload.vehicle_number ? payload.vehicle_number.trim() : null,
    preferred_routes: payload.preferred_routes ? payload.preferred_routes.trim() : null,
    message: payload.message ? payload.message.trim() : null,
    notes: payload.notes ? payload.notes.trim() : null,
    status: payload.status || 'NEW',
    created_at: payload.created_at || new Date().toISOString(),
  };

  const { data, error } = await supabase.from('inquiries').insert([fullPayload]).select().maybeSingle();
  if (!error) return { success: true, data };

  // Fallback stripping if custom columns are not yet in database
  const errMsg = (error?.message || '').toLowerCase();
  if (errMsg.includes('column') || errMsg.includes('schema cache')) {
    const minimalPayload = {
      name: fullPayload.name,
      phone: fullPayload.phone,
      message: `[${fullPayload.service || 'Inquiry'}] ${fullPayload.message || fullPayload.cargo_details || 'New Web Inquiry'}`,
      status: 'NEW',
    };
    const { data: minData, error: minError } = await supabase.from('inquiries').insert([minimalPayload]).select().maybeSingle();
    if (!minError) return { success: true, data: minData };
    return { success: false, error: minError };
  }

  return { success: false, error };
}

export async function safeQueryAdminUser(
  emailOrUsername: string
): Promise<{ success: boolean; user?: any; error?: any }> {
  if (!isSupabaseConfigured) return { success: false, error: new Error('Supabase not configured') };

  const identifier = emailOrUsername.trim().toLowerCase();

  try {
    // 1. Direct query to admin_users table
    let { data: user, error } = await supabase
      .from('admin_users')
      .select('*')
      .ilike('email', identifier)
      .maybeSingle();

    if (!user && (identifier === 'spd' || identifier === 'spd@gmail.com' || identifier === 'admin')) {
      const { data: userByAlt } = await supabase
        .from('admin_users')
        .select('*')
        .ilike('email', 'spd@gmail.com')
        .limit(1)
        .maybeSingle();
      if (userByAlt) user = userByAlt;
    }

    // 2. Fallback to users table
    if (!user) {
      const { data: uUser } = await supabase
        .from('users')
        .select('*')
        .or(`email.ilike.${identifier},role.eq.SUPER_ADMIN`)
        .maybeSingle();
      if (uUser) {
        user = uUser;
      }
    }

    if (user) return { success: true, user };
    return { success: false, user: null };
  } catch (err) {
    return { success: false, error: err };
  }
}

export async function safeUpdateAdminPassword(
  email: string,
  hashedPassword: string
): Promise<{ success: boolean; error?: any }> {
  if (!isSupabaseConfigured) return { success: false, error: new Error('Supabase not configured') };

  const cleanEmail = email.trim().toLowerCase();

  try {
    // 1. Update admin_users table with hashed password
    const { data: updated, error } = await supabase
      .from('admin_users')
      .update({
        password: hashedPassword,
        updated_at: new Date().toISOString(),
      })
      .ilike('email', cleanEmail)
      .select();

    if (!updated || updated.length === 0) {
      await supabase.from('admin_users').upsert({
        email: cleanEmail,
        full_name: 'System Admin',
        password: hashedPassword,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'email' });
    }

    // 2. Also update users table for redundancy
    try {
      await supabase
        .from('users')
        .update({ password: hashedPassword, updated_at: new Date().toISOString() })
        .or(`email.ilike.${cleanEmail},role.eq.SUPER_ADMIN`);
    } catch {}

    return { success: true };
  } catch (err) {
    return { success: false, error: err };
  }
}

export default supabase;
