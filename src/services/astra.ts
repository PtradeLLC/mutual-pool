// Astra API client (https://docs.astra.finance). Server-only.
//
// Two kinds of calls:
// - App calls (Basic auth with ASTRA_API_KEY / ASTRA_API_SECRET): user intents,
//   payment instruments (MutualPool's FBO accounts) and the OAuth token endpoint.
// - Member calls (Bearer access token from the member's OAuth authorization):
//   the member's user record, accounts, routines and transfers.
//
// Off unless both keys are set. ASTRA_ENV=production switches hosts; anything
// else is the sandbox.

import crypto from 'crypto';

type Env = Record<string, string | undefined>;

export function astraConfigured(env: Env = process.env): boolean {
  return Boolean(env.ASTRA_API_KEY && env.ASTRA_API_SECRET);
}

export function astraEnv(env: Env = process.env): 'sandbox' | 'production' {
  return env.ASTRA_ENV === 'production' ? 'production' : 'sandbox';
}

export function apiBase(env: Env = process.env): string {
  return astraEnv(env) === 'production' ? 'https://api.astra.finance' : 'https://api-sandbox.astra.finance';
}

/** Astra's hosted sign-in (the sandbox has its own host; the docs only show production's). */
export function authorizeBase(env: Env = process.env): string {
  return astraEnv(env) === 'production' ? 'https://app.astra.finance/login/oauth/authorize' : 'https://app-sandbox.astra.finance/login/oauth/authorize';
}

export class AstraError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// --- Transport (replaceable in tests) -----------------------------------------------
export interface AstraRequest {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  url: string;
  headers: Record<string, string>;
  body?: string;
}
export type AstraTransport = (req: AstraRequest) => Promise<{ status: number; body: any }>;

const fetchTransport: AstraTransport = async req => {
  const res = await fetch(req.url, { method: req.method, headers: req.headers, body: req.body });
  const text = await res.text();
  let body: any = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = { message: text.slice(0, 200) }; }
  return { status: res.status, body };
};

let transport: AstraTransport = fetchTransport;
export function setAstraTransport(t: AstraTransport | null): void { transport = t || fetchTransport; }

type Auth = { kind: 'app' } | { kind: 'member'; accessToken: string };

function authHeader(auth: Auth, env: Env = process.env): string {
  if (auth.kind === 'member') return `Bearer ${auth.accessToken}`;
  return 'Basic ' + Buffer.from(`${env.ASTRA_API_KEY}:${env.ASTRA_API_SECRET}`).toString('base64');
}

async function call<T = any>(method: AstraRequest['method'], path: string, auth: Auth, opts: { json?: unknown; form?: Record<string, string>; idempotencyKey?: string } = {}): Promise<T> {
  if (!astraConfigured()) throw new AstraError(503, 'ASTRA_NOT_CONFIGURED', 'Astra keys are not set.');
  const url = apiBase() + path;
  // Credentials only ever go to Astra's API host.
  if (!url.startsWith(apiBase() + '/')) throw new AstraError(400, 'BAD_URL', 'Refusing to call a non-Astra URL.');
  const headers: Record<string, string> = { Authorization: authHeader(auth), Accept: 'application/json' };
  let body: string | undefined;
  if (opts.form) {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    body = new URLSearchParams(opts.form).toString();
  } else if (opts.json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.json);
  }
  if (opts.idempotencyKey) headers['Idempotency-Key'] = opts.idempotencyKey;
  const res = await transport({ method, url, headers, body });
  if (res.status >= 200 && res.status < 300) return res.body as T;
  const b = res.body || {};
  // Astra errors look like {"code": 400, "name": "Bad Request", "description": "..."}.
  const message = String(b.description || b.message || b.error_description || b.error || `Astra returned ${res.status}`).slice(0, 300);
  throw new AstraError(res.status, String(b.error || b.name || 'ASTRA_ERROR'), message);
}

// Astra's Idempotency-Key must be a UUID: derive a stable one from our own key.
export function idempotencyUuid(key: string): string {
  const h = crypto.createHash('sha256').update(`mutualpool:${key}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${((parseInt(h[16], 16) & 0x3) | 0x8).toString(16)}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

// --- OAuth ----------------------------------------------------------------------------
export interface TokenSet {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  token_type: string;
}

export function authorizeUrl(params: { redirectUri: string; state: string; userIntentId?: string; phone?: string }, env: Env = process.env): string {
  const q = new URLSearchParams({ client_id: env.ASTRA_API_KEY || '', redirect_uri: params.redirectUri, response_type: 'code', state: params.state });
  if (params.userIntentId) q.set('user_intent_id', params.userIntentId);
  if (params.phone) q.set('phone', params.phone);
  return `${authorizeBase(env)}?${q.toString()}`;
}

export function exchangeCode(code: string, redirectUri: string): Promise<TokenSet> {
  return call<TokenSet>('POST', '/v1/oauth/token', { kind: 'app' }, { form: { grant_type: 'authorization_code', code, redirect_uri: redirectUri } });
}

export function refreshTokens(refreshToken: string, redirectUri: string): Promise<TokenSet> {
  return call<TokenSet>('POST', '/v1/oauth/token', { kind: 'app' }, { form: { grant_type: 'refresh_token', refresh_token: refreshToken, redirect_uri: redirectUri } });
}

// --- Users and accounts ---------------------------------------------------------------
export type AstraUserStatus = 'approved' | 'pending' | 'retry' | 'document' | 'suspended' | 'rejected' | 'closed';

export interface AstraUser {
  id: string;
  status: AstraUserStatus;
  [k: string]: unknown;
}

export function getUser(accessToken: string): Promise<AstraUser> {
  return call<AstraUser>('GET', '/v1/user', { kind: 'member', accessToken });
}

export interface AstraAccount {
  id: string;
  status: 'approved' | 'rejected' | 'unreviewed';
  removed?: boolean;
  name?: string;
  official_name?: string;
  nickname?: string;
  mask?: string;
  institution_name?: string;
  type?: string;
  subtype?: string;
  connection_status?: 'connected' | 'error';
}

export async function listAccounts(accessToken: string): Promise<AstraAccount[]> {
  const res = await call<{ accounts?: AstraAccount[] }>('GET', '/v1/accounts?page_size=100', { kind: 'member', accessToken });
  return Array.isArray(res?.accounts) ? res.accounts : [];
}

export interface PaymentInstrument {
  id: string;
  name: string;
  program_role: string;
  status: string;
  available_balance?: { amount: number; currency: string; updated_at?: string };
}

/** MutualPool's own FBO accounts. Account and routing numbers are dropped here. */
export async function listPaymentInstruments(): Promise<PaymentInstrument[]> {
  const res = await call<any>('GET', '/v1/payment_instruments', { kind: 'app' });
  const list: any[] = Array.isArray(res) ? res : (res?.payment_instruments || []);
  return list.map(p => ({ id: p.id, name: p.name, program_role: p.program_role, status: p.status, available_balance: p.available_balance }));
}

// --- Routines and transfers -------------------------------------------------------------
export type RoutineStatus = 'requires_user_verification' | 'pending_account_authorization' | 'user_suspended' | 'active' | 'inactive' | 'cancelled' | 'failed' | 'completed';

export interface Routine {
  id: string;
  status: RoutineStatus;
  amount: number;
  source_id: string;
  destination_id: string;
  destination_user_id?: string;
  [k: string]: unknown;
}

export interface CreateRoutineInput {
  name: string;
  sourceId: string;
  destinationId: string;
  /** Required when the destination belongs to another Astra user (P2P). */
  destinationUserId?: string;
  amountUsd: number;
  correlationId?: string;
  speed?: 'T+0' | 'T+1' | 'T+2' | 'T+4' | 'real-time';
  idempotencyKey: string;
}

/** A one-time ACH routine created as the member who pays (their access token). */
export function createOneTimeRoutine(accessToken: string, input: CreateRoutineInput): Promise<Routine> {
  const body: Record<string, unknown> = {
    type: 'one-time',
    name: input.name.slice(0, 100),
    payment_type: 'ach',
    source_id: input.sourceId,
    destination_id: input.destinationId,
    amount: Math.round(input.amountUsd * 100) / 100,
  };
  if (input.destinationUserId) body.destination_user_id = input.destinationUserId;
  if (input.correlationId) body.client_correlation_id = input.correlationId.slice(0, 80);
  if (input.speed) body.preferred_settlement_speed = input.speed;
  return call<Routine>('POST', '/v1/routines', { kind: 'member', accessToken }, { json: body, idempotencyKey: idempotencyUuid(input.idempotencyKey) });
}

export function getRoutine(accessToken: string, routineId: string): Promise<Routine> {
  return call<Routine>('GET', `/v1/routines/${encodeURIComponent(routineId)}`, { kind: 'member', accessToken });
}

export type TransferStatus = 'pending' | 'processed' | 'cancelled' | 'failed';

export interface Transfer {
  id: string;
  routine_id?: string;
  status: TransferStatus;
  amount: number;
  failure_reason?: string | null;
  estimated_clearing_date?: string;
  [k: string]: unknown;
}

export function getTransfer(accessToken: string, transferId: string): Promise<Transfer> {
  return call<Transfer>('GET', `/v1/transfers/${encodeURIComponent(transferId)}`, { kind: 'member', accessToken });
}

export async function listRoutineTransfers(accessToken: string, routineId: string): Promise<Transfer[]> {
  const res = await call<any>('GET', `/v1/routines/${encodeURIComponent(routineId)}/transfers`, { kind: 'member', accessToken });
  return Array.isArray(res) ? res : (res?.transfers || []);
}

// --- Webhooks ------------------------------------------------------------------------------
// Astra sends Astra-Verification: base64(HMAC-SHA256(client secret, payload)).
// Their example signs Python's json.dumps(payload) (", " and ": " separators,
// non-ASCII escaped), so both that form and the raw body are accepted.
// Unverified against a real delivery yet: check before relying on it.
function pythonJsonDumps(value: unknown): string {
  if (value === null) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') return String(value);
  if (typeof value === 'string') {
    return JSON.stringify(value).replace(/[\u0080-￿]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
  }
  if (Array.isArray(value)) return '[' + value.map(pythonJsonDumps).join(', ') + ']';
  if (typeof value === 'object') {
    return '{' + Object.entries(value as Record<string, unknown>).map(([k, v]) => pythonJsonDumps(k) + ': ' + pythonJsonDumps(v)).join(', ') + '}';
  }
  return 'null';
}

export function verifyWebhookSignature(rawBody: Buffer | string, signature: string | undefined, secret: string | undefined): boolean {
  if (!signature || !secret) return false;
  const raw = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : rawBody;
  const candidates = [raw];
  try { candidates.push(pythonJsonDumps(JSON.parse(raw))); } catch { /* raw only */ }
  const given = Buffer.from(signature.trim());
  return candidates.some(text => {
    const expected = Buffer.from(crypto.createHmac('sha256', secret).update(text, 'utf8').digest('base64'));
    return expected.length === given.length && crypto.timingSafeEqual(expected, given);
  });
}

export interface AstraWebhook {
  webhook_type: string;
  webhook_id: string;
  user_id?: string;
  resource_id?: string;
}
