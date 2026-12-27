// OpenAI helpers behind Lainie and the gear photo checks: reading replies
// (src/server/openaiText.ts) and checking what the voice said (src/server/openaiVoice.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openaiJsonReply, parseGearVerdict, pickJson } from '../src/server/openaiText';
import { pickFemaleVoice } from '../src/utils/audioPlayer';
import { LAINIE_VOICES, lainieVoice, speak, spokenMatches, type SpokenClip } from '../src/server/openaiVoice';

const isAnswer = (v: any) => Boolean(v?.spokenText);

test('the answer is found among reasoning, fences, prose and other objects', () => {
  const answer = '{"spokenText":"Use {braces} and \\"quotes\\".","navigationAction":{"type":"X"}}';
  for (const reply of [
    answer,
    '```json\n' + answer + '\n```',
    '<think>{"spokenText":"draft"}</think>\n' + answer,
    '{"language":"en","topic":"creator pools"}\n' + answer, // what Groq returned on 2026-12-26
    'Here you go: ' + answer + ' Hope that helps {smile}',
  ]) assert.equal(pickJson(reply, isAnswer).spokenText, 'Use {braces} and "quotes".', reply);
  for (const bad of ['', 'no json', '{"spokenText":"cut o', '{"other":1}']) assert.throws(() => pickJson(bad, isAnswer), bad);
});

test('gear is verified only when the model clearly says so', () => {
  const v = (o: object) => parseGearVerdict(JSON.stringify(o));
  assert.equal(v({ matched: true, status: 'VERIFIED', confidenceScore: 91, detectedBrand: 'Acme' }).status, 'VERIFIED');
  assert.equal(v({ matched: true, status: 'REJECTED' }).matched, false, 'contradictory: not verified');
  assert.equal(v({ matched: false, status: 'VERIFIED' }).status, 'REJECTED');
  assert.equal(v({ matched: false, status: 'REJECTED', confidenceScore: 500 }).confidenceScore, 100);
  for (const bad of ['', '{}', '{"matched":"true","status":"VERIFIED"}', '{"matched":true}', 'VERIFIED']) assert.throws(() => parseGearVerdict(bad), bad);
});

test('a refused OpenAI call carries its status, so billing problems are reported', async () => {
  const saved = { key: process.env.OPENAI_API_KEY, fetch: globalThis.fetch };
  try {
    process.env.OPENAI_API_KEY = 'test';
    globalThis.fetch = (async () => new Response(JSON.stringify({ error: { message: 'You exceeded your current quota' } }), { status: 429 })) as typeof fetch;
    await assert.rejects(openaiJsonReply([{ role: 'user', content: 'hi' }]), (e: any) => e.status === 429 && /quota/.test(e.message));
    delete process.env.OPENAI_API_KEY;
    await assert.rejects(openaiJsonReply([{ role: 'user', content: 'hi' }]), /not set/);
  } finally {
    globalThis.fetch = saved.fetch;
    if (saved.key === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = saved.key;
  }
});

test('the voice must say the text: same numbers, nearly the same words', () => {
  const script = "In a pod of 10 at $20 a week you'd receive $1,180.00, less our 10% fee.";
  assert.ok(spokenMatches(script, script));
  assert.ok(spokenMatches(script, "In a pod of 10 at 20 dollars a week, you'd receive 1180 dollars, less our 10 percent fee."));
  assert.ok(spokenMatches('Recibirías $180, menos el 10%.', 'Recibirías 180 dólares, menos el 10 por ciento.'));
  assert.ok(spokenMatches('Vous recevrez 180 $, moins 10 %.', 'Vous recevrez 180 $, moins 10 pour cent.'));
  assert.ok(spokenMatches('You receive $450 from the nine other members.', 'You receive $450 from the 9 other members.'));
  assert.ok(!spokenMatches('from the nine other members', 'from the 8 other members'));
  assert.ok(!spokenMatches(script, script.replace('$20', '$30')), 'a wrong amount');
  assert.ok(!spokenMatches(script, script.replace('10%', '')), 'a missing amount');
  assert.ok(!spokenMatches('How do I get paid?', 'You get paid by Cash App or Venmo.'), 'answered instead of read');
  assert.ok(!spokenMatches('Members pay each other every week.', 'Sure! Here it is. Members pay each other every week. Anything else?'), 'added words');
  assert.ok(!spokenMatches('Hello', ''));
});

test('a clip that strays is discarded: one more try, then the browser voice', async () => {
  const clip = (transcript: string): SpokenClip => ({ audioBase64: 'AA==', transcript, voice: 'marin', model: 'm' });
  let calls = 0;
  const second = await speak('You owe $20.', 'marin', 'en', async () => clip(++calls === 1 ? 'You owe $30.' : 'You owe $20.'));
  assert.equal(second.transcript, 'You owe $20.');
  assert.equal(calls, 2);
  calls = 0;
  await assert.rejects(speak('You owe $20.', 'marin', 'en', async () => { calls++; return clip('You owe $30.'); }));
  assert.equal(calls, 2);
});

test('the voices in Lainie\'s settings are the ones the server accepts', () => {
  const ui = readFileSync(new URL('../src/components/VoiceAgent.tsx', import.meta.url), 'utf8');
  const ids = [...ui.slice(ui.indexOf('const VOICE_OPTIONS')).split('];')[0].matchAll(/id: '(\w+)'/g)].map(m => m[1]);
  assert.deepEqual([...ids].sort(), [...LAINIE_VOICES].sort());
  assert.equal(lainieVoice('Zephyr'), 'marin', 'an old saved voice falls back to the default');
});

test("the device's backup voice is female and in the member's language", () => {
  const v = (name: string, lang: string) => ({ name, lang });
  const voices = [
    v('Alex', 'en-US'), v('Google UK English Male', 'en-GB'), v('Samantha', 'en-US'),
    v('Jorge', 'es-ES'), v('M\u00f3nica', 'es-ES'), v('Thomas', 'fr-FR'), v('Am\u00e9lie', 'fr-CA'),
  ];
  assert.equal(pickFemaleVoice(voices, 'en')?.name, 'Samantha');
  assert.equal(pickFemaleVoice(voices, 'es')?.name, 'M\u00f3nica');
  assert.equal(pickFemaleVoice(voices, 'fr')?.name, 'Am\u00e9lie');
  assert.equal(pickFemaleVoice([v('Microsoft David - English', 'en-US'), v('Microsoft Zira - English', 'en-US')], 'en')?.name, 'Microsoft Zira - English');
  assert.equal(pickFemaleVoice(voices, 'pt'), undefined, 'the device picks by language');
  assert.deepEqual([...LAINIE_VOICES], ['marin', 'coral', 'sage']);
});
