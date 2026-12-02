/**
 * SPD Logistics — Authoritative Financial Math, Tax Ordering, Cargo Summary & Highway Distance Helpers
 * Single source of truth used across Bilty Booking, Invoices, Dashboard, Ledgers, and Reports.
 */

export interface ConsignmentFinancialInput {
  baseFreight?: number | string | null;
  freight?: number | string | null;
  freightCharges?: number | string | null;
  additionalCharges?: number | string | null;
  additionalChargesBreakdown?: Record<string, number | string | null | undefined> | null;
  labourCharges?: number | string | null;
  godownCharges?: number | string | null;
  loadingCharges?: number | string | null;
  unloadingCharges?: number | string | null;
  packingCharges?: number | string | null;
  localDelivery?: number | string | null;
  otherCharges?: number | string | null;
  discount?: number | string | null;
  salesTaxEnabled?: boolean;
  salesTaxRate?: number | string | null;
  incomeTaxEnabled?: boolean;
  incomeTaxRate?: number | string | null;
  paidAmount?: number | string | null;
  advancePaid?: number | string | null;
}

export interface ConsignmentFinancialResult {
  baseFreight: number;
  freightCharges: number;
  labourCharges: number;
  godownCharges: number;
  otherCharges: number;
  additionalCharges: number;
  additionalChargesTotal: number;
  discount: number;
  subTotalExclTax: number; // Operating freight amount before tax (bold)
  subTotal: number;
  salesTaxRate: number;
  salesTaxAmount: number;
  afterSalesTax: number; // subTotalExclTax + salesTaxAmount
  incomeTaxRate: number;
  incomeTaxAmount: number; // Calculated AFTER sales tax (on afterSalesTax)
  grandTotal: number;
  totalAmount: number;
  paidAmount: number;
  remainingBalance: number;
}

function toNum(val: number | string | null | undefined, fallback = 0): number {
  if (val === null || val === undefined || val === '') return fallback;
  const n = typeof val === 'number' ? val : parseFloat(String(val));
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Computes freight, taxes (Sales Tax first, then Income Tax after Sales Tax), and grand total.
 * Operating revenue excludes collected taxes.
 */
export function calculateConsignmentFinancials(
  input: ConsignmentFinancialInput
): ConsignmentFinancialResult {
  const baseFreight = Math.max(0, toNum(input.baseFreight ?? input.freight ?? input.freightCharges, 0));
  const bd = input.additionalChargesBreakdown || {};
  const labourCharges = Math.max(0, toNum(input.labourCharges ?? bd.labour, 0));
  const godownCharges = Math.max(0, toNum(input.godownCharges ?? bd.godownStorage, 0));
  const loadingCharges = Math.max(0, toNum(input.loadingCharges ?? bd.lifterCrane, 0));
  const unloadingCharges = Math.max(0, toNum(input.unloadingCharges ?? bd.pickupLocal, 0));
  const packingCharges = Math.max(0, toNum(input.packingCharges, 0));
  const localDelivery = Math.max(0, toNum(input.localDelivery ?? bd.deliveryLocal, 0));
  const otherCharges = Math.max(0, toNum(input.otherCharges ?? bd.other, 0));

  const itemizedAdditional =
    labourCharges + godownCharges + loadingCharges + unloadingCharges + packingCharges + localDelivery + otherCharges;
  const additionalCharges =
    input.additionalCharges !== undefined && input.additionalCharges !== null && input.additionalCharges !== ''
      ? Math.max(0, toNum(input.additionalCharges, 0))
      : itemizedAdditional;

  const discount = Math.max(0, toNum(input.discount, 0));

  const subTotalExclTax = Math.max(0, baseFreight + additionalCharges - discount);

  const rawSalesRate = Math.max(0, toNum(input.salesTaxRate, 0));
  const salesEnabled = input.salesTaxEnabled !== undefined ? input.salesTaxEnabled : rawSalesRate > 0;
  const salesTaxRate = salesEnabled ? rawSalesRate : 0;
  const salesTaxAmount = salesEnabled && salesTaxRate > 0
    ? Math.round(subTotalExclTax * (salesTaxRate / 100))
    : 0;

  const afterSalesTax = subTotalExclTax + salesTaxAmount;

  // PDF Requirement (Page 5): "Jo income calculation ha wo sales tax ka baad calculate ho"
  const rawIncomeRate = Math.max(0, toNum(input.incomeTaxRate, 0));
  const incomeEnabled = input.incomeTaxEnabled !== undefined ? input.incomeTaxEnabled : rawIncomeRate > 0;
  const incomeTaxRate = incomeEnabled ? rawIncomeRate : 0;
  const incomeTaxAmount = incomeEnabled && incomeTaxRate > 0
    ? Math.round(afterSalesTax * (incomeTaxRate / 100))
    : 0;

  const grandTotal = afterSalesTax + incomeTaxAmount;
  const paidAmount = Math.max(0, toNum(input.paidAmount ?? input.advancePaid, 0));
  const remainingBalance = Math.max(0, grandTotal - paidAmount);

  return {
    baseFreight,
    freightCharges: baseFreight,
    labourCharges,
    godownCharges,
    otherCharges,
    additionalCharges,
    additionalChargesTotal: additionalCharges,
    discount,
    subTotalExclTax,
    subTotal: subTotalExclTax,
    salesTaxRate,
    salesTaxAmount,
    afterSalesTax,
    incomeTaxRate,
    incomeTaxAmount,
    grandTotal,
    totalAmount: grandTotal,
    paidAmount,
    remainingBalance,
  };
}

/**
 * Formats actual cargo items with individual quantities (e.g., "Pipes (12), Cartons (5)").
 * Never returns generic "Commercial Cargo" when actual items or itemDescription exist.
 */
export function formatActualCargoItems(bilty: any): {
  summary: string;
  lines: Array<{ detail: string; quantity: number; weight: number; volume: number }>;
  totalPackages: number;
  totalWeight: number;
  totalCbm: number;
} {
  const rawItems = Array.isArray(bilty?.items) ? bilty.items : [];
  const validLines: Array<{ detail: string; quantity: number; weight: number; volume: number }> = [];

  for (const item of rawItems) {
    if (!item) continue;
    const detail = String(item.detail || item.description || item.itemDetail || '').trim();
    const qty = toNum(item.quantity ?? item.packages, 1);
    const weight = toNum(item.weight, 0);
    const volume = toNum(item.volume ?? item.cbm, 0);
    if (detail) {
      validLines.push({ detail, quantity: qty || 1, weight, volume });
    }
  }

  if (validLines.length > 0) {
    const summary = validLines
      .map((l) => `${l.detail} (${l.quantity})`)
      .join(', ');
    const totalPackages = validLines.reduce((s, l) => s + l.quantity, 0);
    const totalWeight = validLines.reduce((s, l) => s + l.weight, 0) || toNum(bilty?.weight ?? bilty?.actual_weight, 0);
    const totalCbm = validLines.reduce((s, l) => s + l.volume, 0) || toNum(bilty?.cpm ?? bilty?.cbm, 0);
    return { summary, lines: validLines, totalPackages, totalWeight, totalCbm };
  }

  const rawDesc = String(
    bilty?.itemDescription ||
      bilty?.item_description ||
      bilty?.packageDetails ||
      bilty?.cargoDetails ||
      bilty?.cargo_details ||
      ''
  ).trim();
  const isGeneric =
    !rawDesc ||
    rawDesc.toLowerCase() === 'commercial cargo' ||
    rawDesc.toLowerCase() === 'general commercial cargo' ||
    rawDesc.toLowerCase() === 'general cargo';

  const totalPackages = toNum(bilty?.packagesCount ?? bilty?.total_packages ?? bilty?.quantity, 1) || 1;
  const totalWeight = toNum(bilty?.weight ?? bilty?.actual_weight ?? bilty?.charged_weight, 0);
  const totalCbm = toNum(bilty?.cpm ?? bilty?.cbm, 0);

  if (!isGeneric) {
    return {
      summary: `${rawDesc} (${totalPackages})`,
      lines: [{ detail: rawDesc, quantity: totalPackages, weight: totalWeight, volume: totalCbm }],
      totalPackages,
      totalWeight,
      totalCbm,
    };
  }

  return {
    summary: `Goods (${totalPackages} Pkgs)`,
    lines: [{ detail: rawDesc || 'Goods', quantity: totalPackages, weight: totalWeight, volume: totalCbm }],
    totalPackages,
    totalWeight,
    totalCbm,
  };
}

/**
 * Verified Pakistan National Highway / Motorway Corridor Distances (km from Karachi along M-9 / N-5 / M-5 / M-2 / M-1).
 * Used exclusively for manual checkpoint distance estimation; never fabricates GPS coordinates.
 */
const KARACHI_CORRIDOR_KM: Record<string, number> = {
  karachi: 0,
  portqasim: 35,
  hub: 30,
  nooriabad: 95,
  jamshoro: 150,
  hyderabad: 163,
  matiari: 195,
  nawabshah: 265,
  moro: 315,
  khairpur: 420,
  sukkur: 472,
  rohri: 478,
  panuakil: 515,
  ghotki: 540,
  ubauro: 575,
  sadiqabad: 605,
  rahimyarkhan: 635,
  khanpur: 685,
  ahmedpur: 755,
  bahawalpur: 810,
  lodhran: 830,
  multan: 905,
  khanewal: 960,
  mianchannu: 1005,
  chichawatni: 1045,
  sahiwal: 1085,
  okara: 1125,
  pattoki: 1175,
  faisalabad: 1135,
  jhang: 1045,
  sargodha: 1210,
  sheikhupura: 1245,
  lahore: 1260,
  muridke: 1290,
  kamoke: 1305,
  gujranwala: 1330,
  wazirabad: 1365,
  sialkot: 1390,
  gujrat: 1380,
  lalamusa: 1405,
  kharian: 1420,
  jhelum: 1450,
  sohawa: 1490,
  gujarkhan: 1520,
  rawalpindi: 1565,
  islamabad: 1580,
  attock: 1655,
  nowshera: 1705,
  peshawar: 1745,
  mardan: 1730,
  abbottabad: 1690,
  quetta: 685,
  gwadar: 625,
};

function resolveCorridorKm(cityName?: string | null): number | null {
  if (!cityName) return null;
  const clean = cityName.toLowerCase().replace(/[^a-z]/g, '');
  if (!clean) return null;
  if (KARACHI_CORRIDOR_KM[clean] !== undefined) return KARACHI_CORRIDOR_KM[clean];
  for (const [key, val] of Object.entries(KARACHI_CORRIDOR_KM)) {
    if (clean.includes(key) || key.includes(clean)) {
      return val;
    }
  }
  return null;
}

export function estimateCityPairDistanceKm(fromCity?: string | null, toCity?: string | null): number | null {
  const a = resolveCorridorKm(fromCity);
  const b = resolveCorridorKm(toCity);
  if (a === null || b === null) return null;
  return Math.abs(b - a);
}

/**
 * Calculates cumulative and daily highway distance from chronological manual checkpoints.
 */
export function calculateCheckpointTravelSummary(
  origin: string,
  checkpoints: Array<{ location: string; timestamp?: string }>,
  targetDateStr?: string
): {
  totalDistanceKm: number | null;
  todayDistanceKm: number | null;
  legDistances: Array<{ from: string; to: string; km: number | null; date: string }>;
} {
  if (!Array.isArray(checkpoints) || checkpoints.length === 0) {
    return { totalDistanceKm: 0, todayDistanceKm: 0, legDistances: [] };
  }

  // Sort chronologically (oldest first)
  const chronological = [...checkpoints].sort(
    (a, b) => new Date(a.timestamp || 0).getTime() - new Date(b.timestamp || 0).getTime()
  );

  const todayPrefix = (targetDateStr || new Date().toISOString()).slice(0, 10);
  let totalKm = 0;
  let hasKnownLeg = false;
  let todayKm = 0;
  let prevLoc = origin || chronological[0]?.location || '';
  const legDistances: Array<{ from: string; to: string; km: number | null; date: string }> = [];

  for (const cp of chronological) {
    const loc = (cp.location || '').trim();
    if (!loc) continue;
    const km = estimateCityPairDistanceKm(prevLoc, loc);
    const cpDate = (cp.timestamp || new Date().toISOString()).slice(0, 10);
    if (km !== null) {
      hasKnownLeg = true;
      totalKm += km;
      if (cpDate === todayPrefix) {
        todayKm += km;
      }
    }
    legDistances.push({ from: prevLoc, to: loc, km, date: cpDate });
    prevLoc = loc;
  }

  return {
    totalDistanceKm: hasKnownLeg ? totalKm : null,
    todayDistanceKm: hasKnownLeg ? todayKm : null,
    legDistances,
  };
}

/**
 * Client-side image compression helper (prevents multi-MB Netlify function payload crashes / Safari "Load failed").
 */
export async function compressImageFile(
  file: File,
  maxDim = 1280,
  quality = 0.78
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined') {
      reject(new Error('Image compression requires browser context'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => {
        if (typeof reader.result === 'string') resolve(reader.result);
        else reject(new Error('Invalid image file'));
      };
      img.onload = () => {
        try {
          let w = img.width;
          let h = img.height;
          if (w > maxDim || h > maxDim) {
            if (w >= h) {
              h = Math.round((h * maxDim) / w);
              w = maxDim;
            } else {
              w = Math.round((w * maxDim) / h);
              h = maxDim;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(typeof reader.result === 'string' ? reader.result : '');
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          const compressed = canvas.toDataURL('image/jpeg', quality);
          resolve(compressed);
        } catch {
          resolve(typeof reader.result === 'string' ? reader.result : '');
        }
      };
      img.src = typeof reader.result === 'string' ? reader.result : '';
    };
    reader.readAsDataURL(file);
  });
}
