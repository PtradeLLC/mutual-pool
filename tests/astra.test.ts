// Astra provider against a fake Astra API (no network).
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';

process.env.ASTRA_API_KEY = 'test-client-id';
process.env.ASTRA_API_SECRET = 'test-client-secret';
delete process.env.ASTRA_ENV;
delete process.env.ASTRA_TOKEN_ENCRYPTION_KEY;

import * as astra from '../src/services/astra';
import * as provider from '../src/server/astraRail';
import * as rail from '../src/server/bankRail';
import { contributionAmounts } from '../src/lib/contributionFees';
import type { User } from '../src/types';

const BASE = 'https://api-sandbox.astra.finance';
const APP = 'http://localhost:3000';

// --- Fake Astra -----------------------------------------------------------------------
const calls: astra.AstraRequest[] = [];
let tokenSeq = 0;
const astraUserByCode = new Map<string, string>();      // auth code -> astra user id
const astraUserByToken = new Map<string, string>();     // access token -> astra user id
const routines = new Map<string, { status: string; body: any; transfer?: { id: string; status: string; failure_reason?: string } }>();
const routineByKey = new Map<string, string>();

astra.setAstraTransport(async req => {
  calls.push(req);
  const path = req.url.replace(BASE, '');
  const bearer = req.headers.Authorization?.startsWith('Bearer ') ? req.headers.Authorization.slice(7) : null;
  const me = bearer ? astraUserByToken.get(bearer) : undefined;
  const issue = (astraUserId: string) => {
    const access = `at_${++tokenSeq}`;
    astraUserByToken.set(access, astraUserId);
    return { status: 200, body: { access_token: access, refresh_token: `rt_${tokenSeq}_${astraUserId}`, expires_in: 7200, token_type: 'Bearer' } };
  };
  if (req.method === 'POST' && path === '/v1/oauth/token') {
    assert.ok(req.headers.Authorization?.startsWith('Basic '), 'token endpoint uses app credentials');
    const form = new URLSearchParams(req.body);
    if (form.get('grant_type') === 'authorization_code') {
      const u = astraUserByCode.get(form.get('code') || '');
      return u ? issue(u) : { status: 400, body: { error: 'invalid_request', error_description: 'Invalid "code" in request.' } };
    }
    if (form.get('grant_type') === 'refresh_token') return issue((form.get('refresh_token') || '').split('_').slice(2).join('_'));
  }
  if (!me) return { status: 401, body: { message: 'Unauthorized' } };
  if (req.method === 'GET' && path === '/v1/user') return { status: 200, body: { id: me, status: 'approved' } };
  if (req.method === 'GET' && path.startsWith('/v1/accounts')) {
    return { status: 200, body: { count: 1, accounts: [{ id: `acct_${me}`, status: 'approved', institution_name: 'Sandbox Bank', mask: '1234', connection_status: 'connected' }] } };
  }
  if (req.method === 'POST' && path === '/v1/routines') {
    const key = req.headers['Idempotency-Key'];
    if (key && routineByKey.has(key)) return { status: 201, body: routines.get(routineByKey.get(key)!)!.body };
    const id = `rt_${routines.size + 1}`;
    const body = { id, status: 'active', ...JSON.parse(req.body || '{}') };
    routines.set(id, { status: 'active', body });
    if (key) routineByKey.set(key, id);
    return { status: 201, body };
  }
  const rt = path.match(/^\/v1\/routines\/([^/]+)(\/transfers)?$/);
  if (req.method === 'GET' && rt) {
    const r = routines.get(rt[1]);
    if (!r) return { status: 404, body: { message: 'not found' } };
    if (rt[2]) return { status: 200, body: { transfers: r.transfer ? [{ ...r.transfer, routine_id: rt[1], amount: r.body.amount }] : [] } };
    return { status: 200, body: r.body };
  }
  const tr = path.match(/^\/v1\/transfers\/([^/]+)$/);
  if (req.method === 'GET' && tr) {
    for (const [rid, r] of routines) if (r.transfer?.id === tr[1]) return { status: 200, body: { ...r.transfer, routine_id: rid } };
    return { status: 404, body: { message: 'not found' } };
  }
  return { status: 404, body: { message: `unhandled ${req.method} ${path}` } };
});

const users: User[] = [];
const audits: string[] = [];
provider.initAstra({ users: () => users, persist: () => {}, audit: (_u, _n, action) => { audits.push(action); } });
rail.initRail({ users: () => users, persist: () => {}, audit: () => {} });
rail.setRailProvider(provider.astraProvider);

function makeUser(id: string, name: string): User {
  const u = { id, displayName: name, email: `${id}@example.com` } as User;
  users.push(u);
  return u;
}

async function connect(user: User, astraUserId: string): Promise<User> {
  const url = new URL(provider.connectUrl(user, APP));
  const code = `code_${astraUserId}`;
  astraUserByCode.set(code, astraUserId);
  return provider.completeConnect(code, url.searchParams.get('state')!, APP);
}

test('the connect URL points at Astra with our client id, redirect and a signed state', () => {
  const u = makeUser('usr_link', 'Lena');
  const url = new URL(provider.connectUrl(u, APP));
  assert.equal(url.origin + url.pathname, 'https://app-sandbox.astra.finance/login/oauth/authorize');
  assert.equal(astra.authorizeBase({ ASTRA_ENV: 'production' }), 'https://app.astra.finance/login/oauth/authorize');
  assert.equal(url.searchParams.get('client_id'), 'test-client-id');
  assert.equal(url.searchParams.get('redirect_uri'), `${APP}/api/payments/astra/callback`);
  assert.equal(url.searchParams.get('response_type'), 'code');
  const state = url.searchParams.get('state')!;
  assert.equal(provider.verifyState(state), u.id);
  assert.equal(provider.verifyState(state.slice(0, -2) + 'xx'), null, 'tampered state rejected');
  assert.equal(provider.verifyState(state, Date.now() + 16 * 60 * 1000), null, 'expired state rejected');
});

test('completing the connection stores encrypted tokens, the Astra user and the bank', async () => {
  const u = await connect(makeUser('usr_conn', 'Cole'), 'astra_cole');
  const s = u.astra!;
  assert.equal(s.astraUserId, 'astra_cole');
  assert.equal(s.status, 'approved');
  assert.equal(s.accountId, 'acct_astra_cole');
  assert.equal(s.bankName, 'Sandbox Bank');
  assert.ok(s.accessTokenEnc.startsWith('v1:') && !s.accessTokenEnc.includes('at_'), 'access token encrypted');
  assert.ok(s.refreshTokenEnc.startsWith('v1:') && !s.refreshTokenEnc.includes('rt_'), 'refresh token encrypted');
  assert.ok(rail.paymentsReady(u));
  assert.deepEqual(provider.memberView(u), { connected: true, astraStatus: 'approved', bankName: 'Sandbox Bank', bankMask: '1234', needsReconnect: false });
  assert.ok(!JSON.stringify(provider.memberView(u)).includes('Enc'), 'member view has no tokens');
  assert.ok(audits.includes('ASTRA_CONNECTED'));
  await assert.rejects(provider.completeConnect('code_x', 'bad.state', APP), /expired/);
});

test('a contribution is a one-time member-to-member ACH routine for the net amount, created as the payer', async () => {
  const payer = await connect(makeUser('usr_payer', 'Paula'), 'astra_paula');
  const recipient = await connect(makeUser('usr_recip', 'Rami'), 'astra_rami');
  const before = calls.length;
  const t = await rail.createContribution(payer, recipient, 20, { podId: 'pod_a', cycleWeek: 1 });
  const post = calls.slice(before).find(c => c.method === 'POST' && c.url === `${BASE}/v1/routines`)!;
  const body = JSON.parse(post.body!);
  assert.equal(astraUserByToken.get(post.headers.Authorization.slice(7)), 'astra_paula', "payer's token");
  assert.equal(body.type, 'one-time');
  assert.equal(body.payment_type, 'ach');
  assert.equal(body.source_id, 'acct_astra_paula');
  assert.equal(body.destination_id, 'acct_astra_rami');
  assert.equal(body.destination_user_id, 'astra_rami');
  assert.equal(body.amount, contributionAmounts(20).recipientNetUsd, 'fees pending Astra: net amount only');
  assert.match(post.headers['Idempotency-Key'], /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(t.provider, 'astra');
  assert.equal(t.amountUsd, 18);
  assert.equal(t.reserveFeeUsd, 0);
  assert.equal(t.platformFeeUsd, 0);
  // Same pod/week/payer again: no second routine.
  const again = await rail.createContribution(payer, recipient, 20, { podId: 'pod_a', cycleWeek: 1 });
  assert.equal(again.id, t.id);
  assert.equal(calls.filter(c => c.method === 'POST' && c.url === `${BASE}/v1/routines`).length, routines.size);

  // Astra reports the transfer failed: the poll marks it.
  routines.get(t.providerRef)!.transfer = { id: 'tr_1', status: 'failed', failure_reason: 'Insufficient funds (R01)' };
  await rail.reconcilePendingTransfers();
  assert.equal(t.status, 'failed');
  assert.equal(t.failureReason, 'Insufficient funds (R01)');
});

test('reserve cover is refused until Astra enables FBO payouts', async () => {
  const r = users.find(u => u.id === 'usr_recip')!;
  await assert.rejects(rail.coverWithReserve({ recipient: r, payerUserId: 'usr_payer', podId: 'pod_a', cycleWeek: 1, depositUsd: 20 }), /not set up with Astra/);
});

test('an expired access token is refreshed before use; a lapsed refresh token needs a reconnect', async () => {
  const u = users.find(x => x.id === 'usr_payer')!;
  const oldEnc = u.astra!.refreshTokenEnc;
  u.astra!.accessTokenExpiresAt = new Date(Date.now() - 1000).toISOString();
  const token = await provider.accessTokenFor(u);
  assert.equal(astraUserByToken.get(token), 'astra_paula');
  assert.notEqual(u.astra!.refreshTokenEnc, oldEnc, 'new refresh token stored');
  u.astra!.accessTokenExpiresAt = new Date(Date.now() - 1000).toISOString();
  u.astra!.refreshTokenExpiresAt = new Date(Date.now() - 1000).toISOString();
  await assert.rejects(provider.accessTokenFor(u), /reconnect/);
  assert.equal(rail.paymentsReady(u), false);
  assert.equal(provider.memberView(u).needsReconnect, true);
});

test('webhook signatures: raw body or Python json.dumps form, base64 HMAC with the client secret', () => {
  const payload = { webhook_type: 'transfer_updated', webhook_id: 'wh_1', user_id: 'astra_rami', resource_id: 'tr_9' };
  const raw = JSON.stringify(payload);
  const py = '{"webhook_type": "transfer_updated", "webhook_id": "wh_1", "user_id": "astra_rami", "resource_id": "tr_9"}';
  const sign = (text: string) => crypto.createHmac('sha256', 'test-client-secret').update(text).digest('base64');
  assert.equal(astra.verifyWebhookSignature(raw, sign(raw), 'test-client-secret'), true);
  assert.equal(astra.verifyWebhookSignature(raw, sign(py), 'test-client-secret'), true, 'Python canonical form');
  assert.equal(astra.verifyWebhookSignature(raw, sign(py), 'other-secret'), false);
  assert.equal(astra.verifyWebhookSignature(raw, undefined, 'test-client-secret'), false);
});

test('a transfer_updated webhook fetches the transfer and updates the contribution', async () => {
  const payer = users.find(u => u.id === 'usr_payer')!;
  payer.astra!.refreshTokenExpiresAt = new Date(Date.now() + 86400000).toISOString();
  const recipient = users.find(u => u.id === 'usr_recip')!;
  const t = await rail.createContribution(payer, recipient, 20, { podId: 'pod_b', cycleWeek: 1 });
  routines.get(t.providerRef)!.transfer = { id: 'tr_ok', status: 'processed' };
  const note = await provider.handleWebhook({ webhook_type: 'transfer_updated', webhook_id: 'wh_2', user_id: 'astra_paula', resource_id: 'tr_ok' });
  assert.equal(note, 'transfer processed');
  assert.equal(t.status, 'processed');
  assert.equal(await provider.handleWebhook({ webhook_type: 'routine_updated', webhook_id: 'wh_3', user_id: 'astra_paula', resource_id: 'x' }), 'ignored');
});

test('credentials only go to the Astra API host', () => {
  assert.ok(calls.every(c => c.url.startsWith(BASE + '/')));
  assert.ok(calls.filter(c => c.url.endsWith('/v1/oauth/token')).every(c => c.headers.Authorization === 'Basic ' + Buffer.from('test-client-id:test-client-secret').toString('base64')));
});
