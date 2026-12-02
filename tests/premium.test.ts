// Premium perks rule: good standing in an active pod (src/server/premium.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import { premiumStanding, isOnTimeDeposit } from '../src/server/premium';
import type { Deposit, Pod, RailTransfer } from '../src/types';

const USER = 'usr_ana';

function pod(over: Partial<Pod> = {}, member: Record<string, unknown> = {}): Pod {
  return {
    id: 'pod_1',
    name: 'Friday Circle',
    status: 'ACTIVE',
    members: [{ userId: USER, delinquencyStatus: 'CLEAN', hardshipStatus: 'NONE', ...member }],
    ...over,
  } as unknown as Pod;
}

let seq = 0;
function dep(ref: string, over: Partial<Deposit> = {}): Deposit {
  seq += 1;
  return {
    id: `dep_${seq}`,
    membershipId: 'm',
    podId: 'pod_1',
    cycleId: `cyc_w${seq}`,
    userId: USER,
    userName: 'Ana',
    amount: 20,
    stripePaymentId: `${ref}_${seq}`,
    status: 'COMPLETE',
    createdAt: new Date(Date.UTC(2026, 10, 1) + seq * 86_400_000).toISOString(),
    ...over,
  };
}
const sweep = () => dep('ledger_sweep', { scheduledSweepType: 'THURSDAY_AUTOMATED' });

test('on-time deposits: scheduled debit, own deposit, create/join; covered weeks are late', () => {
  assert.equal(isOnTimeDeposit(sweep()), true);
  assert.equal(isOnTimeDeposit(dep('ledger_deposit')), true);
  assert.equal(isOnTimeDeposit(dep('ledger_create_pod')), true);
  assert.equal(isOnTimeDeposit(dep('ledger_join_pod')), true);
  for (const late of ['ledger_autodeduct', 'ledger_split_wm', 'ledger_hardship_disbursed', 'ledger_system_escrow']) {
    assert.equal(isOnTimeDeposit(dep(late)), false, late);
  }
  assert.equal(isOnTimeDeposit(dep('ledger_deposit', { status: 'REFUNDED' })), false);
});

test('no active pod: locked', () => {
  assert.deepEqual(premiumStanding(USER, { pods: [], deposits: [] }), { active: false, onTimeDeposits: 0, required: 4, reason: 'NO_ACTIVE_POD' });
  assert.equal(premiumStanding(USER, { pods: [pod({ status: 'COMPLETED' })], deposits: [sweep(), sweep(), sweep(), sweep()] }).active, false);
  assert.equal(premiumStanding(null, { pods: [pod()], deposits: [] }).active, false);
});

test('four on-time deposits in a row unlock; three show progress', () => {
  const three = [dep('ledger_join_pod'), sweep(), sweep()];
  const building = premiumStanding(USER, { pods: [pod()], deposits: three });
  assert.equal(building.active, false);
  assert.equal(building.onTimeDeposits, 3);
  assert.equal(building.reason, 'BUILDING');
  assert.equal(building.podName, 'Friday Circle');

  const four = premiumStanding(USER, { pods: [pod()], deposits: [...three, sweep()] });
  assert.equal(four.active, true);
  assert.equal(four.onTimeDeposits, 4);
});

test('a covered week resets the streak until four more are on time', () => {
  const deposits = [sweep(), sweep(), sweep(), sweep(), dep('ledger_autodeduct'), sweep(), sweep()];
  const status = premiumStanding(USER, { pods: [pod()], deposits });
  assert.equal(status.active, false);
  assert.equal(status.onTimeDeposits, 2);
  deposits.push(sweep(), sweep());
  assert.equal(premiumStanding(USER, { pods: [pod()], deposits }).active, true);
});

test('behind on a deposit or on a hardship hold: locked', () => {
  const deposits = [sweep(), sweep(), sweep(), sweep()];
  for (const member of [{ delinquencyStatus: 'GRACE_PERIOD' }, { delinquencyStatus: 'DELINQUENT' }, { hardshipStatus: 'INACTIVE_HOLD' }, { hardshipStatus: 'PENDING_APPROVAL' }]) {
    const status = premiumStanding(USER, { pods: [pod({}, member)], deposits });
    assert.equal(status.active, false, JSON.stringify(member));
    assert.equal(status.reason, 'BEHIND');
  }
});

test("other members' and other pods' deposits don't count", () => {
  const deposits = [sweep(), sweep(), sweep(), dep('ledger_deposit', { userId: 'usr_ben' }), dep('ledger_deposit', { podId: 'pod_2' })];
  assert.equal(premiumStanding(USER, { pods: [pod()], deposits }).onTimeDeposits, 3);
});

test('any one pod in good standing is enough', () => {
  const pods = [pod({ id: 'pod_2', name: 'Late Pod' }, { delinquencyStatus: 'GRACE_PERIOD' }), pod()];
  const status = premiumStanding(USER, { pods, deposits: [sweep(), sweep(), sweep(), sweep()] });
  assert.equal(status.active, true);
  assert.equal(status.podId, 'pod_1');
});

test('bank-payment pods count processed debits; a failed debit breaks the streak', () => {
  const t = (cycleWeek: number, status: RailTransfer['status']): RailTransfer => ({
    id: `rt_${cycleWeek}_${status}`, provider: 'astra', providerRef: 'r', kind: 'CONTRIBUTION', status,
    amountUsd: 20, reserveFeeUsd: 1, platformFeeUsd: 0, payerUserId: USER, recipientUserId: 'usr_ben',
    podId: 'pod_1', cycleWeek, createdAt: `2026-11-0${cycleWeek}T00:00:00Z`, updatedAt: '',
  } as RailTransfer);
  const bankPod = pod({ paymentRail: 'BANK' } as Partial<Pod>);
  const ok = [t(1, 'processed'), t(2, 'processed'), t(3, 'processed'), t(4, 'processed'), t(5, 'pending')];
  assert.equal(premiumStanding(USER, { pods: [bankPod], deposits: [], railTransfersForPod: () => ok }).active, true);
  const failed = [t(1, 'processed'), t(2, 'processed'), t(3, 'failed'), t(4, 'processed')];
  const status = premiumStanding(USER, { pods: [bankPod], deposits: [], railTransfersForPod: () => failed });
  assert.equal(status.active, false);
  assert.equal(status.onTimeDeposits, 1);
});
