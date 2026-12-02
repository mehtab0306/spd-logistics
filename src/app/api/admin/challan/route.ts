import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { validateAdminPermission } from '@/lib/auth';
import { saveCentralRecord, getCentralCollection, updateCentralRecord, deleteCentralRecord } from '@/lib/server-store';
import { supabase, isSupabaseConfigured, safeUpsertChallan, generateUUID, isValidUUID } from '@/lib/supabase';
import {
  SETTING_KEYS,
  readCloudSetting,
  writeCloudSetting,
  getNextSequentialNumber,
  checkAndMarkIdempotencyKey,
  recordIdempotencyResult,
} from '@/lib/cloud-meta';
import {
  calculateConsignmentFinancials,
  calculateCheckpointTravelSummary,
  formatActualCargoItems,
} from '@/lib/accounting-math';

export const dynamic = 'force-dynamic';

function normalizePlateKey(plate: string): string {
  return String(plate || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

async function resolveSelectedBiltiesFromCloud(consignmentIds: string[], biltyMetaMap: Record<string, any>): Promise<any[]> {
  if (!consignmentIds || consignmentIds.length === 0) return [];
  const results: any[] = [];
  const seen = new Set<string>();

  try {
    const pRows = await prisma.consignment.findMany({
      where: {
        OR: [
          { id: { in: consignmentIds } },
          { biltyNumber: { in: consignmentIds } },
        ],
      },
      include: { customer: true, sender: true, receiver: true },
    });
    for (const r of pRows) {
      const m = biltyMetaMap[r.id] || biltyMetaMap[r.biltyNumber] || {};
      results.push({ ...r, ...m, id: r.id, biltyNumber: r.biltyNumber });
      seen.add(r.id);
      if (r.biltyNumber) seen.add(r.biltyNumber);
    }
  } catch {}

  if (isSupabaseConfigured) {
    try {
      const uuids = consignmentIds.filter((id) => isValidUUID(id));
      const nonUuids = consignmentIds.filter((id) => !isValidUUID(id));
      const sbMatches: any[] = [];
      if (uuids.length > 0) {
        const { data } = await supabase.from('bilties').select('*').in('id', uuids);
        if (Array.isArray(data)) sbMatches.push(...data);
      }
      if (nonUuids.length > 0) {
        const { data } = await supabase.from('bilties').select('*').in('bilty_number', nonUuids);
        if (Array.isArray(data)) sbMatches.push(...data);
      }
      for (const r of sbMatches) {
        const bId = String(r.id || '');
        const bNo = String(r.bilty_number || bId);
        if (!seen.has(bId) && !seen.has(bNo)) {
          const m = biltyMetaMap[bId] || biltyMetaMap[bNo] || {};
          const fin = calculateConsignmentFinancials({
            freightCharges: m.freightCharges ?? r.total_amount,
            labourCharges: m.labourCharges ?? 0,
            otherCharges: m.otherCharges ?? 0,
            salesTaxRate: m.salesTaxRate ?? 0,
            incomeTaxRate: m.incomeTaxRate ?? 0,
          });
          results.push({
            id: bId,
            biltyNumber: bNo,
            trackingId: r.tracking_id || m.trackingId || bNo,
            senderName: r.sender_name || m.senderName || 'N/A',
            senderPhone: m.senderPhone || '',
            receiverName: r.receiver_name || m.receiverName || 'N/A',
            receiverPhone: m.receiverPhone || '',
            origin: r.origin || m.origin || '',
            destination: r.destination || m.destination || '',
            deliveryAddress: m.deliveryAddress || '',
            packageDetails: m.packageDetails || '',
            items: m.items || [],
            quantity: Number(m.quantity || r.packages || 1),
            weight: Number(m.weight || r.weight || 0),
            cbm: Number(m.cbm || 0),
            totalAmount: Number(r.total_amount ?? fin.totalAmount) || 0,
            freightCharges: fin.freightCharges,
            orderNumber: m.poNumber || m.orderNumber || '',
            poNumber: m.poNumber || '',
            blNumber: m.blNumber || '',
            lcNumber: m.lcNumber || '',
            hideFreight: m.hideFreight ?? false,
            paymentType: r.payment_type || m.paymentType || 'CREDIT',
            shipmentStatus: r.status || m.shipmentStatus || 'BOOKED',
            createdAt: r.created_at || m.createdAt,
          });
          seen.add(bId);
          seen.add(bNo);
        }
      }
    } catch {}
  }

  for (const cid of consignmentIds) {
    if (!seen.has(cid)) {
      const m = biltyMetaMap[cid];
      if (m) {
        results.push({ ...m, id: m.id || cid, biltyNumber: m.biltyNumber || cid });
        seen.add(cid);
      }
    }
  }

  return results;
}

function hydrateChallanRecord(
  base: any,
  metaMap: Record<string, any>,
  allBiltyIndex: Map<string, any>
): any {
  const cId = String(base.id || '');
  const cNo = String(base.challanNumber || base.challan_number || '');
  const meta =
    metaMap[cId] ||
    metaMap[cNo] ||
    Object.values(metaMap).find((m: any) => m && (m.id === cId || m.challanNumber === cNo)) ||
    {};

  if (meta.isDeleted) return null;

  let consignments: any[] = Array.isArray(base.consignments) && base.consignments.length > 0
    ? base.consignments
    : Array.isArray(meta.consignments) && meta.consignments.length > 0
      ? meta.consignments
      : [];

  if (consignments.length === 0 && Array.isArray(meta.consignmentIds)) {
    consignments = meta.consignmentIds
      .map((cid: string) => allBiltyIndex.get(cid))
      .filter(Boolean);
  } else if (consignments.length > 0) {
    // Enrich existing consignments with latest meta info (cargo items, CBM, weight)
    consignments = consignments.map((c: any) => {
      const fresh = allBiltyIndex.get(c.id) || allBiltyIndex.get(c.biltyNumber);
      return fresh ? { ...c, ...fresh } : c;
    });
  }

  const origin = base.origin || base.origin_hub || meta.origin || 'Karachi';
  const checkpoints = Array.isArray(meta.checkpoints) ? meta.checkpoints : (Array.isArray(base.checkpoints) ? base.checkpoints : []);
  const travel = calculateCheckpointTravelSummary(origin, checkpoints);

  const totalWeight = consignments.reduce((s, c) => s + (Number(c.weight) || 0), 0);
  const totalPackages = consignments.reduce((s, c) => s + (Number(c.quantity || c.packages) || 0), 0);
  const totalCbm = consignments.reduce((s, c) => s + (Number(c.cbm) || 0), 0);
  const consignmentsTotalFreight = consignments.reduce((s, c) => s + (Number(c.totalAmount) || 0), 0);

  return {
    ...meta,
    ...base,
    id: cId || meta.id,
    challanNumber: cNo || meta.challanNumber || cId,
    truckNumber: base.truckNumber || base.vehicle_number || meta.truckNumber || 'Pending',
    driverName: base.driverName || base.driver_name || meta.driverName || 'Pending',
    driverPhone: base.driverPhone || base.driver_phone || meta.driverPhone || null,
    origin,
    destination: base.destination || base.destination_hub || meta.destination || 'Lahore',
    hiringMode: meta.hiringMode || base.hiringMode || (meta.brokerName || base.brokerName ? 'MARKET_BROKER' : 'COMPANY_VEHICLE'),
    brokerId: meta.brokerId ?? base.brokerId ?? null,
    brokerName: meta.brokerName ?? base.brokerName ?? null,
    brokerPhone: meta.brokerPhone ?? base.brokerPhone ?? null,
    truckOwnerName: meta.truckOwnerName ?? base.truckOwnerName ?? null,
    truckOwnerPhone: meta.truckOwnerPhone ?? base.truckOwnerPhone ?? null,
    brokerFreight: Number(meta.brokerFreight ?? base.brokerFreight ?? 0) || 0,
    brokerAdvance: Number(meta.brokerAdvance ?? base.brokerAdvance ?? 0) || 0,
    brokerBalance: Number(meta.brokerBalance ?? base.brokerBalance ?? 0) || 0,
    truckFreight: Number(meta.truckFreight ?? base.truckFreight ?? base.total_truck_hire ?? 0) || 0,
    advancePaidToDriver: Number(meta.advancePaidToDriver ?? base.advancePaidToDriver ?? base.advance_paid ?? 0) || 0,
    bookingStops: Array.isArray(meta.bookingStops) ? meta.bookingStops : (Array.isArray(base.bookingStops) ? base.bookingStops : []),
    deliveryStops: Array.isArray(meta.deliveryStops) ? meta.deliveryStops : (Array.isArray(base.deliveryStops) ? base.deliveryStops : []),
    checkpoints,
    totalDistanceKm: Number(meta.totalDistanceKm ?? travel.totalDistanceKm) || 0,
    todayDistanceKm: Number(meta.todayDistanceKm ?? travel.todayDistanceKm) || 0,
    legDistances: meta.legDistances || travel.legDistances,
    expectedArrivalDate: meta.expectedArrivalDate || base.expectedArrivalDate || null,
    expectedArrivalTime: meta.expectedArrivalTime || base.expectedArrivalTime || null,
    loadingPhotos: Array.isArray(meta.loadingPhotos) ? meta.loadingPhotos : [],
    loadedQuantities: meta.loadedQuantities || {},
    totalAmount: Number(base.totalAmount || meta.totalAmount || consignmentsTotalFreight) || 0,
    totalWeight,
    totalPackages,
    totalCbm,
    consignments,
    status: base.status || meta.status || 'IN_TRANSIT',
    createdAt: base.createdAt || base.created_at || meta.createdAt || new Date().toISOString(),
  };
}

export async function GET(request: Request) {
  try {
    const auth = await validateAdminPermission(request, 'challan');
    if (auth.errorResponse) return auth.errorResponse;

    const { searchParams } = new URL(request.url);
    if (searchParams.get('nextNumber') === '1') {
      const nextNumber = await getNextSequentialNumber('CHALLAN', false);
      return NextResponse.json({ success: true, nextNumber });
    }

    const id = searchParams.get('id');
    const search = (searchParams.get('search') || '').trim().toLowerCase();
    const status = (searchParams.get('status') || '').trim();
    const warehouse = (searchParams.get('warehouse') || '').trim();

    const [challanMetaMap, biltyMetaMap] = await Promise.all([
      readCloudSetting<Record<string, any>>(SETTING_KEYS.CHALLAN_META, {}),
      readCloudSetting<Record<string, any>>(SETTING_KEYS.BILTY_META, {}),
    ]);

    const allBiltyIndex = new Map<string, any>();
    for (const [k, m] of Object.entries(biltyMetaMap)) {
      if (m && !m.isDeleted) {
        allBiltyIndex.set(k, { ...m, cargoSummary: formatActualCargoItems(m).summary });
        if (m.id) allBiltyIndex.set(m.id, { ...m, cargoSummary: formatActualCargoItems(m).summary });
        if (m.biltyNumber) allBiltyIndex.set(m.biltyNumber, { ...m, cargoSummary: formatActualCargoItems(m).summary });
      }
    }

    if (isSupabaseConfigured) {
      try {
        const { data: sbBilties } = await supabase
          .from('bilties')
          .select('id, bilty_number, tracking_id, sender_name, receiver_name, origin, destination, packages, weight, total_amount, payment_type, status, created_at')
          .order('created_at', { ascending: false })
          .limit(300);
        if (Array.isArray(sbBilties)) {
          for (const b of sbBilties) {
            const bId = String(b.id);
            const bNo = String(b.bilty_number || bId);
            const m = biltyMetaMap[bId] || biltyMetaMap[bNo] || {};
            if (m.isDeleted) continue;
            const merged = {
              ...m,
              id: bId,
              biltyNumber: bNo,
              trackingId: b.tracking_id || m.trackingId || bNo,
              senderName: b.sender_name || m.senderName || 'N/A',
              receiverName: b.receiver_name || m.receiverName || 'N/A',
              origin: b.origin || m.origin || '',
              destination: b.destination || m.destination || '',
              quantity: Number(m.quantity ?? b.packages ?? 1),
              weight: Number(m.weight ?? b.weight ?? 0),
              cbm: Number(m.cbm ?? 0),
              totalAmount: Number(b.total_amount ?? m.totalAmount ?? 0),
              paymentType: b.payment_type || m.paymentType || 'CREDIT',
              shipmentStatus: b.status || m.shipmentStatus || 'BOOKED',
              createdAt: b.created_at || m.createdAt,
            };
            merged.cargoSummary = formatActualCargoItems(merged).summary;
            allBiltyIndex.set(bId, merged);
            allBiltyIndex.set(bNo, merged);
          }
        }
      } catch {}
    }

    if (id) {
      let found: any = null;
      try {
        found = await prisma.challan.findFirst({
          where: { OR: [{ id }, { challanNumber: id }] },
          include: {
            consignments: { include: { customer: true, sender: true, receiver: true } },
            vehicle: true,
            driver: true,
          },
        });
      } catch {}

      if (!found && isSupabaseConfigured) {
        try {
          const query = supabase.from('challans').select('*');
          const { data } = isValidUUID(id)
            ? await query.or(`id.eq.${id},challan_number.eq.${id}`).limit(1)
            : await query.eq('challan_number', id).limit(1);
          if (Array.isArray(data) && data.length > 0) {
            found = data[0];
          }
        } catch {}
      }

      if (!found) {
        found =
          challanMetaMap[id] ||
          Object.values(challanMetaMap).find((m: any) => m && (m.id === id || m.challanNumber === id)) ||
          getCentralCollection('challans').find((c: any) => c.id === id || c.challanNumber === id);
      }

      if (!found) {
        return NextResponse.json({ success: false, error: 'Challan not found' }, { status: 404 });
      }

      const hydrated = hydrateChallanRecord(found, challanMetaMap, allBiltyIndex);
      if (!hydrated) {
        return NextResponse.json({ success: false, error: 'Challan was deleted' }, { status: 404 });
      }
      return NextResponse.json({ success: true, data: hydrated, challan: hydrated });
    }

    let challans: any[] = [];
    const seenKeys = new Set<string>();

    const pushIfNew = (raw: any) => {
      const hydrated = hydrateChallanRecord(raw, challanMetaMap, allBiltyIndex);
      if (!hydrated) return;
      const key = String(hydrated.id || hydrated.challanNumber);
      const noKey = String(hydrated.challanNumber || key);
      if (seenKeys.has(key)) return;
      // Do NOT silently drop distinct DB rows with duplicate challan numbers unless same id;
      // however prevent client-vs-meta duplication when ID matches:
      seenKeys.add(key);
      if (noKey) seenKeys.add(noKey);
      challans.push(hydrated);
    };

    try {
      const pRows = await prisma.challan.findMany({
        include: {
          consignments: {
            select: {
              id: true,
              biltyNumber: true,
              trackingId: true,
              senderName: true,
              receiverName: true,
              destination: true,
              totalAmount: true,
              packageDetails: true,
              quantity: true,
              weight: true,
            },
          },
          vehicle: true,
          driver: true,
        },
        orderBy: { createdAt: 'desc' },
      });
      for (const r of pRows) pushIfNew(r);
    } catch (dbErr) {
      console.warn('DB error fetching challans:', dbErr);
    }

    if (isSupabaseConfigured) {
      try {
        const { data: sbChallans } = await supabase
          .from('challans')
          .select('*')
          .order('created_at', { ascending: false });
        if (Array.isArray(sbChallans)) {
          for (const r of sbChallans) {
            const cId = String(r.id || '');
            if (seenKeys.has(cId)) continue;
            pushIfNew(r);
          }
        }
      } catch (sbErr) {
        console.warn('Supabase challans query notice:', sbErr);
      }
    }

    for (const m of Object.values(challanMetaMap)) {
      if (m && typeof m === 'object') {
        const cId = String(m.id || '');
        const cNo = String(m.challanNumber || '');
        if ((cId && !seenKeys.has(cId)) && (!cNo || !seenKeys.has(cNo))) {
          pushIfNew(m);
        }
      }
    }

    for (const c of getCentralCollection('challans')) {
      if (c && !seenKeys.has(String(c.id)) && (!c.challanNumber || !seenKeys.has(String(c.challanNumber)))) {
        pushIfNew(c);
      }
    }

    challans.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

    if (status) {
      challans = challans.filter((c) => String(c.status || '').toUpperCase() === status.toUpperCase());
    }
    if (warehouse) {
      challans = challans.filter((c) => String(c.warehouse || '').toUpperCase() === warehouse.toUpperCase());
    }
    if (search) {
      challans = challans.filter((c) =>
        [
          c.challanNumber,
          c.truckNumber,
          c.driverName,
          c.driverPhone,
          c.origin,
          c.destination,
          c.brokerName,
          c.routePermitNumber,
        ]
          .filter(Boolean)
          .some((f) => String(f).toLowerCase().includes(search))
      );
    }

    return NextResponse.json({ success: true, data: challans, challans });
  } catch (error: any) {
    console.error('Error fetching challans:', error);
    return NextResponse.json({ success: false, error: error.message || 'Failed to fetch challans', data: [], challans: [] }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await validateAdminPermission(request, 'challan');
    if (auth.errorResponse) return auth.errorResponse;
    const { session } = auth;

    const body = await request.json();
    const {
      idempotencyKey,
      challanNumber: customChallanNo,
      truckNumber,
      vehicleId,
      driverId,
      driverName,
      driverPhone,
      truckOwnerName,
      truckOwnerPhone,
      brokerId,
      brokerName,
      brokerPhone,
      brokerFreight = 0,
      brokerAdvance = 0,
      brokerBalance = 0,
      hiringMode,
      routePermitNumber,
      origin,
      destination,
      warehouse = 'LAHORE',
      date,
      time,
      consignmentIds: rawConsignmentIds,
      selectedBiltyIds,
      truckFreight = 0,
      advancePaidToDriver = 0,
      deliveryCommissionPercent = 0,
      commissionDeduction = 0,
      labourCost = 0,
      vehicleExpense = 0,
      otherExpenses = 0,
      estimatedProfit = 0,
      notes,
      bookingStops = [],
      deliveryStops = [],
      priority = 'NORMAL',
      expectedArrivalDate,
      expectedArrivalTime,
      driverCnic,
      driverSecondaryPhone,
      activeDriverPhone = 'PRIMARY',
      loadingPhotos = [],
      loadedQuantities = {},
    } = body;

    if (idempotencyKey) {
      const idem = await checkAndMarkIdempotencyKey(`challan:${idempotencyKey}`);
      if (idem.isDuplicate) {
        return NextResponse.json(
          idem.previousResult || {
            success: true,
            duplicate: true,
            message: 'Challan already dispatched (duplicate request prevented).',
          }
        );
      }
    }

    const consignmentIds: string[] =
      Array.isArray(rawConsignmentIds) && rawConsignmentIds.length > 0
        ? rawConsignmentIds
        : Array.isArray(selectedBiltyIds)
          ? selectedBiltyIds
          : [];

    if (!truckNumber || !driverName || !origin || !destination) {
      return NextResponse.json(
        { success: false, error: 'Missing required truck, driver, origin, or destination' },
        { status: 400 }
      );
    }

    if (!Array.isArray(consignmentIds) || consignmentIds.length === 0) {
      return NextResponse.json(
        { success: false, error: 'At least one bilty must be selected for the challan' },
        { status: 400 }
      );
    }

    const challanNumber = customChallanNo?.trim() || (await getNextSequentialNumber('CHALLAN', true));
    const biltyMetaMap = await readCloudSetting<Record<string, any>>(SETTING_KEYS.BILTY_META, {});
    const selectedBilties = await resolveSelectedBiltiesFromCloud(consignmentIds, biltyMetaMap);

    const resolvedHiringMode =
      hiringMode || (brokerName ? 'MARKET_BROKER' : 'COMPANY_VEHICLE');

    const totalAmount = selectedBilties.reduce((sum, b) => sum + (Number(b.totalAmount) || 0), 0);
    const commPct = parseFloat(String(deliveryCommissionPercent)) || 0;
    const commDed = parseFloat(String(commissionDeduction)) || (totalAmount * commPct) / 100;
    const labour = parseFloat(String(labourCost)) || 0;
    const vehExp = parseFloat(String(vehicleExpense || truckFreight)) || 0;
    const otherExp = parseFloat(String(otherExpenses)) || 0;
    const netProfit = parseFloat(String(estimatedProfit)) || (totalAmount - commDed - labour - vehExp - otherExp);

    const cleanBookingStops = Array.isArray(bookingStops)
      ? bookingStops.map((s: any) => String(s || '').trim()).filter(Boolean).slice(0, 5)
      : [];
    const cleanDeliveryStops = Array.isArray(deliveryStops)
      ? deliveryStops.map((s: any) => String(s || '').trim()).filter(Boolean).slice(0, 5)
      : [];

    let challanId = body.id && isValidUUID(body.id) ? body.id : generateUUID();
    const dispatchIso = date ? new Date(date).toISOString() : new Date().toISOString();
    const dispatchTime = time || new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

    try {
      const pChallan = await prisma.challan.create({
        data: {
          challanNumber,
          date: new Date(dispatchIso),
          time: dispatchTime,
          truckNumber,
          vehicleId: vehicleId || null,
          driverId: driverId || null,
          driverName,
          driverPhone: driverPhone || null,
          brokerName: brokerName || null,
          routePermitNumber: routePermitNumber || null,
          origin,
          destination,
          warehouse,
          totalAmount,
          deliveryCommissionPercent: commPct,
          commissionDeduction: commDed,
          labourCost: labour,
          vehicleExpense: vehExp,
          otherExpenses: otherExp,
          estimatedProfit: netProfit,
          status: 'IN_TRANSIT',
          notes: notes || null,
          createdById: session.userId,
        },
      });
      challanId = pChallan.id;

      await prisma.consignment
        .updateMany({
          where: { id: { in: consignmentIds } },
          data: {
            challanId: pChallan.id,
            vehicleNumber: truckNumber,
            driverName,
            vehicleId: vehicleId || undefined,
            driverId: driverId || undefined,
            shipmentStatus: 'IN_TRANSIT',
          },
        })
        .catch(() => {});
    } catch {
      // Serverless / Supabase cloud path
    }

    if (isSupabaseConfigured) {
      try {
        const { data: sbData } = await safeUpsertChallan({
          id: challanId,
          challan_number: challanNumber,
          vehicle_number: truckNumber,
          driver_name: driverName,
          driver_phone: driverPhone || null,
          origin_hub: origin,
          destination_hub: destination,
          total_bilties: consignmentIds.length,
          status: 'In Transit',
          dispatch_date: dispatchIso,
          created_at: new Date().toISOString(),
        });
        if (sbData?.id) {
          challanId = sbData.id;
        }
        const uuids = consignmentIds.filter((c) => isValidUUID(c));
        const nonUuids = consignmentIds.filter((c) => !isValidUUID(c));
        if (uuids.length > 0) {
          await supabase.from('bilties').update({ status: 'In Transit' }).in('id', uuids);
        }
        if (nonUuids.length > 0) {
          await supabase.from('bilties').update({ status: 'In Transit' }).in('bilty_number', nonUuids);
        }
      } catch (sbErr) {
        console.warn('Supabase challan sync notice:', sbErr);
      }
    }

    const enrichedChallan = {
      id: challanId,
      challanNumber,
      date: dispatchIso,
      time: dispatchTime,
      truckNumber,
      vehicleId: vehicleId || null,
      driverId: driverId || null,
      driverName,
      driverPhone: driverPhone || null,
      truckOwnerName: truckOwnerName || null,
      truckOwnerPhone: truckOwnerPhone || null,
      hiringMode: resolvedHiringMode,
      brokerId: brokerId || null,
      brokerName: brokerName || null,
      brokerPhone: brokerPhone || null,
      brokerFreight: parseFloat(String(brokerFreight)) || 0,
      brokerAdvance: parseFloat(String(brokerAdvance)) || 0,
      brokerBalance: parseFloat(String(brokerBalance)) || 0,
      routePermitNumber: routePermitNumber || null,
      origin,
      destination,
      warehouse,
      bookingStops: cleanBookingStops,
      deliveryStops: cleanDeliveryStops,
      checkpoints: [],
      totalDistanceKm: 0,
      todayDistanceKm: 0,
      legDistances: [],
      priority: priority || 'NORMAL',
      expectedArrivalDate: expectedArrivalDate || null,
      expectedArrivalTime: expectedArrivalTime || null,
      driverCnic: driverCnic || null,
      driverSecondaryPhone: driverSecondaryPhone || null,
      activeDriverPhone: activeDriverPhone || 'PRIMARY',
      loadingPhotos: Array.isArray(loadingPhotos) ? loadingPhotos : [],
      loadedQuantities: loadedQuantities || {},
      totalAmount,
      truckFreight: parseFloat(String(truckFreight)) || 0,
      advancePaidToDriver: parseFloat(String(advancePaidToDriver)) || 0,
      deliveryCommissionPercent: commPct,
      commissionDeduction: commDed,
      labourCost: labour,
      vehicleExpense: vehExp,
      otherExpenses: otherExp,
      estimatedProfit: netProfit,
      status: 'IN_TRANSIT',
      notes: notes || null,
      consignmentIds,
      consignments: selectedBilties,
      createdById: session.userId,
      createdAt: new Date().toISOString(),
    };

    // Persist authoritative metadata in Supabase cloud
    const challanMetaMap = await readCloudSetting<Record<string, any>>(SETTING_KEYS.CHALLAN_META, {});
    challanMetaMap[challanId] = enrichedChallan;
    await writeCloudSetting(SETTING_KEYS.CHALLAN_META, challanMetaMap);
    saveCentralRecord('challans', enrichedChallan);

    // Link challan metadata to each bilty in cloud meta
    let biltyMetaDirty = false;
    for (const bId of consignmentIds) {
      const key = biltyMetaMap[bId] ? bId : bId;
      biltyMetaMap[key] = {
        ...(biltyMetaMap[key] || {}),
        challanId,
        challanNumber,
        vehicleNumber: truckNumber,
        driverName,
        shipmentStatus: 'IN_TRANSIT',
        status: 'In Transit',
      };
      biltyMetaDirty = true;
    }
    if (biltyMetaDirty) {
      await writeCloudSetting(SETTING_KEYS.BILTY_META, biltyMetaMap);
    }

    // Auto-register hired Market Truck into MARKET_VEHICLES registry
    if (resolvedHiringMode === 'MARKET_BROKER') {
      const mMap = await readCloudSetting<Record<string, any>>(SETTING_KEYS.MARKET_VEHICLES, {});
      const plateKey = normalizePlateKey(truckNumber);
      const existingMV = mMap[plateKey] || {
        id: plateKey,
        vehicleNumber: truckNumber.trim().toUpperCase(),
        tripCount: 0,
        totalFreight: 0,
        totalAdvance: 0,
        trips: [],
      };
      const hiredFreight = Number(brokerFreight || truckFreight || 0) || 0;
      const hiredAdvance = Number(brokerAdvance || advancePaidToDriver || 0) || 0;
      mMap[plateKey] = {
        ...existingMV,
        vehicleNumber: truckNumber.trim().toUpperCase(),
        ownerName: truckOwnerName || existingMV.ownerName || driverName,
        ownerPhone: truckOwnerPhone || existingMV.ownerPhone || null,
        driverName,
        driverPhone: driverPhone || existingMV.driverPhone || null,
        brokerId: brokerId || existingMV.brokerId || null,
        brokerName: brokerName || existingMV.brokerName || null,
        brokerPhone: brokerPhone || existingMV.brokerPhone || null,
        tripCount: (Number(existingMV.tripCount) || 0) + 1,
        totalFreight: (Number(existingMV.totalFreight) || 0) + hiredFreight,
        totalAdvance: (Number(existingMV.totalAdvance) || 0) + hiredAdvance,
        lastChallanId: challanId,
        lastChallanNumber: challanNumber,
        lastRoute: `${origin} -> ${destination}`,
        lastDispatchDate: dispatchIso,
        trips: [
          {
            challanId,
            challanNumber,
            route: `${origin} -> ${destination}`,
            dispatchDate: dispatchIso,
            driverName,
            brokerName: brokerName || null,
            freight: hiredFreight,
            advance: hiredAdvance,
            balance: hiredFreight - hiredAdvance,
            status: 'IN_TRANSIT',
          },
          ...(Array.isArray(existingMV.trips) ? existingMV.trips.slice(0, 49) : []),
        ],
      };
      await writeCloudSetting(SETTING_KEYS.MARKET_VEHICLES, mMap);
    } else {
      // Sync Company Vehicle current location & active route
      const vMap = await readCloudSetting<Record<string, any>>(SETTING_KEYS.VEHICLE_META, {});
      const vKey = vehicleId || normalizePlateKey(truckNumber);
      vMap[vKey] = {
        ...(vMap[vKey] || {}),
        registrationNumber: truckNumber.trim().toUpperCase(),
        currentLocation: origin,
        currentRoute: `${origin} -> ${destination}`,
        lastChallanId: challanId,
        lastChallanNumber: challanNumber,
        operationalStatus: 'IN_TRANSIT',
        updatedAt: new Date().toISOString(),
      };
      await writeCloudSetting(SETTING_KEYS.VEHICLE_META, vMap);
    }

    const responsePayload = {
      success: true,
      message: `Challan ${challanNumber} dispatched successfully!`,
      challan: enrichedChallan,
      data: enrichedChallan,
    };

    if (idempotencyKey) {
      await recordIdempotencyResult(`challan:${idempotencyKey}`, responsePayload);
    }

    return NextResponse.json(responsePayload);
  } catch (error: any) {
    console.error('Error creating challan:', error);
    return NextResponse.json({ success: false, error: error.message || 'Internal server error' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const auth = await validateAdminPermission(request, 'challan');
    if (auth.errorResponse) return auth.errorResponse;

    const body = await request.json();
    const {
      id,
      status,
      arrivalDate,
      arrivalTime,
      arrivalReceiver,
      arrivalNotes,
      deliveryNotes,
      notes,
      checkpointCity,
      checkpointDate,
      checkpointTime,
      checkpointNotes,
      checkpointBy,
    } = body;

    if (!id) {
      return NextResponse.json({ success: false, error: 'Challan ID is required' }, { status: 400 });
    }

    const challanMetaMap = await readCloudSetting<Record<string, any>>(SETTING_KEYS.CHALLAN_META, {});
    const existingMeta =
      challanMetaMap[id] ||
      Object.values(challanMetaMap).find((m: any) => m && (m.id === id || m.challanNumber === id)) ||
      {};
    const metaKey = existingMeta.id || id;

    let originCity = existingMeta.origin || 'Karachi';
    let destCity = existingMeta.destination || 'Lahore';
    let truckNo = existingMeta.truckNumber || '';
    let vehId = existingMeta.vehicleId || '';

    const updateData: any = {};
    if (status) updateData.status = status;
    if (arrivalDate) updateData.arrivalDate = new Date(arrivalDate);
    if (arrivalTime) updateData.arrivalTime = arrivalTime;
    if (arrivalReceiver !== undefined) updateData.arrivalReceiver = arrivalReceiver;
    if (arrivalNotes !== undefined) updateData.arrivalNotes = arrivalNotes;
    if (deliveryNotes !== undefined) updateData.deliveryNotes = deliveryNotes;
    if (notes !== undefined) updateData.notes = notes;

    try {
      const existing = await prisma.challan.findFirst({
        where: { OR: [{ id }, { challanNumber: id }] },
      });
      if (existing) {
        originCity = existing.origin || originCity;
        destCity = existing.destination || destCity;
        truckNo = existing.truckNumber || truckNo;
        vehId = existing.vehicleId || vehId;
        await prisma.challan.update({ where: { id: existing.id }, data: updateData });
      }
    } catch {}

    let updatedCheckpoints = Array.isArray(existingMeta.checkpoints) ? [...existingMeta.checkpoints] : [];
    if (checkpointCity) {
      const now = new Date();
      updatedCheckpoints.push({
        id: `cp-${Date.now()}`,
        city: String(checkpointCity).trim(),
        date: checkpointDate || now.toISOString().split('T')[0],
        time: checkpointTime || now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
        notes: checkpointNotes || '',
        loggedBy: checkpointBy || auth.session.email || 'Operator',
        createdAt: now.toISOString(),
      });
    }

    const travel = calculateCheckpointTravelSummary(
      originCity,
      updatedCheckpoints,
      checkpointDate || new Date().toISOString().split('T')[0]
    );

    const nextMeta = {
      ...existingMeta,
      id: metaKey,
      ...updateData,
      checkpoints: updatedCheckpoints,
      totalDistanceKm: travel.totalDistanceKm,
      todayDistanceKm: travel.todayDistanceKm,
      legDistances: travel.legDistances,
      updatedAt: new Date().toISOString(),
    };
    challanMetaMap[metaKey] = nextMeta;
    await writeCloudSetting(SETTING_KEYS.CHALLAN_META, challanMetaMap);
    updateCentralRecord('challans', metaKey, nextMeta);

    // Sync Company Vehicle current location & route
    if ((checkpointCity || status) && (vehId || truckNo) && existingMeta.hiringMode !== 'MARKET_BROKER') {
      const vMap = await readCloudSetting<Record<string, any>>(SETTING_KEYS.VEHICLE_META, {});
      const vKey = vehId || normalizePlateKey(truckNo);
      const upperStatus = String(status || nextMeta.status || '').toUpperCase();
      vMap[vKey] = {
        ...(vMap[vKey] || {}),
        registrationNumber: truckNo || vMap[vKey]?.registrationNumber || vKey,
        currentLocation:
          checkpointCity ||
          (upperStatus === 'ARRIVED' || upperStatus === 'DELIVERED' ? destCity : vMap[vKey]?.currentLocation || originCity),
        currentRoute: `${originCity} -> ${destCity}`,
        operationalStatus: upperStatus === 'ARRIVED' || upperStatus === 'DELIVERED' ? 'AVAILABLE' : 'IN_TRANSIT',
        updatedAt: new Date().toISOString(),
      };
      await writeCloudSetting(SETTING_KEYS.VEHICLE_META, vMap);
    }

    if (isSupabaseConfigured) {
      try {
        const sbUpdate: any = {};
        if (status) sbUpdate.status = status;
        if (Object.keys(sbUpdate).length > 0) {
          const query = supabase.from('challans').update(sbUpdate);
          if (isValidUUID(id)) {
            await query.or(`id.eq.${id},challan_number.eq.${id}`);
          } else {
            await query.eq('challan_number', id);
          }
        }
      } catch (sbErr) {
        console.warn('Supabase challan PUT notice:', sbErr);
      }
    }

    return NextResponse.json({
      success: true,
      message: 'Challan updated successfully!',
      data: nextMeta,
    });
  } catch (error: any) {
    console.error('Error updating challan:', error);
    return NextResponse.json({ success: false, error: error.message || 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await validateAdminPermission(request, 'allow_delete');
    if (auth.errorResponse) return auth.errorResponse;

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ success: false, error: 'Challan ID is required' }, { status: 400 });
    }

    const challanMetaMap = await readCloudSetting<Record<string, any>>(SETTING_KEYS.CHALLAN_META, {});
    const existing =
      challanMetaMap[id] ||
      Object.values(challanMetaMap).find((m: any) => m && (m.id === id || m.challanNumber === id));
    const key = existing?.id || id;
    challanMetaMap[key] = { ...(existing || {}), id: key, isDeleted: true, deletedAt: new Date().toISOString() };
    await writeCloudSetting(SETTING_KEYS.CHALLAN_META, challanMetaMap);

    deleteCentralRecord('challans', id);

    try {
      await prisma.challan.deleteMany({ where: { OR: [{ id }, { challanNumber: id }] } });
    } catch {}

    if (isSupabaseConfigured) {
      try {
        const query = supabase.from('challans').delete();
        if (isValidUUID(id)) {
          await query.or(`id.eq.${id},challan_number.eq.${id}`);
        } else {
          await query.eq('challan_number', id);
        }
      } catch (sbErr) {
        console.warn('Supabase challan DELETE notice:', sbErr);
      }
    }

    return NextResponse.json({
      success: true,
      message: 'Challan deleted and bilties returned to available pool.',
    });
  } catch (error: any) {
    console.error('Error deleting challan:', error);
    return NextResponse.json({ success: false, error: error.message || 'Internal server error' }, { status: 500 });
  }
}
