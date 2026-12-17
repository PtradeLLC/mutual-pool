// Savings tips: a short email every Monday and Friday at 9am Eastern on
// building savings habits through discipline and commitment.
//
// - An AI writes each tip the day before (OpenAI, then Groq); if neither is
//   available, or the answer fails the checks below, a hand-written tip from
//   TIP_LIBRARY is used instead. Admins can read, edit or skip it in Admin Ops
//   before it goes out.
// - Mondays are about commitment (setting the week's promise), Fridays about
//   discipline (getting through the weekend's spending).
// - General education only: no investment, product, credit or tax advice, no
//   promises of results. Every email links to a one-click unsubscribe.
// server.ts holds the state, the scheduler and the routes.
import crypto from 'crypto';
import Groq from 'groq-sdk';
import { tzParts, localMidnight } from './directPay';

export const SAVINGS_TIPS_TIMEZONE = 'America/New_York';
export const SAVINGS_TIPS_SEND_HOUR = 9;
/** A draft is written this long before it's due. */
export const DRAFT_LEAD_MS = 30 * 60 * 60 * 1000;
/** A send that was missed (server down) still goes out this long after its time; later it's skipped. */
export const LATE_SEND_WINDOW_MS = 12 * 60 * 60 * 1000;

export type TipTheme = 'COMMITMENT' | 'DISCIPLINE';
export type TipStatus = 'DRAFT' | 'SENDING' | 'SENT' | 'SKIPPED';
export type TipSource = 'openai' | 'groq' | 'library' | 'admin';

export interface SavingsTip {
  id: string;
  /** Local (Eastern) date of the send, YYYY-MM-DD. */
  slot: string;
  sendAt: string;
  theme: TipTheme;
  subject: string;
  title: string;
  /** 2–4 short paragraphs. */
  body: string;
  /** One concrete thing to do this week. */
  action: string;
  source: TipSource;
  model?: string;
  libraryId?: string;
  status: TipStatus;
  createdAt: string;
  editedAt?: string;
  editedBy?: string;
  sentAt?: string;
  recipients?: number;
  skippedReason?: string;
}

export interface SavingsTipsSettings {
  id: 'savings_tips_settings';
  /** Off until an admin turns it on (Admin Ops → Savings tips). */
  enabled: boolean;
  /** When it was last turned on: only send times after this go out (no catch-up send on switch-on). */
  enabledAt?: string;
  /** Signs unsubscribe links (generated on first use; never leaves the server). */
  secret: string;
  updatedAt: string;
  updatedBy?: string;
}

export function defaultSavingsTipsSettings(now = new Date()): SavingsTipsSettings {
  return { id: 'savings_tips_settings', enabled: false, secret: crypto.randomBytes(32).toString('hex'), updatedAt: now.toISOString() };
}

// ---------------------------------------------------------------------------
// Schedule (pure)
// ---------------------------------------------------------------------------

export interface TipSlot {
  slot: string;
  at: Date;
  theme: TipTheme;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** 9am Eastern on a local date. */
function sendInstant(y: number, m: number, d: number, tz: string): Date {
  return new Date(localMidnight(y, m, d, tz).getTime() + SAVINGS_TIPS_SEND_HOUR * 60 * 60 * 1000);
}

/** Send times (Mondays and Fridays at 9am Eastern) from the local day of `from` onwards, in order. */
export function upcomingSlots(from: Date, count: number, tz = SAVINGS_TIPS_TIMEZONE): TipSlot[] {
  const p = tzParts(from, tz);
  const out: TipSlot[] = [];
  for (let i = 0; out.length < count && i < 14 * count + 14; i++) {
    const day = new Date(Date.UTC(p.y, p.m - 1, p.d + i));
    const dow = day.getUTCDay();
    if (dow !== 1 && dow !== 5) continue;
    const y = day.getUTCFullYear();
    const m = day.getUTCMonth() + 1;
    const d = day.getUTCDate();
    out.push({ slot: `${y}-${pad(m)}-${pad(d)}`, at: sendInstant(y, m, d, tz), theme: dow === 1 ? 'COMMITMENT' : 'DISCIPLINE' });
  }
  return out;
}

/** The next send at or after `now`. */
export function nextSlot(now: Date, tz = SAVINGS_TIPS_TIMEZONE): TipSlot {
  return upcomingSlots(new Date(now.getTime() - 24 * 60 * 60 * 1000), 4, tz).find(s => s.at.getTime() >= now.getTime())!;
}

/** The latest send time at or before `now`, if it was within the late-send window. */
export function dueSlot(now: Date, tz = SAVINGS_TIPS_TIMEZONE): TipSlot | null {
  const recent = upcomingSlots(new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000), 4, tz).filter(s => s.at.getTime() <= now.getTime());
  const last = recent[recent.length - 1];
  return last && now.getTime() - last.at.getTime() <= LATE_SEND_WINDOW_MS ? last : null;
}

// ---------------------------------------------------------------------------
// Content checks (pure)
// ---------------------------------------------------------------------------

export const LIMITS = { subject: 90, title: 90, body: 1400, action: 220 };

// Things a savings-habits tip must never do: give investment, credit, tax or
// product advice, promise results, or send people elsewhere.
const FORBIDDEN: Array<[RegExp, string]> = [
  [/https?:\/\/|www\.|\.com\b/i, 'contains a link'],
  [/\b(invest(ing|ment)?s?|stocks?|crypto|bitcoin|etf|index fund|401\s?\(?k\)?|ira\b|roth|bonds?|dividends?|portfolio|trading)\b/i, 'gives investment advice'],
  [/\b(loans?|borrow(ing)?|credit card balance|refinanc|payday loans?|cash advance|debt consolidation|credit score)\b/i, 'gives credit or loan advice'],
  [/\b(tax(es)? (deduction|credit|return|refund)|irs)\b/i, 'gives tax advice'],
  [/\bguarantee(d|s)?\b|\brisk[- ]free\b|\bget rich\b|\bdouble your\b/i, 'promises results'],
  [/\b(fdic|interest rate|apy|apr|earn interest)\b/i, 'talks about interest or deposit insurance'],
];

export interface TipDraft {
  subject: string;
  title: string;
  body: string;
  action: string;
}

const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, max) : '');

/** A usable tip from an AI answer or an admin's edit, or the reason it isn't. */
export function checkTip(raw: unknown): { ok: true; tip: TipDraft } | { ok: false; reason: string } {
  const r = (raw || {}) as Record<string, unknown>;
  const tip: TipDraft = {
    subject: clean(r.subject, LIMITS.subject).replace(/\n/g, ' '),
    title: clean(r.title, LIMITS.title).replace(/\n/g, ' '),
    body: clean(r.body, LIMITS.body),
    action: clean(r.action, LIMITS.action).replace(/\n/g, ' '),
  };
  if (tip.subject.length < 8) return { ok: false, reason: 'subject is missing or too short' };
  if (tip.title.length < 8) return { ok: false, reason: 'title is missing or too short' };
  if (tip.body.length < 150) return { ok: false, reason: 'tip is too short' };
  if (tip.action.length < 15) return { ok: false, reason: 'the action step is missing' };
  const all = `${tip.subject}\n${tip.title}\n${tip.body}\n${tip.action}`;
  for (const [re, why] of FORBIDDEN) if (re.test(all)) return { ok: false, reason: why };
  return { ok: true, tip };
}

// ---------------------------------------------------------------------------
// Hand-written tips (used when no AI is available, or its answer fails the checks)
// ---------------------------------------------------------------------------

export interface LibraryTip extends TipDraft {
  id: string;
  theme: TipTheme;
}

export const TIP_LIBRARY: LibraryTip[] = [
  {
    id: 'c-name-the-goal', theme: 'COMMITMENT',
    subject: 'Give your savings a name this week',
    title: 'A goal with a name is a goal you keep',
    body: "\"Save more\" is easy to put off. \"$600 for my car's new tires by March\" is not. When a goal has a name, an amount and a date, every small choice this week has something to point at.\n\nWrite yours down where you'll see it: your phone's lock screen, the fridge, the dashboard of your car. People who can see their goal are far more likely to protect it when an impulse purchase comes along.\n\nIt doesn't need to be big. A named $200 goal you reach does more for your habits than a vague $5,000 one you abandon.",
    action: 'Write one savings goal with an amount and a date, and put it somewhere you will see it every day.',
  },
  {
    id: 'c-pay-yourself-first', theme: 'COMMITMENT',
    subject: 'Pay yourself first, before the week starts',
    title: 'Save first, spend what is left',
    body: "Most of us save whatever is left at the end of the week, and most weeks there's nothing left. Flip the order: set aside your savings the moment money comes in, then live on the rest.\n\nIt works because it takes willpower out of the picture. You make one decision on payday instead of a hundred small ones through the week.\n\nStart with an amount that feels almost too easy, even $10. The habit matters more than the size; you can raise it once it feels automatic.",
    action: 'Decide the amount you will set aside as soon as your next payment lands, and move it before you spend anything else.',
  },
  {
    id: 'c-small-promise', theme: 'COMMITMENT',
    subject: 'Make a promise small enough to keep',
    title: 'Small promises build big habits',
    body: "Commitment is a muscle. Every promise you keep to yourself makes the next one easier to keep; every one you break makes the next one easier to skip.\n\nSo start with a promise you know you can keep this week. Not \"I'll stop eating out\", but \"I'll pack lunch on Tuesday and Thursday.\" Not \"I'll save $500\", but \"I'll save $25 by Sunday.\"\n\nWhen you keep it, notice it. That feeling of following through is what turns a one-off effort into who you are.",
    action: 'Choose one small, specific money promise for this week and tell one person about it.',
  },
  {
    id: 'c-accountability', theme: 'COMMITMENT',
    subject: "Tell someone what you're saving for",
    title: 'Saving is easier when someone is counting on you',
    body: "We keep promises to other people more reliably than promises to ourselves. That's why saving with others works: when your circle is expecting your payment, skipping it stops being a private decision.\n\nYou can use the same effect outside your pod. Tell a friend or family member your goal and ask them to check in with you on Fridays. A two-line text is enough.\n\nThe point isn't pressure. It's having someone who notices your progress and cheers you on.",
    action: 'Share one savings goal with someone you trust and ask them to check in with you at the end of the week.',
  },
  {
    id: 'c-plan-the-week', theme: 'COMMITMENT',
    subject: 'Five minutes on Monday saves money all week',
    title: 'Plan the week before it plans you',
    body: "Unplanned weeks are expensive weeks. When you don't know what's coming, you pay for convenience: takeout because there's no food at home, a ride because you left late, a last-minute gift.\n\nTake five minutes this morning to look ahead. What bills are due? Which days will be long? What do you already have at home that you can use?\n\nA little planning turns surprise costs into choices you made on purpose, and leaves more room for the money you've promised to save.",
    action: 'Spend five minutes today listing this week\'s bills, busy days and meals, and decide where you can avoid paying for convenience.',
  },
  {
    id: 'c-why', theme: 'COMMITMENT',
    subject: 'Remember why you started',
    title: 'Your reason is your best motivation',
    body: "Some weeks, saving feels like giving something up. That's when your reason matters most.\n\nMaybe it's a cushion so one bad week doesn't become a crisis. Maybe it's a deposit on a place of your own, or a trip home to see family. Whatever it is, the money you set aside this week is a step towards it.\n\nWhen you're tempted to skip, picture that reason as clearly as you can. It's easier to say no to something small when you remember what you're saying yes to.",
    action: 'Write down in one sentence why you are saving, and read it before your next non-essential purchase.',
  },
  {
    id: 'c-automate', theme: 'COMMITMENT',
    subject: 'Make your good habits automatic',
    title: 'Let the habit run without you',
    body: "The best savers aren't the people with the most willpower. They're the people who need it least, because they've set things up so the right choice happens on its own.\n\nThat might mean setting a phone reminder for the moment you're paid, keeping your savings somewhere you can't spend it with a tap, or adding your weekly savings to your calendar like any other appointment.\n\nEvery decision you take out of the moment is one less chance for the moment to win.",
    action: 'Set one reminder or routine this week that makes saving happen without you having to think about it.',
  },
  {
    id: 'c-celebrate', theme: 'COMMITMENT',
    subject: 'Count your wins, not just your dollars',
    title: 'Notice your progress',
    body: "It's easy to focus on how far you still have to go. But habits grow faster when you notice what's already working.\n\nLook back at the last month. Did you make a payment on time? Skip something you didn't need? Put away even a little? Those count.\n\nKeep a simple tally: a mark on a calendar for each week you kept your savings promise. A row of marks is surprisingly motivating, and you'll find you don't want to break the streak.",
    action: 'Start a simple streak: mark each week you keep your savings promise on a calendar you see every day.',
  },
  {
    id: 'd-24-hour-rule', theme: 'DISCIPLINE',
    subject: 'Try the 24-hour rule this weekend',
    title: 'Wait a day before you buy',
    body: "Weekends are when spending sneaks up on us. One easy defence: for anything that isn't essential, wait 24 hours before buying it.\n\nIf you still want it tomorrow, and it fits your plan, go ahead. Often, though, the urge fades once the moment passes, and the money stays where you meant it to.\n\nPut it in your phone's notes instead of your cart. You'll be surprised how many \"must-haves\" you've forgotten by Monday.",
    action: 'This weekend, write down anything non-essential you want to buy and decide only after 24 hours.',
  },
  {
    id: 'd-weekend-budget', theme: 'DISCIPLINE',
    subject: 'Give your weekend a spending limit',
    title: 'Decide the weekend before it starts',
    body: "It's much easier to stick to a number you chose on Friday than one you try to invent on Saturday night.\n\nBefore the weekend starts, pick a spending limit for fun and food out. It doesn't have to be strict. It just has to exist.\n\nSome people take that amount out in cash so they can see it going down; others check their balance each evening. Either way, you'll spend on purpose instead of by accident, and Monday will feel a lot better.",
    action: 'Pick a spending limit for this weekend before Saturday, and check in with it each evening.',
  },
  {
    id: 'd-small-leaks', theme: 'DISCIPLINE',
    subject: 'Find the small leaks',
    title: 'Small amounts add up faster than you think',
    body: "A few dollars here and there rarely feels like a problem. But $5 a day is $35 a week and more than $1,800 a year.\n\nLook back at last week's spending and find two or three small, regular costs you barely noticed: an extra coffee, a delivery fee, an app you forgot you pay for.\n\nYou don't have to cut them all. Choose one to drop or reduce, and move what you save to your goal. Small changes kept up are what discipline really looks like.",
    action: 'Find one small, regular cost from last week and cut or reduce it for the next two weeks.',
  },
  {
    id: 'd-shop-with-a-list', theme: 'DISCIPLINE',
    subject: 'Never shop without a list',
    title: 'A list is a promise you make before the store',
    body: "Stores are designed to make you buy more than you planned. A written list is one of the simplest ways to push back.\n\nWrite it before you leave, buy what's on it, and treat anything else as a \"next time\" item. It helps to eat before you go: hungry shoppers spend more.\n\nThe same idea works online. Decide what you need before you open the app, and close it once those things are in your cart.",
    action: 'Make a list before every shopping trip this weekend and buy only what is on it.',
  },
  {
    id: 'd-bad-week', theme: 'DISCIPLINE',
    subject: 'A bad week is not a broken habit',
    title: 'Get back on track, not back to zero',
    body: "Everyone has weeks where the plan falls apart: an unexpected bill, a slow week of work, a moment of \"I deserve this\". That doesn't undo your progress.\n\nWhat matters is the next step. Don't wait for a fresh month or a perfect week to start again. Put away whatever you can this weekend, even if it's less than usual.\n\nDiscipline isn't never slipping. It's coming back quickly when you do.",
    action: 'If this week went off plan, set aside something this weekend, however small, to keep the habit going.',
  },
  {
    id: 'd-needs-wants', theme: 'DISCIPLINE',
    subject: 'Need or want? Ask before you pay',
    title: 'One question that saves money',
    body: "Before you pay for something this weekend, ask yourself: is this a need or a want?\n\nWants aren't bad. Life should include things you enjoy. But being honest about the difference helps you choose which wants are worth it, instead of saying yes to all of them by default.\n\nTry it for a few days and you'll start to see patterns: the purchases you're glad you made, and the ones you'd happily skip next time.",
    action: 'For every purchase this weekend, quickly decide whether it is a need or a want before you pay.',
  },
  {
    id: 'd-unsubscribe', theme: 'DISCIPLINE',
    subject: 'Turn down the temptation',
    title: 'Make spending a little less convenient',
    body: "Discipline is easier when temptation is harder to reach. Shopping apps, saved cards and sale emails all make spending effortless, which is exactly the problem.\n\nThis weekend, remove a little of that convenience. Unsubscribe from a few store emails, delete a shopping app you open out of habit, or remove a saved card from a site you use too often.\n\nYou can still buy what you need. You've just added a moment to think before you do.",
    action: 'Unsubscribe from three store emails or remove one saved card from a shopping site this weekend.',
  },
  {
    id: 'd-cheap-fun', theme: 'DISCIPLINE',
    subject: 'Good weekends don\'t have to be expensive',
    title: 'Plan one free thing you will enjoy',
    body: "Saving doesn't mean staying home and feeling deprived. That approach rarely lasts.\n\nInstead, plan at least one thing this weekend that costs little or nothing and that you'll genuinely enjoy: a walk somewhere new, a game night, cooking a favourite meal with friends, a free community event.\n\nWhen your weekend has something good already planned, it's much easier to pass on the spending you didn't really want.",
    action: 'Plan one free or low-cost activity for this weekend that you are genuinely looking forward to.',
  },
];

/** A library tip for the theme, avoiding ones used most recently. */
export function pickLibraryTip(theme: TipTheme, recentLibraryIds: string[]): LibraryTip {
  const options = TIP_LIBRARY.filter(t => t.theme === theme);
  const unused = options.filter(t => !recentLibraryIds.includes(t.id));
  if (unused.length) return unused[0];
  // All used: the one used longest ago.
  return [...options].sort((a, b) => recentLibraryIds.lastIndexOf(a.id) - recentLibraryIds.lastIndexOf(b.id))[0];
}

// ---------------------------------------------------------------------------
// Writing a tip with AI
// ---------------------------------------------------------------------------

const AI_TIMEOUT_MS = 60_000;
const OPENAI_MODEL = () => process.env.SAVINGS_TIPS_OPENAI_MODEL || 'gpt-5.5';
const GROQ_MODEL = () => process.env.SAVINGS_TIPS_GROQ_MODEL || 'openai/gpt-oss-120b';

export function tipPrompt(theme: TipTheme, recentTitles: string[]): string {
  const focus = theme === 'COMMITMENT'
    ? "It's Monday. Focus on COMMITMENT: setting and keeping a savings promise for the week ahead (goals, planning, paying yourself first, accountability, remembering why)."
    : "It's Friday. Focus on DISCIPLINE: getting through the weekend without breaking the week's savings habit (impulse spending, small leaks, limits, getting back on track).";
  return `You write a short twice-weekly email for MutualPool members. MutualPool runs savings circles: a small group of people who know each other each pay a fixed amount every week, and one member receives the whole pot each week in turn. Many members are gig workers and couriers with income that changes week to week.

Write ONE practical tip on building better savings habits through discipline and commitment.
${focus}

Rules:
- Warm, plain, encouraging; second person ("you"); no jargon; no guilt or shaming.
- Practical and specific; one idea, explained simply, that works for someone with a small or uneven income.
- General habits only. Do NOT give investment, credit, loan, tax, insurance or product advice. Do NOT mention interest rates, specific banks, apps, brands or websites. No links. No promises of results.
- Do not describe how MutualPool works beyond the one-line description above, and don't invent features.
- Do not repeat these recent tips: ${recentTitles.length ? recentTitles.map(t => `"${t}"`).join(', ') : '(none yet)'}.

Return JSON only: {"subject": "email subject, under 70 characters, no emoji", "title": "headline, under 70 characters", "body": "2 or 3 short paragraphs separated by a blank line, 120 to 200 words in all", "action": "one concrete thing to do this week, one sentence"}`;
}

function parseJson(text: string): unknown {
  const s = String(text || '');
  const start = s.indexOf('{');
  const end = s.lastIndexOf('}');
  if (start < 0 || end < start) throw new Error('The model did not return JSON.');
  return JSON.parse(s.slice(start, end + 1));
}

async function openaiTip(prompt: string): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), AI_TIMEOUT_MS);
  try {
    const r = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: JSON.stringify({ model: OPENAI_MODEL(), messages: [{ role: 'user', content: prompt }], response_format: { type: 'json_object' } }),
    });
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(String(j?.error?.message || `OpenAI ${r.status}`));
    return parseJson(String(j?.choices?.[0]?.message?.content || ''));
  } finally {
    clearTimeout(timer);
  }
}

let groqClient: Groq | null = null;
async function groqTip(prompt: string): Promise<unknown> {
  if (!groqClient) groqClient = new Groq({ apiKey: process.env.GROQ_API_KEY, timeout: AI_TIMEOUT_MS, maxRetries: 1 });
  const r = await groqClient.chat.completions.create({
    model: GROQ_MODEL(),
    messages: [{ role: 'user', content: prompt }],
    response_format: { type: 'json_object' },
    temperature: 0.8,
    max_tokens: 2000,
  });
  return parseJson(r.choices?.[0]?.message?.content || '');
}

/** Providers in order. SAVINGS_TIPS_AI_PROVIDER=library (or stub) uses the hand-written tips only. */
export function tipProviders(env: NodeJS.ProcessEnv = process.env): Array<'openai' | 'groq'> {
  const forced = (env.SAVINGS_TIPS_AI_PROVIDER || '').toLowerCase();
  if (forced === 'library' || forced === 'stub') return [];
  const all: Array<'openai' | 'groq'> = ['openai', 'groq'];
  const keys = { openai: Boolean(env.OPENAI_API_KEY), groq: Boolean(env.GROQ_API_KEY) };
  const first = all.find(p => p === forced);
  return [...(first ? [first] : []), ...all.filter(p => p !== first)].filter(p => keys[p]);
}

export interface WrittenTip extends TipDraft {
  source: TipSource;
  model?: string;
  libraryId?: string;
  /** Why the AI wasn't used, if it wasn't. */
  note?: string;
}

/**
 * Write a tip for the theme: each AI provider in turn, then the library.
 * `ask` is injectable for tests.
 */
export async function writeTip(
  theme: TipTheme,
  history: Pick<SavingsTip, 'title' | 'libraryId'>[],
  ask: Partial<Record<'openai' | 'groq', (prompt: string) => Promise<unknown>>> = {},
  providers = tipProviders(),
): Promise<WrittenTip> {
  const recentTitles = history.slice(-20).map(h => h.title).filter(Boolean);
  const prompt = tipPrompt(theme, recentTitles);
  const notes: string[] = [];
  for (const p of providers) {
    try {
      const raw = await (ask[p] || (p === 'openai' ? openaiTip : groqTip))(prompt);
      const checked = checkTip(raw);
      if ('reason' in checked) { notes.push(`${p}: ${checked.reason}`); continue; }
      if (recentTitles.some(t => t.toLowerCase() === checked.tip.title.toLowerCase())) { notes.push(`${p}: repeated a recent tip`); continue; }
      return { ...checked.tip, source: p, model: p === 'openai' ? OPENAI_MODEL() : GROQ_MODEL() };
    } catch (err) {
      notes.push(`${p}: ${err instanceof Error ? err.message.slice(0, 160) : 'failed'}`);
    }
  }
  const lib = pickLibraryTip(theme, history.map(h => h.libraryId).filter((x): x is string => Boolean(x)));
  const { id, theme: _t, ...draft } = lib;
  return { ...draft, source: 'library', libraryId: id, note: notes.length ? notes.join('; ') : providers.length ? undefined : 'No AI provider configured' };
}

// ---------------------------------------------------------------------------
// Email and unsubscribe
// ---------------------------------------------------------------------------

/** Signature on a member's unsubscribe link. */
export function unsubscribeToken(secret: string, userId: string): string {
  return crypto.createHmac('sha256', secret).update(`savings-tips:${userId}`).digest('base64url').slice(0, 32);
}

export function verifyUnsubscribeToken(secret: string, userId: string, token: unknown): boolean {
  if (typeof token !== 'string' || !userId) return false;
  const expected = Buffer.from(unsubscribeToken(secret, userId));
  const given = Buffer.from(token);
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
}

export function unsubscribeUrl(siteUrl: string, secret: string, userId: string): string {
  return `${siteUrl.replace(/\/+$/, '')}/api/email/unsubscribe?u=${encodeURIComponent(userId)}&t=${unsubscribeToken(secret, userId)}`;
}

/**
 * Where the email's button goes: the member's dashboard (their pods, and
 * Create Pod). Opens the iOS/Android app when installed (src/server/appLinks.ts);
 * signed-out members are asked to sign in (src/App.tsx).
 */
export function podsLink(siteUrl: string): string {
  return `${siteUrl.replace(/\/+$/, '')}/?ref=savings_tip`;
}

export function renderTipEmail(tip: Pick<SavingsTip, 'subject' | 'title' | 'body' | 'action'>, firstName: string, siteUrl: string, unsubscribe: string): { subject: string; text: string; footer: string; cta: { label: string; url: string; note: string } } {
  const name = (firstName || '').trim() || 'there';
  const text = `Hi ${name},\n\n${tip.title}\n\n${tip.body}\n\nThis week: ${tip.action}\n\nKeep going,\nThe MutualPool team`;
  const footer = `You're getting savings tips on Mondays and Fridays as a MutualPool member. General tips about saving habits, not financial advice. Unsubscribe: ${unsubscribe}`;
  const cta = { label: 'Start or manage a pod', url: podsLink(siteUrl), note: 'Put it into practice with people you trust.' };
  return { subject: tip.subject, text, footer, cta };
}
