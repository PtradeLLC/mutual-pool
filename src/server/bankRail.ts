// MutualPool's bank-payments rail, independent of the provider that moves the money.
//
// Money model (agreed 2026-11-27, carried over from the Dwolla build):
// - Weekly contributions are debited from each member's bank for that week's
//   recipient. MutualPool's fees (5% non-refundable reserve fee added to the
//   debit + 10% platform fee off the payout) are in src/lib/contributionFees.ts.
// - A contribution that fails is covered by MutualPool's reserve, so the
//   recipient still gets the full amount.
//
// How a provider actually does this (straight to the recipient, or through an
// FBO account and a payout after the debits clear) lives in its RailProvider.
// The provider is Astra (src/server/astraRail.ts), sandbox stage, pending
// Astra's written confirmation of the member-to-member flow.
//
// Off unless a provider is registered and configured; in production it also
// needs BANK_RAIL_ENABLED=true, so adding keys alone never switches the live app.

import crypto from 'crypto';
import type { User, RailTransfer, RailTransferStatus } from '../types';
import { contributionAmounts, type ContributionAmounts } from '../lib/contributionFees';

export interface TransferRefs {
  podId: string;
  cycleWeek: number;
}

export interface TransferResult {
  status: RailTransferStatus;
  failureCode?: string;
  failureReason?: string;
}

export interface ContributionStarted {
  providerRef: string;
  /** What was actually debited, when it differs from amounts.debitUsd. */
  debitedUsd?: number;
  /** False when the provider could not take MutualPool's fees on this transfer. */
  feesCollected?: boolean;
}

/** What a payments provider (e.g. Astra) has to do for the weekly pod cycle. */
export interface RailProvider {
  /** Stored on every transfer, e.g. 'astra'. */
  id: string;
  /** Keys and settings present. */
  configured(): boolean;
  environment(): 'sandbox' | 'production';
  /** Verified, bank linked and debits authorized. */
  canContribute(user: User): boolean;
  /** Able to receive a payout. */
  canReceive(user: User): boolean;
  /**
   * Starts one member's weekly contribution for the recipient: debit
   * amounts.debitUsd from the payer; the recipient ends up with
   * amounts.recipientNetUsd and MutualPool with amounts.mutualPoolUsd.
   * Must be idempotent on idempotencyKey.
   */
  startContribution(input: { payer: User; recipient: User; amounts: ContributionAmounts; refs: TransferRefs; idempotencyKey: string }): Promise<ContributionStarted>;
  /** Pays the recipient amountUsd from MutualPool's reserve. Idempotent on idempotencyKey. */
  startReserveCover(input: { recipient: User; amountUsd: number; refs: TransferRefs; idempotencyKey: string }): Promise<{ providerRef: string }>;
  /** Current state of one of its transfers (fallback when a webhook was missed). */
  getTransfer(transfer: RailTransfer): Promise<TransferResult>;
}

let provider: RailProvider | null = null;
/** Registers the provider that moves the money (null removes it). */
export function setRailProvider(p: RailProvider | null): void { provider = p; }

export function railEnabled(): boolean {
  if (!provider || !provider.configured()) return false;
  if (process.env.NODE_ENV === 'production') return process.env.BANK_RAIL_ENABLED === 'true';
  return true;
}

export function railStatus() {
  return { enabled: railEnabled(), provider: provider?.id || null, env: provider?.environment() || null };
}

// --- State (persisted by server.ts through registerCollection) -------------------
let transfers: RailTransfer[] = [];

export const railCollections = {
  transfers: { get: () => transfers, set: (docs: RailTransfer[]) => { transfers = docs; } },
};

export interface RailDeps {
  users: () => User[];
  /** Called after any change to transfers. */
  persist: () => void;
  audit: (userId: string, userName: string, action: string, message: string, meta?: Record<string, unknown>) => void;
  /** A contribution failed (e.g. an ACH return): cover the recipient from the reserve, mark the payer. */
  onContributionFailed?: (record: RailTransfer) => void | Promise<void>;
}

let deps: RailDeps | null = null;
export function initRail(d: RailDeps): void { deps = d; }
function need(): RailDeps {
  if (!deps) throw new Error('bankRail not initialised');
  return deps;
}
function active(): RailProvider {
  if (!provider || !railEnabled()) throw new RailError(503, 'BANK_PAYMENTS_OFF', 'Bank payments are not available yet.');
  return provider;
}

export class RailError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const nowIso = () => new Date().toISOString();
const newId = () => `rxfer_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
const isLive = (t: RailTransfer) => t.status !== 'failed' && t.status !== 'cancelled';

// --- Readiness -----------------------------------------------------------------------
export function canContribute(user: User): boolean {
  return Boolean(provider && railEnabled() && provider.canContribute(user));
}

export function canReceive(user: User): boolean {
  return Boolean(provider && railEnabled() && provider.canReceive(user));
}

/** Ready to create or join a pod on bank payments: can pay and receive. */
export function paymentsReady(user?: User | null): boolean {
  return Boolean(user && canContribute(user) && canReceive(user));
}

// --- Transfers ---------------------------------------------------------------------
/**
 * One member's weekly contribution to the week's recipient. Idempotent per
 * pod, week and payer, so a retried job never debits twice.
 */
export async function createContribution(payer: User, recipient: User, depositUsd: number, refs: TransferRefs): Promise<RailTransfer> {
  const d = need();
  const p = active();
  if (payer.id === recipient.id) throw new RailError(400, 'SAME_MEMBER', 'The recipient does not pay themselves.');
  if (!p.canContribute(payer)) throw new RailError(400, 'PAYER_NOT_READY', `${payer.displayName} has no verified bank with an active debit authorization.`);
  if (!p.canReceive(recipient)) throw new RailError(400, 'RECIPIENT_NOT_READY', `${recipient.displayName} cannot receive payouts yet.`);
  const mine = transfers.filter(t => t.kind === 'CONTRIBUTION' && t.podId === refs.podId && t.cycleWeek === refs.cycleWeek && t.payerUserId === payer.id);
  const existing = mine.find(isLive);
  if (existing) return existing;
  const amounts = contributionAmounts(depositUsd);
  const started = await p.startContribution({
    payer, recipient, amounts, refs,
    idempotencyKey: `mp-contrib-${refs.podId}-w${refs.cycleWeek}-${payer.id}-a${mine.length}`,
  });
  const feesCollected = started.feesCollected !== false;
  const record: RailTransfer = {
    id: newId(),
    provider: p.id,
    providerRef: started.providerRef,
    kind: 'CONTRIBUTION',
    status: 'pending',
    amountUsd: started.debitedUsd ?? amounts.debitUsd,
    reserveFeeUsd: feesCollected ? amounts.reserveFeeUsd : 0,
    platformFeeUsd: feesCollected ? amounts.platformFeeUsd : 0,
    payerUserId: payer.id,
    recipientUserId: recipient.id,
    podId: refs.podId,
    cycleWeek: refs.cycleWeek,
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
  transfers.unshift(record);
  d.audit(payer.id, payer.displayName, 'BANK_CONTRIBUTION_STARTED', feesCollected
    ? `Week ${refs.cycleWeek} contribution of $${amounts.depositUsd.toFixed(2)} (+$${amounts.reserveFeeUsd.toFixed(2)} reserve fee) started to ${recipient.displayName}.`
    : `Week ${refs.cycleWeek} contribution of $${record.amountUsd.toFixed(2)} started to ${recipient.displayName} (MutualPool fees not collected on this transfer).`,
    { podId: refs.podId, transferId: record.id, feesCollected });
  d.persist();
  return record;
}

export interface CoverInput {
  recipient: User;
  payerUserId: string;
  podId: string;
  cycleWeek: number;
  depositUsd: number;
  /** The failed contribution, when one was created. */
  failed?: RailTransfer;
}

/**
 * A member's contribution failed or couldn't start: MutualPool's reserve
 * (funded by the 5% reserve fees) pays the recipient what they would have
 * received. Idempotent per pod, week and payer.
 */
export async function coverWithReserve(input: CoverInput): Promise<RailTransfer> {
  const d = need();
  const p = active();
  const { recipient, payerUserId, podId, cycleWeek } = input;
  const existing = transfers.find(t => t.kind === 'RESERVE_COVER' && t.podId === podId && t.cycleWeek === cycleWeek && t.payerUserId === payerUserId && isLive(t));
  if (existing) return existing;
  if (!p.canReceive(recipient)) throw new RailError(400, 'RECIPIENT_NOT_READY', `${recipient.displayName} cannot receive payouts.`);
  const { recipientNetUsd: net } = contributionAmounts(input.depositUsd);
  const { providerRef } = await p.startReserveCover({
    recipient, amountUsd: net, refs: { podId, cycleWeek },
    idempotencyKey: `mp-cover-${podId}-w${cycleWeek}-${payerUserId}`,
  });
  const record: RailTransfer = {
    id: newId(), provider: p.id, providerRef, kind: 'RESERVE_COVER', status: 'pending',
    amountUsd: net, reserveFeeUsd: 0, platformFeeUsd: 0,
    recipientUserId: recipient.id, payerUserId, podId, cycleWeek,
    coversTransferId: input.failed?.id, createdAt: nowIso(), updatedAt: nowIso(),
  };
  transfers.unshift(record);
  if (input.failed) {
    input.failed.coveredByTransferId = record.id;
    input.failed.updatedAt = nowIso();
  }
  d.audit(recipient.id, recipient.displayName, 'BANK_RESERVE_COVER', `MutualPool's reserve paid $${net.toFixed(2)} for a missed week ${cycleWeek} contribution.`, { podId, transferId: record.id, payerUserId });
  d.persist();
  return record;
}

/** Transfers for a pod (newest first). */
export function podTransfers(podId: string): RailTransfer[] {
  return transfers.filter(t => t.podId === podId);
}

// --- Status updates (provider webhooks and the reconcile job) -------------------
async function notifyFailed(record: RailTransfer): Promise<void> {
  const d = need();
  if (record.kind !== 'CONTRIBUTION' || record.status !== 'failed' || !d.onContributionFailed) return;
  try {
    await d.onContributionFailed(record);
  } catch (err) {
    console.error('[bank rail] handling a failed contribution:', err);
  }
}

/**
 * Applies a status the provider reported for one of its transfers (from a
 * webhook or a poll). Repeats are ignored. Returns false when nothing changed.
 */
export async function applyTransferResult(providerId: string, providerRef: string, result: TransferResult): Promise<boolean> {
  const d = need();
  const record = transfers.find(t => t.provider === providerId && t.providerRef === providerRef);
  if (!record || record.status === result.status) return false;
  record.status = result.status;
  if (result.failureCode) record.failureCode = result.failureCode;
  if (result.failureReason) record.failureReason = result.failureReason;
  record.updatedAt = nowIso();
  const who = d.users().find(u => u.id === (record.payerUserId || record.recipientUserId));
  d.audit(who?.id || 'SYSTEM', who?.displayName || 'Bank payments', 'BANK_TRANSFER_' + result.status.toUpperCase(), `${record.kind === 'CONTRIBUTION' ? `Week ${record.cycleWeek} contribution` : `Week ${record.cycleWeek} reserve cover`} ${result.status}${record.failureCode ? ` (${record.failureCode})` : ''}.`, { transferId: record.id, podId: record.podId });
  await notifyFailed(record);
  d.persist();
  return true;
}

/** Polls the provider for transfers still pending (fallback for missed webhooks). */
export async function reconcilePendingTransfers(limit = 50): Promise<{ checked: number; changed: number }> {
  const p = active();
  let checked = 0;
  let changed = 0;
  for (const record of transfers.filter(t => t.status === 'pending' && t.provider === p.id).slice(0, limit)) {
    checked += 1;
    try {
      if (await applyTransferResult(p.id, record.providerRef, await p.getTransfer(record))) changed += 1;
    } catch {
      // try again on the next run
    }
  }
  return { checked, changed };
}

/** Admin summary. */
export function railReport() {
  return {
    ...railStatus(),
    transfers: {
      pending: transfers.filter(t => t.status === 'pending').length,
      failed: transfers.filter(t => t.status === 'failed').slice(0, 50),
      recent: transfers.slice(0, 50),
    },
  };
}
