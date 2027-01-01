// Partner Pools rules (src/server/partnerPools.ts). Pure functions; no server.
import { readFileSync } from 'node:fs';
import { isPartnerPoolsQuestion, partnerPoolsAnswer, partnerPoolsBrief, POD_SIZE_BRIEF } from '../src/lib/partnerPoolsKnowledge';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evenSplit, isPartnerContact, newJoinCode, normalizeJoinCode, parseEmailDomains, partnerAccess, partnerPoolAgreementText, partnerPoolsEnabled, suggestHandle,
} from '../src/server/partnerPools';
import { chooseSeat, CREATOR_POD_SIZE } from '../src/server/creatorPools';
import { hostOf } from '../src/server/hostRewards';
import { safetyNetFeeFor } from '../src/server/safetyNet';
import { capFormingPodSize, isValidPodSize, MAX_PARTNER_POD_SIZE, MAX_POD_SIZE, type Pod } from '../src/types';

test('off unless PARTNER_POOLS_ENABLED is true', () => {
  assert.equal(partnerPoolsEnabled({}), false);
  assert.equal(partnerPoolsEnabled({ CREATOR_POOLS_ENABLED: 'true' }), false, 'Creator Pools have their own switch');
  assert.equal(partnerPoolsEnabled({ PARTNER_POOLS_ENABLED: 'true' }), true);
});

test('people are split evenly, never into a tiny last pod', () => {
  assert.deepEqual(evenSplit(45, 20), [15, 15, 15]);
  assert.deepEqual(evenSplit(41, 20), [14, 14, 13]);
  assert.deepEqual(evenSplit(100, 50), [50, 50]);
  assert.deepEqual(evenSplit(51, 50), [26, 25]);
  assert.deepEqual(evenSplit(12, 50), [12]);
  assert.deepEqual(evenSplit(1, 20), []);
  assert.deepEqual(evenSplit(0, 20), []);
  for (let size = 5; size <= 50; size += 1) {
    for (let n = 2; n <= 100; n += 1) {
      const s = evenSplit(n, size);
      assert.equal(s.reduce((a, b) => a + b, 0), n);
      assert.ok(Math.max(...s) <= size && Math.max(...s) - Math.min(...s) <= 1 && Math.min(...s) >= 2, `${n} in ${size}: ${s}`);
    }
  }
});

test('a pod of 50 needs a partner pool, or a creator who unlocked larger pods', () => {
  assert.equal(MAX_PARTNER_POD_SIZE, 50);
  assert.equal(MAX_POD_SIZE, 20);
  assert.equal(CREATOR_POD_SIZE, 20);
  assert.equal(isValidPodSize(50), false, 'not a size every member can choose');
  const pod = { status: 'FORMING', sizeTier: 50, depositTier: 20 as const, members: [] };
  assert.equal(capFormingPodSize(pod).sizeTier, 20);
  assert.equal(capFormingPodSize({ ...pod, partnerPool: true }).sizeTier, 50, 'survives a restart');
  assert.equal(safetyNetFeeFor({ depositTier: 20, sizeTier: 50, partnerPool: true }).payments, 49);
  assert.equal(safetyNetFeeFor({ depositTier: 20, sizeTier: 50, largePod: true }).payments, 49);
  assert.equal(safetyNetFeeFor({ depositTier: 20, sizeTier: 50 }).payments, 19);
  const forming = { id: 'p', status: 'FORMING', members: Array.from({ length: 20 }, (_, i) => ({ userId: `u${i}` })) } as unknown as Pod;
  assert.equal(chooseSeat([forming], 'x').kind, 'NEW_POD');
  assert.equal(chooseSeat([forming], 'x', 50).kind, 'FORMING');
});

test('nobody earns the 3% host reward on a partner pod', () => {
  const pod = { paymentRail: 'DIRECT', creatorPoolId: 'pool', creatorId: 'partner_1', creatorName: 'Harbor', members: [] } as unknown as Pod;
  assert.equal(hostOf({ ...pod, partnerPool: true }), null);
  assert.equal(hostOf(pod)?.userId, 'partner_1', 'creator pools still pay their creator');
});

test('joining takes the code or a verified work email', () => {
  const org = { joinCode: 'ABCDEFGHJK', emailDomains: ['harbor.example'], contactEmail: 'Sam@harbor.example' };
  assert.equal(partnerAccess(org, 'abcde-fghjk', null), 'CODE');
  assert.equal(partnerAccess(org, 'WRONG', null), null);
  assert.equal(partnerAccess(org, '', { email: 'a@harbor.example', emailVerified: true }), 'EMAIL');
  assert.equal(partnerAccess(org, '', { email: 'a@harbor.example', emailVerified: false }), null, 'unverified email');
  assert.equal(partnerAccess(org, '', { email: 'a@notharbor.example', emailVerified: true }), null);
  assert.equal(partnerAccess(org, '', { email: 'a@evil.harbor.example', emailVerified: true }), null);
  assert.equal(partnerAccess({ ...org, joinCode: '' }, '', null), null, 'an empty code never matches');
  assert.equal(isPartnerContact(org, { email: 'sam@harbor.example', emailVerified: true }), true);
  assert.equal(isPartnerContact(org, { email: 'sam@harbor.example', emailVerified: false }), false);
  assert.match(newJoinCode(), /^[A-HJKMNP-Z2-9]{10}$/);
  assert.equal(normalizeJoinCode(' ab-12 '), 'AB12');
});

test('work email domains are checked; public ones are refused', () => {
  assert.deepEqual(parseEmailDomains('@Harbor.example, hotels.example').domains, ['harbor.example', 'hotels.example']);
  assert.deepEqual(parseEmailDomains(undefined), { domains: [] });
  assert.match(parseEmailDomains('gmail.com').problem || '', /Anyone can have/);
  assert.match(parseEmailDomains('sam@harbor.example').problem || '', /isn't an email domain/);
});

test('link names come from the organization and are unique', () => {
  assert.equal(suggestHandle('Harbor Hotels, Inc.', () => false), 'harbor_hotels_inc');
  assert.equal(suggestHandle('Harbor', h => h === 'harbor'), 'harbor_2');
  assert.equal(suggestHandle('Iglesia Señor', () => false), 'iglesia_senor');
  assert.match(suggestHandle('東京', () => false), /^group/);
});

test('the agreement states the real length, payout and privacy, and no host reward', () => {
  const text = partnerPoolAgreementText({ orgName: 'Harbor Hotels', depositTier: 20, podSize: 50 });
  assert.match(text, /up to 50 people/);
  assert.match(text, /49 payments over 50 weeks/);
  assert.match(text, /\$980\.00 before fees/);
  assert.match(text, /voluntary/);
  assert.match(text, /only totals/);
  assert.match(text, /48 hours/);
  assert.doesNotMatch(text, /3%/);
});

test('Lainie recognizes questions about organizations and leaves ordinary ones alone', () => {
  for (const q of [
    'what is a partner pool?', 'can my employer see if i am behind?', 'how does our church start a pod?', 'can a pod have 50 members?',
    'does my company see my payments?', 'can a labor union offer this?', '¿puede mi iglesia ofrecer pods?', '¿mi empresa ve mis pagos?',
    'mon employeur voit-il mes paiements ?', 'notre église peut-elle proposer des pods ?',
  ]) assert.ok(isPartnerPoolsQuestion(q), q);
  for (const q of [
    'how do i get paid?', 'what is a tanda?', 'can i use my credit union account?', 'where do i enter my invite code?', 'what is a creator pool?',
    'can i save with coworkers?', 'what perks do partners offer?', 'how do i advertise my company?', 'cómo me uno con un código', "où est mon code d'invitation ?",
    '¿qué beneficios ofrecen los socios?', 'can my members swap slots?', 'can i start a family reunion pod?',
  ]) assert.ok(!isPartnerPoolsQuestion(q), q);
});

test('Lainie and the Partners page match the approved partner terms in every language', () => {
  for (const lang of ['en', 'es', 'fr']) {
    const open = partnerPoolsAnswer(lang, true);
    assert.equal(open.navigationAction?.target, 'PARTNERS');
    assert.match(open.displayText, /50/);
    assert.doesNotMatch(open.displayText, /3 ?%/);
    assert.notEqual(partnerPoolsAnswer(lang, false).displayText, open.displayText);
    const text = readFileSync(new URL(`../src/i18n/${lang}.ts`, import.meta.url), 'utf8').split('\n').filter(l => l.startsWith("  'partners.")).join('\n');
    assert.doesNotMatch(text, /[^\d]3 ?%/, `${lang}: no host reward on the Partners page`);
    assert.match(text, /'partners\.church\.get'/);
  }
  assert.match(partnerPoolsBrief(true), /NO 3% host reward/);
  assert.match(partnerPoolsBrief(false), /NOT open yet/);
  assert.match(POD_SIZE_BRIEF(true), /up to 50/);
  assert.match(POD_SIZE_BRIEF(false), /90 days on MutualPool or one completed pod/);
  assert.match(partnerPoolsBrief(true), /limit of 50 is per POD, never per pool/);
});
