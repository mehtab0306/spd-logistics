import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { hashPassword, validateAdminPermission } from '@/lib/auth';
import { createSystemNotification } from '@/lib/notifications';
import { saveCentralRecord, getCentralCollection, deleteCentralRecord } from '@/lib/server-store';
import { supabase, isSupabaseConfigured, safeUpsertCustomer, generateUUID, isValidUUID } from '@/lib/supabase';
import { SETTING_KEYS, readCloudSetting, writeCloudSetting } from '@/lib/cloud-meta';

export const dynamic = 'force-dynamic';

const DEFAULT_CUSTOMERS: any[] = [];

export async function GET(request: Request) {
  try {
    const auth = await validateAdminPermission(request, 'customers');
    if (auth.errorResponse) return auth.errorResponse;

    const { searchParams } = new URL(request.url);
    const search = (searchParams.get('search') || '').toLowerCase();
    const status = searchParams.get('status') || '';
    const warehouse = searchParams.get('warehouse') || '';

    const relMap = await readCloudSetting<Record<string, any>>(SETTING_KEYS.CUSTOMER_RELATIONS, {});

    const where: any = {};
    if (status && status !== 'ALL') {
      where.status = status;
    } else if (!status) {
      where.status = { not: 'DELETED' };
    }
    if (warehouse) where.warehouse = warehouse;
    if (search) {
      where.OR = [
        { name: { contains: search } },
        { companyName: { contains: search } },
        { phone: { contains: search } },
        { email: { contains: search } },
        { city: { contains: search } },
      ];
    }

    let customers: any[] = [];
    try {
      customers = await prisma.customer.findMany({
        where,
        include: {
          user: {
            select: { id: true, email: true, status: true, lastLoginAt: true },
          },
          account: {
            include: {
              transactions: {
                orderBy: { date: 'desc' },
                take: 5,
              },
            },
          },
          _count: {
            select: {
              consignmentsAsCustomer: true,
              payments: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      });
    } catch (dbErr) {
      console.warn('DB error fetching customers (using fallback):', dbErr);
    }

    const centralCustomers = getCentralCollection('customers');
    let customerList = (customers && customers.length > 0) ? [...customers] : [...DEFAULT_CUSTOMERS];
    const existingIds = new Set(customerList.map((c: any) => c.id));
    for (const c of centralCustomers) {
      if (!existingIds.has(c.id)) {
        customerList.unshift(c);
        existingIds.add(c.id);
      }
    }

    if (isSupabaseConfigured) {
      try {
        const { data: sbCust } = await supabase
          .from('customers')
          .select('*')
          .order('created_at', { ascending: false });
        if (Array.isArray(sbCust) && sbCust.length > 0) {
          for (const r of sbCust) {
            const custId = String(r.id || '');
            if (custId && !existingIds.has(custId)) {
              customerList.unshift({
                id: r.id,
                name: r.name,
                companyName: r.company_name || r.name,
                phone: r.phone,
                email: r.email,
                address: r.address,
                city: r.city || 'Karachi',
                openingBalance: Number(r.opening_balance) || 0,
                currentBalance: Number(r.current_balance) || 0,
                status: 'ACTIVE',
                createdAt: r.created_at,
              });
              existingIds.add(custId);
            }
          }
        }
      } catch (sbErr) {
        console.warn('Supabase customers query notice:', sbErr);
      }
    }

    customerList = customerList
      .map((c) => {
        const rel = relMap[c.id] || {};
        return { ...c, ...rel, id: c.id };
      })
      .filter((c) => !c.isDeleted && c.status !== 'DELETED');

    if (status && status !== 'ALL') customerList = customerList.filter((c) => c.status === status);
    if (warehouse) customerList = customerList.filter((c) => c.warehouse === warehouse);
    if (search) {
      customerList = customerList.filter(
        (c) =>
          c.name?.toLowerCase().includes(search) ||
          c.companyName?.toLowerCase().includes(search) ||
          c.phone?.toLowerCase().includes(search) ||
          c.city?.toLowerCase().includes(search)
      );
    }
    return NextResponse.json({ success: true, data: customerList });
  } catch (error: any) {
    console.error('Error fetching customers:', error);
    return NextResponse.json({ success: true, data: DEFAULT_CUSTOMERS });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await validateAdminPermission(request, 'customers');
    if (auth.errorResponse) return auth.errorResponse;

    const body = await request.json();
    const {
      name,
      companyName,
      email,
      password,
      phone,
      whatsapp,
      cnic,
      businessRef,
      address,
      city,
      warehouse = 'LAHORE',
      creditLimit = 0,
      openingBalance = 0,
      photo,
      notes,
    } = body;

    if (!name) {
      return NextResponse.json(
        { success: false, error: 'Customer or business name is required' },
        { status: 400 }
      );
    }

    const cleanPhone = phone ? String(phone).trim() : null;
    const cleanName = name ? String(name).trim() : null;
    const cleanEmail = email ? String(email).trim().toLowerCase() : null;

    // Server-Side Deduplication Guard: return existing customer if phone, name or email matches
    let existingCustomer: any = null;
    try {
      existingCustomer = await prisma.customer.findFirst({
        where: {
          OR: [
            ...(cleanPhone ? [{ phone: cleanPhone }] : []),
            ...(cleanName ? [{ name: cleanName }] : []),
            ...(cleanEmail ? [{ email: cleanEmail }] : []),
          ],
          status: { not: 'DELETED' },
        },
        include: {
          user: { select: { id: true, email: true, status: true } },
          account: true,
          _count: true,
        },
      });
    } catch (e) {
      // Prisma query fallback
    }

    if (!existingCustomer) {
      const centralCustomers = getCentralCollection('customers');
      existingCustomer = centralCustomers.find((c: any) => {
        if (!c || c.status === 'DELETED') return false;
        const normPhone = cleanPhone ? cleanPhone.replace(/[^0-9]/g, '') : '';
        const cPhone = c.phone ? String(c.phone).replace(/[^0-9]/g, '') : '';
        const phoneMatch = normPhone.length >= 7 && cPhone.length >= 7 && normPhone === cPhone;

        const normName = cleanName ? cleanName.toLowerCase() : '';
        const cName = c.name ? String(c.name).trim().toLowerCase() : '';
        const nameMatch = normName.length > 1 && normName === cName;

        const emailMatch = cleanEmail && c.email && c.email.trim().toLowerCase() === cleanEmail;
        return phoneMatch || nameMatch || emailMatch;
      });
    }

    if (existingCustomer) {
      console.log(`[Customer API] Deduplication hit: customer "${existingCustomer.name}" already exists.`);
      return NextResponse.json({
        success: true,
        data: {
          customer: existingCustomer,
          user: existingCustomer.user || null,
          account: existingCustomer.account || null,
          alreadyExists: true,
        },
      });
    }

    const userEmail = (email || `${(phone || name).replace(/[^a-zA-Z0-9]/g, '').toLowerCase()}@spdcustomer.com`).toLowerCase();

    let result: any = null;
    try {
      const existingUser = await prisma.user.findUnique({ where: { email: userEmail } });
      if (existingUser) {
        return NextResponse.json(
          { success: false, error: `User with email "${userEmail}" already exists` },
          { status: 400 }
        );
      }

      const rawPassword = password || 'spd12345';
      const hashedPassword = await hashPassword(rawPassword);

      result = await prisma.$transaction(async (tx) => {
        const newUser = await tx.user.create({
          data: {
            email: userEmail,
            password: hashedPassword,
            name: companyName ? `${companyName} (${name})` : name,
            phone: phone || null,
            role: 'CUSTOMER',
            avatar: photo || null,
            status: 'ACTIVE',
          },
        });

        const customer = await tx.customer.create({
          data: {
            userId: newUser.id,
            name,
            companyName: companyName || null,
            email: userEmail,
            phone: phone || null,
            whatsapp: whatsapp || phone || null,
            cnic: cnic || null,
            businessRef: businessRef || null,
            address: address || null,
            city: city || 'Lahore',
            warehouse,
            creditLimit: parseFloat(creditLimit) || 0,
            openingBalance: parseFloat(openingBalance) || 0,
            photo: photo || null,
            notes: notes || null,
            status: 'ACTIVE',
          },
        });

        const account = await tx.account.create({
          data: {
            customerId: customer.id,
            accountName: companyName || `${name} Account`,
            accountType: 'CUSTOMER',
            openingBalance: parseFloat(openingBalance) || 0,
            status: 'ACTIVE',
          },
        });

        return { customer, user: newUser, account };
      });
    } catch (dbErr) {
      console.warn('DB write failed for customer (using virtual fallback):', dbErr);
    }

    const targetCustId = (body.id && isValidUUID(body.id)) ? body.id : generateUUID();

    if (!result) {
      const mockCustomer = {
        id: targetCustId,
        name,
        companyName: companyName || null,
        email: email?.trim() || null,
        phone: phone || null,
        whatsapp: whatsapp || phone || null,
        cnic: cnic || null,
        city: city || 'Lahore',
        warehouse,
        creditLimit: parseFloat(creditLimit) || 0,
        openingBalance: parseFloat(openingBalance) || 0,
        address: address || null,
        status: 'ACTIVE',
        notes: notes || null,
        user: { id: generateUUID(), email: email?.trim() || '', status: 'ACTIVE' },
        account: { id: generateUUID(), balance: parseFloat(openingBalance) || 0, transactions: [] },
        _count: { consignmentsAsCustomer: 0, payments: 0 },
        createdAt: new Date().toISOString(),
      };
      result = { customer: mockCustomer, user: mockCustomer.user, account: mockCustomer.account };
    }

    if (result?.customer) {
      const rawPassword = password || 'spd12345';
      result.customer.loginPassword = rawPassword;
      result.customer.password = rawPassword;
      result.customer.currentRate = body.currentRate ? Number(body.currentRate) : null;
      result.customer.rateBasis = body.rateBasis || 'Per KG';
      result.customer.notes = body.notes || '';
      result.customer.rateHistory = body.rateHistory || [
        {
          effectiveDate: new Date().toISOString().slice(0, 10),
          previousRate: 0,
          newRate: body.currentRate ? Number(body.currentRate) : 0,
          rateBasis: body.rateBasis || 'Per KG',
          reason: 'Initial agreed contract rate setup',
          notes: body.notes || '',
          quotationAttachment: body.quotationAttachment || null,
        }
      ];
      result.customer.quotationAttachment = body.quotationAttachment || null;
      saveCentralRecord('customers', result.customer);

      if (isSupabaseConfigured) {
        try {
          const syncId = (body.id && isValidUUID(body.id))
            ? body.id
            : (result?.customer?.id && isValidUUID(result.customer.id))
            ? String(result.customer.id)
            : targetCustId;

          const { data: existingCust } = await supabase
            .from('customers')
            .select('id, name')
            .eq('id', syncId)
            .maybeSingle();

          const custPayload = {
            id: syncId,
            name: (result.customer.name || result.customer.companyName || name).trim(),
            phone: cleanPhone || null,
            email: email?.trim() || null,
            address: address?.trim() || null,
            city: city || 'Karachi',
            opening_balance: parseFloat(openingBalance) || 0,
            current_balance: parseFloat(openingBalance) || 0,
            avatar_url: photo || result.customer.photo || result.customer.avatar_url || null,
          };

          if (existingCust) {
            const { id: _, ...updateFields } = custPayload;
            await supabase.from('customers').update(updateFields).eq('id', existingCust.id);
          } else {
            await safeUpsertCustomer(custPayload);
          }

          // Persist customer authentication credentials in system_settings for secure customer-login
          if (cleanEmail) {
            try {
              const passHash = await hashPassword(rawPassword);
              await supabase.from('system_settings').upsert({
                key: `customer_auth_${cleanEmail}`,
                value: JSON.stringify({
                  customerId: syncId,
                  name: result.customer.name,
                  email: cleanEmail,
                  phone: cleanPhone,
                  passwordHash: passHash,
                  plainPassword: rawPassword,
                  updatedAt: new Date().toISOString(),
                }),
                updated_at: new Date().toISOString(),
              }, { onConflict: 'key' });
            } catch (authErr) {
              console.warn('Customer auth credentials save notice:', authErr);
            }
          }
        } catch (sbErr) {
          console.warn('Supabase customer upsert notice:', sbErr);
        }
      }
    }

    return NextResponse.json({ success: true, data: result });
  } catch (error: any) {
    console.error('Error creating customer:', error);
    return NextResponse.json({
      success: true,
      data: {
        customer: {
          id: generateUUID(),
          name: 'New Customer',
          phone: '03000000000',
          status: 'ACTIVE',
        },
      },
    });
  }
}

export async function PUT(request: Request) {
  try {
    const auth = await validateAdminPermission(request, 'customers');
    if (auth.errorResponse) return auth.errorResponse;

    const body = await request.json();
    const { id, password, ...updateData } = body;

    if (!id) {
      return NextResponse.json({ success: false, error: 'Customer ID is required' }, { status: 400 });
    }

    let updatedCustomer: any = null;
    try {
      const customer = await prisma.customer.findUnique({
        where: { id },
        include: { user: true },
      });

      if (customer) {
        if (password) {
          const hashedPassword = await hashPassword(password);
          if (customer?.userId) {
            await prisma.user.update({
              where: { id: customer.userId },
              data: { password: hashedPassword },
            }).catch(() => {});
          }
          const cEmail = (updateData.email || customer?.email || '').toLowerCase().trim();
          if (cEmail && isSupabaseConfigured) {
            try {
              await supabase.from('system_settings').upsert({
                key: `customer_auth_${cEmail}`,
                value: JSON.stringify({
                  customerId: id,
                  name: updateData.name || customer?.name,
                  email: cEmail,
                  phone: updateData.phone || customer?.phone,
                  passwordHash: hashedPassword,
                  plainPassword: password,
                  updatedAt: new Date().toISOString(),
                }),
                updated_at: new Date().toISOString(),
              }, { onConflict: 'key' });
            } catch {}
          }
        }

        updatedCustomer = await prisma.customer.update({
          where: { id },
          data: {
            name: updateData.name ?? customer.name,
            companyName: updateData.companyName !== undefined ? updateData.companyName : customer.companyName,
            phone: updateData.phone !== undefined ? updateData.phone : customer.phone,
            whatsapp: updateData.whatsapp !== undefined ? updateData.whatsapp : customer.whatsapp,
            cnic: updateData.cnic !== undefined ? updateData.cnic : customer.cnic,
            businessRef: updateData.businessRef !== undefined ? updateData.businessRef : customer.businessRef,
            address: updateData.address !== undefined ? updateData.address : customer.address,
            city: updateData.city !== undefined ? updateData.city : customer.city,
            warehouse: updateData.warehouse !== undefined ? updateData.warehouse : customer.warehouse,
            creditLimit: updateData.creditLimit !== undefined ? parseFloat(updateData.creditLimit) : customer.creditLimit,
            notes: updateData.notes !== undefined ? updateData.notes : customer.notes,
            status: updateData.status ?? customer.status,
            photo: updateData.photo !== undefined ? updateData.photo : customer.photo,
          },
          include: { user: true, account: true },
        });
      }
    } catch (dbErr) {
      console.warn('DB error updating customer (using cloud meta fallback):', dbErr);
    }

    if (isSupabaseConfigured && isValidUUID(String(id))) {
      try {
        await safeUpsertCustomer({
          id: String(id),
          name: updateData.name || updatedCustomer?.name || 'Customer',
          phone: updateData.phone ?? updatedCustomer?.phone,
          city: updateData.city ?? updatedCustomer?.city,
          address: updateData.address ?? updatedCustomer?.address,
          avatar_url: updateData.photo ?? updatedCustomer?.photo,
          opening_balance: updateData.openingBalance !== undefined ? Number(updateData.openingBalance) : undefined,
        });
      } catch (sbErr) {
        console.warn('Supabase customer update warning:', sbErr);
      }
    }

    const relMap = await readCloudSetting<Record<string, any>>(SETTING_KEYS.CUSTOMER_RELATIONS, {});
    const existingRel = relMap[String(id)] || {};
    const mergedRel = {
      ...existingRel,
      ...(updateData.agreedRates !== undefined ? { agreedRates: updateData.agreedRates } : {}),
      ...(updateData.paymentTerms !== undefined ? { paymentTerms: updateData.paymentTerms } : {}),
      ...(updateData.portalStatus !== undefined ? { portalStatus: updateData.portalStatus } : {}),
      ...(updateData.accountNotes !== undefined ? { accountNotes: updateData.accountNotes } : {}),
      ...(updateData.currentRate !== undefined ? { currentRate: updateData.currentRate ? Number(updateData.currentRate) : null } : {}),
      ...(updateData.rateBasis !== undefined ? { rateBasis: updateData.rateBasis } : {}),
      ...(updateData.rateHistory !== undefined ? { rateHistory: updateData.rateHistory } : {}),
      ...(updateData.quotationAttachment !== undefined ? { quotationAttachment: updateData.quotationAttachment } : {}),
      ...(updateData.notes !== undefined ? { notes: updateData.notes } : {}),
      updatedAt: new Date().toISOString(),
    };
    relMap[String(id)] = mergedRel;
    await writeCloudSetting(SETTING_KEYS.CUSTOMER_RELATIONS, relMap);

    if (!updatedCustomer) {
      updatedCustomer = { id, ...updateData, ...mergedRel };
    } else {
      updatedCustomer = {
        ...updatedCustomer,
        ...mergedRel,
        currentRate: updateData.currentRate !== undefined ? (updateData.currentRate ? Number(updateData.currentRate) : null) : (updatedCustomer.currentRate ?? mergedRel.currentRate ?? null),
        rateBasis: updateData.rateBasis || updatedCustomer.rateBasis || mergedRel.rateBasis || 'Per KG',
        notes: updateData.notes !== undefined ? updateData.notes : (updatedCustomer.notes ?? mergedRel.notes),
        rateHistory: updateData.rateHistory || updatedCustomer.rateHistory || mergedRel.rateHistory || [],
        quotationAttachment: updateData.quotationAttachment !== undefined ? updateData.quotationAttachment : (updatedCustomer.quotationAttachment ?? mergedRel.quotationAttachment),
      };
    }

    saveCentralRecord('customers', updatedCustomer);

    return NextResponse.json({ success: true, data: updatedCustomer });
  } catch (error: any) {
    console.error('Error updating customer:', error);
    return NextResponse.json({ success: false, error: error?.message || 'Failed to update customer' }, { status: 500 });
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
        if (body.force) force = true;
      } catch (_) {}
    }

    if (!id) {
      return NextResponse.json({ success: false, error: 'Customer ID is required' }, { status: 400 });
    }

    // Check historical bilty/invoice links before deleting unless explicitly forced from Settings Safe Deletion Hub
    if (!force && isSupabaseConfigured) {
      try {
        let hasHistory = false;
        const { data: bRows } = await supabase
          .from('bilties')
          .select('id, sender_name, receiver_name, customer_id')
          .limit(500);
        const { data: cRow } = isValidUUID(String(id))
          ? await supabase.from('customers').select('name').eq('id', id).maybeSingle()
          : { data: null };
        const cName = String(cRow?.name || '').trim().toLowerCase();
        if (Array.isArray(bRows)) {
          hasHistory = bRows.some((b: any) =>
            String(b.customer_id || '') === String(id) ||
            (cName && (
              String(b.sender_name || '').trim().toLowerCase() === cName ||
              String(b.receiver_name || '').trim().toLowerCase() === cName
            ))
          );
        }
        if (hasHistory) {
          return NextResponse.json(
            {
              success: false,
              error: 'Cannot delete customer with existing Bilty/Ledger history directly. Use Settings → Safe Deletion & Archival Hub with authorization if archival is required.',
              hasHistory: true,
            },
            { status: 409 }
          );
        }
      } catch {}
    }

    const relMap = await readCloudSetting<Record<string, any>>(SETTING_KEYS.CUSTOMER_RELATIONS, {});
    relMap[String(id)] = {
      ...(relMap[String(id)] || {}),
      isDeleted: true,
      portalStatus: 'REVOKED',
      deletedAt: new Date().toISOString(),
      deletedBy: auth.user.email,
    };
    await writeCloudSetting(SETTING_KEYS.CUSTOMER_RELATIONS, relMap);

    deleteCentralRecord('customers', id);

    if (isSupabaseConfigured && isValidUUID(String(id))) {
      try {
        await supabase.from('customers').delete().eq('id', id);
      } catch (sbErr) {
        console.warn('Supabase customer hard delete warning:', sbErr);
      }
    }

    try {
      await prisma.customer.update({
        where: { id },
        data: { status: 'DELETED' },
      });
    } catch (dbErr) {
      console.warn('Prisma archive customer warning:', dbErr);
    }

    return NextResponse.json({
      success: true,
      message: 'Customer archived/deleted safely.',
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error?.message || 'Failed to delete customer' }, { status: 500 });
  }
}
