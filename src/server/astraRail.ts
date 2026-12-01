// Astra as the bank-payments provider (src/server/bankRail.ts). SANDBOX STAGE.
//
// How members connect: MutualPool sends the member to Astra's hosted sign-in
// (phone code, identity check, bank connection). Astra redirects back to
// /api/payments/astra/callback with a code, which is exchanged for the
// member's tokens. Every money call is then made as that member.
//
// Pending Astra's written answers (see the banking memo), so deliberately NOT
// done yet:
// - MutualPool's fees: a member-to-member routine pays one destination, so the
//   recipient gets the net amount and the fees are recorded as not collected.
// - Reserve cover: paying a recipient from MutualPool's FBO needs Astra to
//   enable FBO payouts; until then a missed week is logged, not covered.
// - Member-to-member ("P2P") routines themselves need Astra to enable them.
//
// Tokens are encrypted with ASTRA_TOKEN_ENCRYPTION_KEY (32 bytes, base64).
// Outside production a fixed development key is used; production without the
// key leaves the provider off.

import crypto from 'crypto';
import type { User, AstraMemberState, RailTransfer } from '../types';
import * as astra from '../services/astra';
import { encryptTaxId as seal, decryptTaxId as unseal } from './taxIdCrypto';
import { RailError, applyTransferResult, type RailProvider, type TransferResult } from './bankRail';

type Env = Record<string, string | undefined>;

const DEV_KEY = crypto.createHash('sha256').update('mutualpool-dev-only-astra-token-key').digest();

export function tokenKey(env: Env = process.env): Buffer | null {
  const raw = env.ASTRA_TOKEN_ENCRYPTION_KEY;
  if (raw) {
    const key = Buffer.from(raw, 'base64');
    if (key.length !== 32) throw new Error('ASTRA_TOKEN_ENCRYPTION_KEY must be 32 bytes, base64-encoded.');
    return key;
  }
  return env.NODE_ENV === 'production' ? null : DEV_KEY;
}

export interface AstraDeps {
  users: () => User[];
  persist: () => void;
  audit: (userId: string, userName: string, action: string, message: string, meta?: Record<string, unknown>) => void;
}
let deps: AstraDeps | null = null;
export function initAstra(d: AstraDeps): void { deps = d; }
function need(): AstraDeps {
  if (!deps) throw new Error('astraRail not initialised');
  return deps;
}

const nowIso = () => new Date().toISOString();
const REFRESH_TTL_MS = 10 * 24 * 3600 * 1000; // Astra: refresh tokens last 10 days
const EARLY_MS = 5 * 60 * 1000;

export function redirectUri(appUrl: string): string {
  return `${appUrl.replace(/\/+$/, '')}/api/payments/astra/callback`;
}

// --- OAuth state (identifies the member on the way back from Astra) -------------
const STATE_TTL_MS = 15 * 60 * 1000;
function stateKey(env: Env = process.env): Buffer {
  return crypto.createHash('sha256').update(`astra-oauth-state:${env.ASTRA_API_SECRET || ''}`).digest();
}

export function signState(userId: string, now = Date.now(), env: Env = process.env): string {
  const body = Buffer.from(JSON.stringify({ u: userId, e: now + STATE_TTL_MS, n: crypto.randomBytes(8).toString('hex') })).toString('base64url');
  const sig = crypto.createHmac('sha256', stateKey(env)).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifyState(state: string, now = Date.now(), env: Env = process.env): string | null {
  const [body, sig] = String(state || '').split('.');
  if (!body || !sig) return null;
  const expected = crypto.createHmac('sha256', stateKey(env)).update(body).digest('base64url');
  if (expected.length !== sig.length || !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(sig))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    return typeof parsed.u === 'string' && parsed.e > now ? parsed.u : null;
  } catch {
    return null;
  }
}

// --- Connecting a member ------------------------------------------------------------
/** Astra's sign-in URL for the member. `phone` (10 US digits) pre-fills their number. */
export function connectUrl(user: User, appUrl: string, phone?: string): string {
  const digits = String(phone || '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
  return astra.authorizeUrl({ redirectUri: redirectUri(appUrl), state: signState(user.id), phone: /^\d{10}$/.test(digits) ? digits : undefined });
}

function storeTokens(state: Partial<AstraMemberState>, tokens: astra.TokenSet, key: Buffer): void {
  const now = Date.now();
  state.accessTokenEnc = seal(tokens.access_token, key);
  state.accessTokenExpiresAt = new Date(now + (Number(tokens.expires_in) || 7200) * 1000).toISOString();
  state.refreshTokenEnc = seal(tokens.refresh_token, key);
  state.refreshTokenExpiresAt = new Date(now + REFRESH_TTL_MS).toISOString();
}

async function loadProfile(state: AstraMemberState, accessToken: string): Promise<void> {
  const u = await astra.getUser(accessToken);
  state.astraUserId = String(u.id);
  state.status = u.status;
  const accounts = await astra.listAccounts(accessToken);
  const usable = accounts.find(a => a.status === 'approved' && !a.removed && a.connection_status !== 'error');
  state.accountId = usable?.id;
  state.bankName = usable ? (usable.institution_name || usable.official_name || usable.name) : undefined;
  state.bankMask = usable?.mask;
}

/** Finishes Astra's redirect: exchanges the code and records the connection. */
export async function completeConnect(code: string, state: string, appUrl: string): Promise<User> {
  const d = need();
  const key = tokenKey();
  if (!key) throw new RailError(503, 'ASTRA_NOT_CONFIGURED', 'Bank payments are not available yet.');
  const userId = verifyState(state);
  if (!userId) throw new RailError(400, 'BAD_STATE', 'That link expired. Please start bank setup again.');
  const user = d.users().find(u => u.id === userId);
  if (!user) throw new RailError(404, 'USER_NOT_FOUND', 'Account not found.');
  const tokens = await astra.exchangeCode(code, redirectUri(appUrl));
  const next = { connectedAt: user.astra?.connectedAt || nowIso() } as AstraMemberState;
  storeTokens(next, tokens, key);
  await loadProfile(next, tokens.access_token);
  next.updatedAt = nowIso();
  user.astra = next;
  d.audit(user.id, user.displayName, 'ASTRA_CONNECTED', `Bank payments connected through Astra (status: ${next.status}${next.bankName ? `, bank: ${next.bankName}` : ', no usable bank yet'}).`, { status: next.status });
  d.persist();
  return user;
}

/** A valid access token for the member, refreshing it when it's about to expire. */
export async function accessTokenFor(user: User, force = false): Promise<string> {
  const key = tokenKey();
  const s = user.astra;
  if (!key || !s) throw new RailError(400, 'NOT_CONNECTED', `${user.displayName} has not connected bank payments.`);
  if (!force && Date.parse(s.accessTokenExpiresAt) - EARLY_MS > Date.now()) return unseal(s.accessTokenEnc, key);
  if (Date.parse(s.refreshTokenExpiresAt) <= Date.now()) throw new RailError(401, 'RECONNECT_REQUIRED', `${user.displayName} needs to reconnect bank payments.`);
  const tokens = await astra.refreshTokens(unseal(s.refreshTokenEnc, key), redirectUri(process.env.APP_URL || 'https://themutualpool.com'));
  storeTokens(s, tokens, key);
  s.updatedAt = nowIso();
  need().persist();
  return tokens.access_token;
}

/** Re-reads the member's Astra status and bank. */
export async function refreshMember(user: User): Promise<AstraMemberState> {
  if (!user.astra) throw new RailError(400, 'NOT_CONNECTED', 'Connect bank payments first.');
  await loadProfile(user.astra, await accessTokenFor(user));
  user.astra.updatedAt = nowIso();
  need().persist();
  return user.astra;
}

/** Weekly job: keeps every member's refresh token alive (they last 10 days). */
export async function refreshAllTokens(): Promise<{ refreshed: number; failed: number }> {
  let refreshed = 0;
  let failed = 0;
  for (const user of need().users().filter(u => u?.astra && Date.parse(u.astra.refreshTokenExpiresAt) > Date.now())) {
    try { await accessTokenFor(user, true); refreshed += 1; } catch { failed += 1; }
  }
  return { refreshed, failed };
}

// --- Provider ------------------------------------------------------------------------
const connected = (user: User) => {
  const s = user.astra;
  return Boolean(s && s.status === 'approved' && s.accountId && Date.parse(s.refreshTokenExpiresAt) > Date.now());
};

function mapTransfer(status: string | undefined, failureReason?: string | null): TransferResult {
  if (status === 'processed' || status === 'completed') return { status: 'processed' };
  if (status === 'failed') return { status: 'failed', failureReason: failureReason || undefined };
  if (status === 'cancelled' || status === 'canceled') return { status: 'cancelled' };
  return { status: 'pending' };
}

export const astraProvider: RailProvider = {
  id: 'astra',
  configured: () => astra.astraConfigured() && tokenKey() !== null,
  environment: () => astra.astraEnv(),
  canContribute: connected,
  canReceive: connected,

  async startContribution({ payer, recipient, amounts, refs, idempotencyKey }) {
    const token = await accessTokenFor(payer);
    // Fees pending Astra: send the recipient their net amount only.
    const routine = await astra.createOneTimeRoutine(token, {
      name: `MutualPool week ${refs.cycleWeek} contribution`,
      sourceId: payer.astra!.accountId!,
      destinationId: recipient.astra!.accountId!,
      destinationUserId: recipient.astra!.astraUserId,
      amountUsd: amounts.recipientNetUsd,
      correlationId: `mp-${refs.podId}-w${refs.cycleWeek}`,
      idempotencyKey,
    }).catch(err => { throw asRailError(err); });
    return { providerRef: routine.id, debitedUsd: amounts.recipientNetUsd, feesCollected: false };
  },

  async startReserveCover() {
    throw new RailError(501, 'RESERVE_COVER_UNAVAILABLE', 'Paying recipients from MutualPool’s reserve is not set up with Astra yet.');
  },

  async getTransfer(t: RailTransfer) {
    const payer = need().users().find(u => u.id === t.payerUserId);
    if (!payer) return { status: 'pending' };
    const token = await accessTokenFor(payer);
    const transfers = await astra.listRoutineTransfers(token, t.providerRef);
    if (transfers.length) return mapTransfer(transfers[0].status, transfers[0].failure_reason);
    const routine = await astra.getRoutine(token, t.providerRef);
    return mapTransfer(routine.status);
  },
};

export function asRailError(err: unknown): RailError | unknown {
  if (err instanceof astra.AstraError) {
    return new RailError(err.status >= 400 && err.status < 500 ? 400 : 502, 'ASTRA_' + err.code.toUpperCase().replace(/[^A-Z0-9]+/g, '_'), err.message);
  }
  return err;
}

// --- Webhooks ----------------------------------------------------------------------------
/** transfer_created / transfer_updated: fetch the transfer and update our record. */
export async function handleWebhook(event: astra.AstraWebhook): Promise<string> {
  if (!event?.webhook_type || !event.resource_id) return 'ignored';
  if (!/^transfer_(created|updated)$/.test(event.webhook_type)) return 'ignored';
  const user = need().users().find(u => u.astra?.astraUserId === event.user_id);
  if (!user) return 'unknown user';
  const t = await astra.getTransfer(await accessTokenFor(user), event.resource_id);
  if (!t.routine_id) return 'no routine';
  const changed = await applyTransferResult('astra', String(t.routine_id), mapTransfer(t.status, t.failure_reason));
  return changed ? `transfer ${t.status}` : 'no change';
}

/** For the status endpoint: what the member sees (never tokens). */
export function memberView(user: User) {
  const s = user.astra;
  return s
    ? { connected: true, astraStatus: s.status, bankName: s.bankName || null, bankMask: s.bankMask || null, needsReconnect: Date.parse(s.refreshTokenExpiresAt) <= Date.now() }
    : { connected: false, astraStatus: null, bankName: null, bankMask: null, needsReconnect: false };
}
