// Savings tips, end to end against a DEMO_MODE server (npm run test:integration):
// admin review (write, edit, test, skip), member opt-out, the scheduled send
// and the unsubscribe link. Tips use the hand-written library in tests.
import test from 'node:test';
import assert from 'node:assert/strict';

const BASE_URL = process.env.TEST_BASE_URL || 'http://127.0.0.1:3000';
let seq = 0;
function makeUser(prefix: string) {
  const nonce = `${Date.now()}_${++seq}_${Math.floor(Math.random() * 1e6)}`;
  return { id: `usr_tips_${prefix}_${nonce}`, name: `Tips ${prefix} ${seq}` };
}
type TestUser = ReturnType<typeof makeUser>;
const emailOf = (u: TestUser) => `${u.id}@example.test`;
function headers(u: TestUser, extra: Record<string, string> = {}) {
  return { 'content-type': 'application/json', 'x-user-id': u.id, 'x-user-name': u.name, 'x-user-email': emailOf(u), ...extra };
}
async function api(path: string, init: RequestInit & { headers?: Record<string, string> } = {}) {
  const res = await fetch(`${BASE_URL}${path}`, init);
  const text = await res.text();
  let body: any = text;
  try { body = JSON.parse(text); } catch { /* html */ }
  return { status: res.status, body };
}
const admin = makeUser('admin');
const adminHeaders = headers(admin, { 'x-user-role': 'Admin' });
const post = (path: string, body: unknown, h = adminHeaders) => api(path, { method: 'POST', headers: h, body: JSON.stringify(body) });
const tipEmailsTo = async (u: TestUser) =>
  ((await api(`/api/admin/emails?to=${encodeURIComponent(emailOf(u))}&kind=savings_tip&full=1`, { headers: adminHeaders })).body.emails || []) as Array<{ subject: string; text: string; headers: Record<string, string> | null }>;

test('admins review the next tip: write, edit (with checks), send a test, skip and restore', async () => {
  assert.equal((await api('/api/admin/savings-tips', { headers: headers(makeUser('member')) })).status, 403);
  const view = await api('/api/admin/savings-tips', { headers: adminHeaders });
  assert.equal(view.status, 200);
  assert.equal(view.body.enabled, false, 'off until an admin turns it on');
  assert.equal(view.body.schedule, 'Mondays and Fridays at 9:00 am Eastern');
  assert.match(view.body.writer, /Hand-written/);

  const written = await post('/api/admin/savings-tips/generate', {});
  assert.equal(written.status, 200, JSON.stringify(written.body));
  const tip = written.body.tip;
  assert.equal(tip.source, 'library');
  assert.equal(tip.status, 'DRAFT');
  assert.equal(tip.slot, view.body.next.slot);
  assert.equal(tip.theme, view.body.next.theme);

  const badEdit = await post(`/api/admin/savings-tips/${tip.id}`, { action: 'Put your savings into crypto this week.' });
  assert.equal(badEdit.status, 400);
  assert.match(badEdit.body.message, /investment advice/);
  const edit = await post(`/api/admin/savings-tips/${tip.id}`, { title: 'Your savings promise for the week' });
  assert.equal(edit.status, 200);
  assert.equal(edit.body.tip.source, 'admin');
  assert.equal(edit.body.tip.title, 'Your savings promise for the week');

  const testSend = await post(`/api/admin/savings-tips/${tip.id}/test`, {});
  assert.equal(testSend.status, 200);
  assert.equal(testSend.body.to, emailOf(admin));
  const [mail] = await tipEmailsTo(admin);
  assert.match(mail.subject, /^\[Test\] /);
  assert.match(mail.text, /Your savings promise for the week/);
  assert.match(mail.text, /This week: /);
  assert.match(mail.text, /Put it into practice with people you trust\.\nStart or manage a pod: https?:\/\/\S+\/\?ref=savings_tip\n/);
  assert.match(mail.text, /Unsubscribe: https?:\/\/\S+\/api\/email\/unsubscribe\?u=/);
  assert.match(mail.headers?.['List-Unsubscribe'] || '', /^<https?:\/\/\S+\/api\/email\/unsubscribe\?u=.+>$/);
  assert.equal(mail.headers?.['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');

  assert.equal((await post(`/api/admin/savings-tips/${tip.id}/skip`, { skip: true })).body.tip.status, 'SKIPPED');
  assert.equal((await post(`/api/admin/savings-tips/${tip.id}/skip`, { skip: false })).body.tip.status, 'DRAFT');
});

test('members can turn tips off and on; the scheduled send reaches only members who want them', async () => {
  const ana = makeUser('ana');
  const ben = makeUser('ben');
  await api('/api/users/current', { headers: headers(ana) });
  await api('/api/users/current', { headers: headers(ben) });
  assert.equal((await post('/api/users/email-preferences', { savingsTips: 'no' }, headers(ben))).status, 400);
  assert.equal((await post('/api/users/email-preferences', { savingsTips: false }, headers(ben))).body.savingsTips, false);
  assert.equal((await api('/api/users/current', { headers: headers(ben) })).body.savingsTipsOptOut, true);

  // Nothing is sent while it's off.
  const view = (await api('/api/admin/savings-tips', { headers: adminHeaders })).body;
  const atSend = new Date(new Date(view.next.sendAt).getTime() + 60_000).toISOString();
  assert.deepEqual((await post('/api/admin/savings-tips/tick', { now: atSend })).body, {});
  assert.equal((await tipEmailsTo(ana)).length, 0);

  const on = await post('/api/admin/savings-tips/settings', { enabled: true });
  assert.equal(on.body.enabled, true);
  try {
    const tick = await post('/api/admin/savings-tips/tick', { now: atSend });
    assert.ok(tick.body.sent >= 1, JSON.stringify(tick.body));
    const anaMail = await tipEmailsTo(ana);
    assert.equal(anaMail.length, 1);
    assert.match(anaMail[0].text, /^Hi Tips,/);
    assert.equal((await tipEmailsTo(ben)).length, 0, 'opted out');

    const after = (await api('/api/admin/savings-tips', { headers: adminHeaders })).body;
    const sent = after.history.find((t: any) => t.slot === view.next.slot);
    assert.equal(sent.status, 'SENT');
    assert.equal(sent.recipients, tick.body.sent);
    // Running again at the same time sends nothing more.
    assert.equal((await post('/api/admin/savings-tips/tick', { now: atSend })).body.sent, undefined);
    assert.equal((await tipEmailsTo(ana)).length, 1);

    // Ben turns them back on.
    assert.equal((await post('/api/users/email-preferences', { savingsTips: true }, headers(ben))).body.savingsTips, true);
    assert.equal((await api('/api/users/current', { headers: headers(ben) })).body.savingsTipsOptOut, undefined);

    // The unsubscribe link: a visit only asks; the button (POST) unsubscribes.
    const link = anaMail[0].text.match(/Unsubscribe: https?:\/\/[^/\s]+(\/api\/email\/unsubscribe\?\S+)/)![1];
    const page = await api(link);
    assert.equal(page.status, 200);
    assert.match(page.body, /Stop savings tips\?/);
    assert.equal((await api('/api/users/current', { headers: headers(ana) })).body.savingsTipsOptOut, undefined, 'a visit changes nothing');
    const done = await api(link, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'List-Unsubscribe=One-Click' });
    assert.equal(done.status, 200);
    assert.match(done.body, /You(&#39;|')re unsubscribed/);
    assert.equal((await api('/api/users/current', { headers: headers(ana) })).body.savingsTipsOptOut, true);

    const forged = await api(link.replace(/t=[^&]+/, 't=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'), { method: 'POST' });
    assert.equal(forged.status, 400);
    assert.equal((await api(link.replace(/u=[^&]+/, `u=${encodeURIComponent(ben.id)}`), { method: 'POST' })).status, 400, "one member's link can't unsubscribe another");
  } finally {
    await post('/api/admin/savings-tips/settings', { enabled: false });
  }
});
