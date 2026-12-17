// Savings tips (src/server/savingsTips.ts): schedule, content checks, the
// hand-written library, AI fallbacks, the email and unsubscribe links.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  upcomingSlots, nextSlot, dueSlot, checkTip, TIP_LIBRARY, pickLibraryTip, writeTip, tipProviders,
  unsubscribeToken, verifyUnsubscribeToken, unsubscribeUrl, renderTipEmail,
} from '../src/server/savingsTips';

const good = {
  subject: 'Pay yourself first this week',
  title: 'Save before you spend',
  body: 'When money comes in, set your savings aside first and live on the rest. It takes willpower out of the picture because you make one decision instead of many small ones through the week.\n\nStart with an amount that feels easy, even ten dollars.',
  action: 'Move your savings as soon as your next payment lands.',
};

test('sends are Mondays (commitment) and Fridays (discipline) at 9am Eastern, through daylight saving changes', () => {
  // Thu 6 Mar 2025, before the US switch to daylight time on Sun 9 Mar.
  const slots = upcomingSlots(new Date('2025-03-06T12:00:00Z'), 4);
  assert.deepEqual(slots.map(s => s.slot), ['2025-03-07', '2025-03-10', '2025-03-14', '2025-03-17']);
  assert.deepEqual(slots.map(s => s.theme), ['DISCIPLINE', 'COMMITMENT', 'DISCIPLINE', 'COMMITMENT']);
  assert.equal(slots[0].at.toISOString(), '2025-03-07T14:00:00.000Z', '9am EST = 14:00 UTC');
  assert.equal(slots[1].at.toISOString(), '2025-03-10T13:00:00.000Z', '9am EDT = 13:00 UTC');
});

test('next and due slots', () => {
  const monday9 = new Date('2025-03-10T13:00:00Z');
  assert.equal(nextSlot(new Date('2025-03-10T12:59:00Z')).slot, '2025-03-10');
  assert.equal(nextSlot(monday9).slot, '2025-03-10', 'exactly on time counts');
  assert.equal(nextSlot(new Date('2025-03-10T13:01:00Z')).slot, '2025-03-14');
  assert.equal(dueSlot(new Date('2025-03-10T12:59:00Z'))?.slot, undefined, 'nothing due before 9am (Friday was > 12h ago)');
  assert.equal(dueSlot(new Date('2025-03-10T14:00:00Z'))?.slot, '2025-03-10');
  assert.equal(dueSlot(new Date('2025-03-11T02:00:00Z')), null, 'more than 12h late: not sent');
});

test('content checks: a good tip passes; advice, links and promises do not', () => {
  assert.equal(checkTip(good).ok, true);
  const bad = (patch: Partial<typeof good>) => checkTip({ ...good, ...patch });
  assert.deepEqual(bad({ body: good.body + ' Then put it in an index fund.' }), { ok: false, reason: 'gives investment advice' });
  assert.deepEqual(bad({ action: 'Visit https://example.test to learn more.' }), { ok: false, reason: 'contains a link' });
  assert.deepEqual(bad({ body: good.body + ' This method is guaranteed to work.' }), { ok: false, reason: 'promises results' });
  assert.deepEqual(bad({ body: good.body + ' Pay off your credit card balance first.' }), { ok: false, reason: 'gives credit or loan advice' });
  assert.deepEqual(bad({ body: good.body + ' A payday loan can bridge the gap.' }), { ok: false, reason: 'gives credit or loan advice' });
  assert.equal(bad({ body: good.body + ' Do it on payday.' }).ok, true, '"payday" on its own is fine');
  assert.deepEqual(bad({ body: 'Too short.' }), { ok: false, reason: 'tip is too short' });
  assert.deepEqual(checkTip(null), { ok: false, reason: 'subject is missing or too short' });
});

test('every hand-written tip passes the checks, and both themes have several', () => {
  for (const t of TIP_LIBRARY) assert.equal(checkTip(t).ok, true, t.id);
  assert.ok(TIP_LIBRARY.filter(t => t.theme === 'COMMITMENT').length >= 6);
  assert.ok(TIP_LIBRARY.filter(t => t.theme === 'DISCIPLINE').length >= 6);
  assert.equal(new Set(TIP_LIBRARY.map(t => t.id)).size, TIP_LIBRARY.length);
});

test('library tips rotate: unused first, then the one used longest ago', () => {
  const fri = TIP_LIBRARY.filter(t => t.theme === 'DISCIPLINE').map(t => t.id);
  assert.equal(pickLibraryTip('DISCIPLINE', []).id, fri[0]);
  assert.equal(pickLibraryTip('DISCIPLINE', [fri[0]]).id, fri[1]);
  const allUsed = [...fri.slice(2), fri[0], fri[1]];
  assert.equal(pickLibraryTip('DISCIPLINE', allUsed).id, fri[2], 'oldest use');
});

test('writing a tip: AI first, the next provider when one fails or breaks the rules, the library last', async () => {
  const ok = await writeTip('COMMITMENT', [], { openai: async () => good }, ['openai', 'groq']);
  assert.equal(ok.source, 'openai');
  assert.equal(ok.title, good.title);

  const fallback = await writeTip('COMMITMENT', [], {
    openai: async () => ({ ...good, body: good.body + ' Buy some stocks.' }),
    groq: async () => { throw new Error('rate limited'); },
  }, ['openai', 'groq']);
  assert.equal(fallback.source, 'library');
  assert.match(fallback.note || '', /openai: gives investment advice; groq: rate limited/);
  assert.equal(TIP_LIBRARY.find(t => t.id === fallback.libraryId)?.theme, 'COMMITMENT');

  const repeat = await writeTip('COMMITMENT', [{ title: good.title }], { openai: async () => good }, ['openai']);
  assert.equal(repeat.source, 'library', 'a repeat of a recent tip is not used');

  const noAi = await writeTip('DISCIPLINE', [], {}, []);
  assert.equal(noAi.source, 'library');
  assert.equal(noAi.note, 'No AI provider configured');
});

test('providers: OpenAI then Groq, only with keys; "library" turns AI off', () => {
  assert.deepEqual(tipProviders({ OPENAI_API_KEY: 'x', GROQ_API_KEY: 'y' }), ['openai', 'groq']);
  assert.deepEqual(tipProviders({ GROQ_API_KEY: 'y' }), ['groq']);
  assert.deepEqual(tipProviders({ OPENAI_API_KEY: 'x', GROQ_API_KEY: 'y', SAVINGS_TIPS_AI_PROVIDER: 'groq' }), ['groq', 'openai']);
  assert.deepEqual(tipProviders({ OPENAI_API_KEY: 'x', SAVINGS_TIPS_AI_PROVIDER: 'library' }), []);
});

test('unsubscribe links are signed per member and per server', () => {
  const t = unsubscribeToken('secret-a', 'usr_1');
  assert.equal(verifyUnsubscribeToken('secret-a', 'usr_1', t), true);
  assert.equal(verifyUnsubscribeToken('secret-a', 'usr_2', t), false, 'another member');
  assert.equal(verifyUnsubscribeToken('secret-b', 'usr_1', t), false, 'another server');
  assert.equal(verifyUnsubscribeToken('secret-a', 'usr_1', t.slice(0, -1)), false);
  assert.equal(verifyUnsubscribeToken('secret-a', 'usr_1', undefined), false);
  assert.equal(unsubscribeUrl('https://themutualpool.com/', 'secret-a', 'usr_1'), `https://themutualpool.com/api/email/unsubscribe?u=usr_1&t=${t}`);
});

test('the email greets the member, ends with the action, and the footer carries the unsubscribe link', () => {
  const mail = renderTipEmail(good, 'Ana', 'https://themutualpool.com', 'https://themutualpool.com/api/email/unsubscribe?u=1&t=x');
  assert.equal(mail.subject, good.subject);
  assert.match(mail.text, /^Hi Ana,\n\nSave before you spend\n\n/);
  assert.match(mail.text, /This week: Move your savings/);
  assert.match(mail.footer, /not financial advice/);
  assert.match(mail.footer, /Unsubscribe: https:\/\/themutualpool\.com\/api\/email\/unsubscribe\?u=1&t=x$/);
  assert.deepEqual(mail.cta, { label: 'Start or manage a pod', url: 'https://themutualpool.com/?ref=savings_tip', note: 'Put it into practice with people you trust.' });
  assert.match(renderTipEmail(good, '', 'https://x.test', 'https://x.test/u').text, /^Hi there,/);
});
