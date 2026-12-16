// The dashboard Setup guide's steps (src/lib/setupGuide.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSetupGuide, type SetupGuideInput } from '../src/lib/setupGuide';

const newMember: SetupGuideInput = {
  mode: 'DIRECT',
  hasEmail: true,
  emailVerified: false,
  kycStatus: 'UNVERIFIED',
  payoutMethodCount: 0,
  feesEnabled: true,
  hasFeeBilling: false,
  bankReady: false,
  createdAPod: false,
};
const ids = (g: ReturnType<typeof buildSetupGuide>) => g.steps.map(s => s.id);

test('a new Direct Pay member: email, identity, payout, fees, then create a pod (locked until verified)', () => {
  const g = buildSetupGuide(newMember);
  assert.deepEqual(ids(g), ['email', 'identity', 'payout', 'fees', 'pod']);
  assert.deepEqual(g.sections.map(s => s.id), ['account', 'payments', 'pod']);
  assert.equal(g.doneCount, 0);
  assert.equal(g.total, 5);
  assert.equal(g.complete, false);
  assert.equal(g.next?.id, 'email');
  const pod = g.sections.find(s => s.id === 'pod')!;
  assert.equal(pod.locked, true);
  assert.match(pod.lockedReason || '', /identity/i);
});

test('progress: identity in review is not done; the pod step unlocks once verified', () => {
  const pending = buildSetupGuide({ ...newMember, emailVerified: true, kycStatus: 'PENDING' });
  assert.equal(pending.steps.find(s => s.id === 'identity')!.status, 'in_review');
  assert.equal(pending.doneCount, 1);
  assert.equal(pending.next?.id, 'identity');

  const verified = buildSetupGuide({ ...newMember, emailVerified: true, kycStatus: 'VERIFIED', payoutMethodCount: 1, hasFeeBilling: true });
  assert.equal(verified.sections.find(s => s.id === 'pod')!.locked, false);
  assert.equal(verified.next?.id, 'pod');
  assert.equal(verified.doneCount, 4);
});

test('the next step skips a locked pod step', () => {
  const g = buildSetupGuide({ ...newMember, emailVerified: true, kycStatus: 'PENDING', payoutMethodCount: 1, hasFeeBilling: true });
  assert.equal(g.next?.id, 'identity');
  const rejected = buildSetupGuide({ ...newMember, emailVerified: true, kycStatus: 'REJECTED', payoutMethodCount: 1, hasFeeBilling: true });
  assert.equal(rejected.next?.id, 'identity');
});

test('complete only once every step is done and the member has created their own pod', () => {
  const ready = { ...newMember, emailVerified: true, kycStatus: 'VERIFIED', payoutMethodCount: 2, hasFeeBilling: true };
  assert.equal(buildSetupGuide(ready).complete, false, 'no pod yet');
  const created = buildSetupGuide({ ...ready, createdAPod: true });
  assert.equal(created.complete, true);
  assert.equal(created.next, null);
  // A member who only joined someone else's pod still has "Create your pod" to do.
  assert.equal(ready.createdAPod, false);
  assert.equal(buildSetupGuide(ready).next?.id, 'pod');
  assert.equal(buildSetupGuide(ready).steps.find(s => s.id === 'pod')!.title, 'Create your pod');
  assert.equal(buildSetupGuide({ ...ready, createdAPod: true, hasFeeBilling: false }).complete, false, 'a missing fee card still counts');
});

test('optional steps: phone-only sign-in has no email step; fees off has no fee step', () => {
  assert.deepEqual(ids(buildSetupGuide({ ...newMember, hasEmail: false, feesEnabled: false })), ['identity', 'payout', 'pod']);
});

test('bank and balance modes ask for the bank instead of payout methods', () => {
  const bank = buildSetupGuide({ ...newMember, mode: 'BANK' });
  assert.deepEqual(ids(bank), ['email', 'identity', 'bank', 'pod']);
  assert.equal(bank.steps.find(s => s.id === 'bank')!.title, 'Set up bank payments');
  const ledger = buildSetupGuide({ ...newMember, mode: 'LEDGER', bankReady: true });
  assert.equal(ledger.steps.find(s => s.id === 'bank')!.status, 'done');
  assert.equal(ledger.steps.find(s => s.id === 'bank')!.title, 'Link your bank');
});
