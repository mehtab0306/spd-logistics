import crypto from 'node:crypto';
import { normalizeTxDateKey } from './cashbook-math';

export interface SafeDeleteVerifyResult {
  ok: boolean;
  status: number;
  missingConfig: boolean;
  error?: string;
}

/**
 * Constant-time server-side verification for the dedicated financial deletion password.
 * Reads ONLY from process.env.SAFE_DELETE_PASSWORD — never falls back to defaults or admin login passwords,
 * and never logs or echoes the configured or submitted secret.
 */
export function verifySafeDeletePassword(submittedPassword: unknown): SafeDeleteVerifyResult {
  const configuredSecret = String(process.env.SAFE_DELETE_PASSWORD || '').trim();
  if (!configuredSecret) {
    return {
      ok: false,
      status: 503,
      missingConfig: true,
      error:
        'Deletion authorization secret (SAFE_DELETE_PASSWORD) is not configured on the server. Permanent deletion is disabled until configured.',
    };
  }

  const candidate = typeof submittedPassword === 'string' ? submittedPassword.trim() : '';
  if (!candidate) {
    return {
      ok: false,
      status: 400,
      missingConfig: false,
      error: 'Deletion authorization password is required.',
    };
  }

  const expectedDigest = crypto.createHash('sha256').update(configuredSecret, 'utf8').digest();
  const candidateDigest = crypto.createHash('sha256').update(candidate, 'utf8').digest();
  const matched = crypto.timingSafeEqual(expectedDigest, candidateDigest);

  if (!matched) {
    return {
      ok: false,
      status: 403,
      missingConfig: false,
      error: 'Incorrect deletion authorization password. Permanent deletion rejected.',
    };
  }

  return {
    ok: true,
    status: 200,
    missingConfig: false,
  };
}

export interface DependencyCheckSources {
  cloudTxs?: any[];
  prismaCount?: number;
  driverLedger?: any[];
  vehicleAccounting?: Record<string, any>;
  challanMeta?: Record<string, any>;
  invoices?: any[];
}

export interface CashbookDependencyReport {
  directTransactionCount: number;
  prismaTransactionCount: number;
  linkedTransferCount: number;
  linkedSubLedgerCount: number;
  totalDependencies: number;
}

/**
 * Inspects every persistence bucket for transactions or linked financial references
 * pointing to `cashBookId` immediately prior to permanent deletion.
 */
export function inspectCashbookDependencies(
  cashBookId: string,
  sources: DependencyCheckSources
): CashbookDependencyReport {
  const targetId = String(cashBookId || '').trim();
  const allTxs = Array.isArray(sources.cloudTxs) ? sources.cloudTxs : [];

  let directTransactionCount = 0;
  let linkedTransferCount = 0;

  for (const t of allTxs) {
    if (!t || t.isDeleted) continue;
    const txBookId = String(t.cashBookId || '').trim();
    const targetBookId = String(t.targetCashBookId || '').trim();
    if (txBookId === targetId) {
      directTransactionCount++;
    } else if (targetBookId === targetId) {
      linkedTransferCount++;
    }
  }

  let linkedSubLedgerCount = 0;
  for (const entry of Array.isArray(sources.driverLedger) ? sources.driverLedger : []) {
    if (entry && String(entry.cashBookId || '').trim() === targetId) {
      linkedSubLedgerCount++;
    }
  }

  const vehAcc = sources.vehicleAccounting && typeof sources.vehicleAccounting === 'object' ? sources.vehicleAccounting : {};
  for (const key of Object.keys(vehAcc)) {
    const exps = Array.isArray(vehAcc[key]?.expenses) ? vehAcc[key].expenses : [];
    for (const e of exps) {
      if (e && String(e.cashBookId || '').trim() === targetId) {
        linkedSubLedgerCount++;
      }
    }
  }

  const chMeta = sources.challanMeta && typeof sources.challanMeta === 'object' ? sources.challanMeta : {};
  for (const key of Object.keys(chMeta)) {
    const exps = Array.isArray(chMeta[key]?.cashExpenses) ? chMeta[key].cashExpenses : [];
    for (const e of exps) {
      if (e && String(e.cashBookId || '').trim() === targetId) {
        linkedSubLedgerCount++;
      }
    }
  }

  for (const inv of Array.isArray(sources.invoices) ? sources.invoices : []) {
    const pmts = Array.isArray(inv?.payments) ? inv.payments : [];
    for (const p of pmts) {
      if (p && String(p.cashBookId || '').trim() === targetId) {
        linkedSubLedgerCount++;
      }
    }
  }

  const prismaTransactionCount = Math.max(0, Number(sources.prismaCount) || 0);
  const directMax = Math.max(directTransactionCount, prismaTransactionCount);
  const totalDependencies = directMax + linkedTransferCount + linkedSubLedgerCount;

  return {
    directTransactionCount: directMax,
    prismaTransactionCount,
    linkedTransferCount,
    linkedSubLedgerCount,
    totalDependencies,
  };
}

/**
 * Pure server-side safety guard determining whether permanent Cashbook deletion is allowed.
 * Enforces: permission -> active book existence -> deletion password -> zero transactions/dependencies -> no lock conflict.
 */
export function evaluateCashbookPermanentDelete(params: {
  hasDeletePermission: boolean;
  submittedPassword: unknown;
  bookExists: boolean;
  isAlreadyDeleted: boolean;
  isLocked: boolean;
  dependencies: CashbookDependencyReport;
  bookName?: string;
}): {
  allowed: boolean;
  status: number;
  hasTransactions?: boolean;
  transactionCount?: number;
  error?: string;
} {
  if (!params.hasDeletePermission) {
    return {
      allowed: false,
      status: 403,
      error: 'Forbidden: Missing permission (allow_delete) to permanently delete Cashbooks.',
    };
  }

  if (params.isAlreadyDeleted || !params.bookExists) {
    return {
      allowed: false,
      status: 404,
      error: 'Cashbook not found or already deleted.',
    };
  }

  if (params.isLocked) {
    return {
      allowed: false,
      status: 409,
      error: 'Another deletion or transaction operation is currently in progress for this Cashbook.',
    };
  }

  const passRes = verifySafeDeletePassword(params.submittedPassword);
  if (!passRes.ok) {
    return {
      allowed: false,
      status: passRes.status,
      error: passRes.error,
    };
  }

  // Immediately recheck before deletion: always block non-empty Cashbooks even with valid password
  if (params.dependencies.totalDependencies > 0) {
    const label = params.bookName ? `"${params.bookName}"` : 'this Cashbook';
    return {
      allowed: false,
      status: 409,
      hasTransactions: true,
      transactionCount: params.dependencies.totalDependencies,
      error: `Cannot permanently delete ${label} because it has ${params.dependencies.totalDependencies} recorded transaction(s) or linked ledger entries. Archive it instead to preserve complete audit history.`,
    };
  }

  return {
    allowed: true,
    status: 200,
  };
}

export function buildAuditTimestamp(now = new Date()): string {
  return normalizeTxDateKey(now) ? now.toISOString() : new Date().toISOString();
}
