// Partner Pools: rules shared by the server and the unit tests. See
// PARTNER_POOLS_SPEC.md for the decisions behind them.
//
// An admin approves an organization (an employer, a church, a union) and opens
// a pool for its people. They join through a private link; pods fill one after
// another and all start together when sign-up closes, split evenly, so nobody
// is left in a tiny last pod. Built on the Creator Pools engine and the live
// Direct Pay rules. Pure functions only: no I/O, no server state.
import crypto from 'crypto';
import { FEES } from '../lib/legal';
import { MAX_PARTNER_POD_SIZE, type DepositTier, type PartnerOrg } from '../types';
import { HANDLE_PATTERN, handleProblem } from './creatorPools';

export const PARTNER_POD_SIZE_DEFAULT = 20;
export const PARTNER_POD_SIZE_MIN = 5;
export const PARTNER_POD_SIZE_MAX = MAX_PARTNER_POD_SIZE;
export const PARTNER_DEPOSITS: readonly DepositTier[] = [5, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
/** Pilot: the most people one pool can take. */
export const PARTNER_MEMBER_CAP = 100;
export const PARTNER_ENROLLMENT_DAYS_DEFAULT = 14;
export const PARTNER_ENROLLMENT_DAYS_MAX = 56;
export const PARTNER_AGREEMENT_VERSION = 'partner-pool-2026-12';

/** Off until PARTNER_POOLS_ENABLED=true (the owner's decision, after a lawyer's review). */
export function partnerPoolsEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return String(env.PARTNER_POOLS_ENABLED || '').toLowerCase() === 'true';
}

/**
 * How many members each pod starts with: as few pods as possible, none over
 * `podSize`, and sizes that differ by at most one (45 in pods of 20: 15, 15, 15).
 * Empty when there aren't two people to save together.
 */
export function evenSplit(total: number, podSize: number): number[] {
  if (total < 2 || podSize < 2) return [];
  const count = Math.ceil(total / podSize);
  const base = Math.floor(total / count);
  const extra = total % count;
  return Array.from({ length: count }, (_, i) => base + (i < extra ? 1 : 0));
}

// No 0/O, 1/I/L: people copy these from posters.
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function newJoinCode(): string {
  return Array.from({ length: 10 }, () => CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)]).join('');
}
export const normalizeJoinCode = (raw: unknown): string => String(raw ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20);

// Anyone can have an address at these, so they can't show someone belongs.
const PUBLIC_EMAIL_DOMAINS = new Set(['gmail.com', 'googlemail.com', 'yahoo.com', 'ymail.com', 'outlook.com', 'hotmail.com', 'live.com', 'msn.com',
  'icloud.com', 'me.com', 'mac.com', 'aol.com', 'proton.me', 'protonmail.com', 'gmx.com', 'mail.com', 'zoho.com', 'privaterelay.appleid.com']);

/** Work email domains from what an admin typed (a list, or text with commas), or what is wrong with them. */
export function parseEmailDomains(raw: unknown): { domains: string[]; problem?: string } {
  const parts = (Array.isArray(raw) ? raw.map(String) : String(raw ?? '').split(/[\s,;]+/))
    .map(d => d.trim().toLowerCase().replace(/^@/, '')).filter(Boolean);
  const domains = Array.from(new Set(parts)).slice(0, 10);
  for (const d of domains) {
    if (!/^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(d)) return { domains: [], problem: `"${d}" isn't an email domain. Use the part after the @, like example.com.` };
    if (PUBLIC_EMAIL_DOMAINS.has(d)) return { domains: [], problem: `Anyone can have a ${d} address, so it can't be used as a work email. Use the join code instead.` };
  }
  return { domains };
}

/** A free link name from the organization's name ("Harbor Hotels, Inc." gives harbor_hotels_inc). */
export function suggestHandle(name: string, taken: (handle: string) => boolean): string {
  const base = name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 24).replace(/^_+|_+$/g, '') || 'group';
  const ok = (h: string) => HANDLE_PATTERN.test(h) && !handleProblem(h) && !taken(h);
  if (ok(base)) return base;
  for (let i = 2; i < 1000; i += 1) if (ok(`${base}_${i}`)) return `${base}_${i}`;
  return `group_${crypto.randomBytes(4).toString('hex')}`;
}

type Viewer = { email?: string; emailVerified?: boolean };

/** How a person shows they belong to the organization, or null. */
export function partnerAccess(org: Pick<PartnerOrg, 'joinCode' | 'emailDomains'>, code: unknown, viewer?: Viewer | null): 'CODE' | 'EMAIL' | null {
  if (org.joinCode && normalizeJoinCode(code) === org.joinCode) return 'CODE';
  const domain = viewer?.emailVerified ? String(viewer.email || '').toLowerCase().split('@')[1] : '';
  return domain && org.emailDomains.includes(domain) ? 'EMAIL' : null;
}

/** The organization's contact: sees totals and the link, never a member. */
export function isPartnerContact(org: Pick<PartnerOrg, 'contactEmail'>, viewer?: Viewer | null): boolean {
  return Boolean(viewer?.emailVerified && viewer.email && viewer.email.toLowerCase() === org.contactEmail.toLowerCase());
}

/** The agreement a member signs when taking a seat; its hash is kept with their signature. */
export function partnerPoolAgreementText(input: { orgName: string; depositTier: number; podSize: number }): string {
  const usd = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const pct = (r: number) => `${Math.round(r * 100)}%`;
  const amount = input.depositTier;
  const payers = input.podSize - 1;
  const org = input.orgName;
  return [
    `MutualPool Partner Pool Agreement (${PARTNER_AGREEMENT_VERSION})`,
    '',
    `1. How it works. I join a savings pod of up to ${input.podSize} people from ${org}'s group. Each week every member except that week's recipient pays the recipient ${usd(amount)}. In a pod of ${input.podSize} I make ${payers} payments over ${input.podSize} weeks, and in my payout week I receive ${payers} (${usd(amount * payers)} before fees). A bigger pod means a bigger payout, but also more payments and possibly a longer wait: whoever is paid last waits until the final week.`,
    `2. My choice. Joining is voluntary and is not a condition of my job, membership or standing with ${org}. ${org} is not a party to this agreement, does not run the pods, does not guarantee any payment and earns nothing from them.`,
    `3. We pay each other directly, with Cash App, Venmo, PayPal or Zelle. MutualPool and ${org} never receive, hold or move this money, and nothing is taken from my pay. I pay only the member and account shown on the pod page. A payment counts once the recipient confirms it, or MutualPool confirms it after a review.`,
    `4. Deadlines. Each week opens on Friday and is due by the end of Thursday, Eastern Time. I commit to paying every week until the pod ends, including after I have received my own payout.`,
    `5. Confirming honestly. I mark a payment as sent only when I have sent it, and in my payout week I confirm each payment that arrives.`,
    `6. The start. Taking my seat is free. All of the group's pods start together when sign-up closes. People are then split evenly between pods, so I may be placed in a different pod from the one I first saw, and my pod may have fewer than ${input.podSize} members (at least 2), which means fewer payments and a smaller payout. If it doesn't start, I owe nothing. I can leave before it starts. If I no longer meet the joining requirements when it starts, my seat is released.`,
    `7. Payout order. It is drawn when the pod starts: members with a completed pod first, then members with 90+ days on MutualPool, then everyone else, at random within each group. ${org} has no say in it. I can swap payout weeks with another member if they agree.`,
    `8. Missed payments. If I haven't paid 48 hours after the deadline, I am removed from the pod and my account is restricted. MutualPool's safety net pays the recipient the missed amount, less the ${pct(FEES.payoutFeeRate)} platform fee, and I owe that payment to MutualPool. If I had already received my payout, the safety net also pays each later recipient the payment I would have made, and I owe all of it to MutualPool. A recipient needs a Stripe payout account to receive a safety-net payment. The pod continues with one member fewer. Leaving ${org} does not end what I owe.`,
    `9. MutualPool's fees. A ${pct(FEES.depositFeeRate)} safety-net fee on each payment I owe (${usd(amount * FEES.depositFeeRate)} a week), including one I miss, and a ${pct(FEES.payoutFeeRate)} platform fee on the payments I confirm in my payout week. Both are billed on Fridays to my card or bank on file, never in advance. The safety-net fee funds a safety net shared by all Direct Pay pods and is not refundable.`,
    `10. I authorize MutualPool to charge my card or bank on file for its fees and for amounts I owe it under this agreement.`,
    `11. What others see. The other members of my pod see my name, photo, payment status and payment record. My payout accounts are shown only to the members who are due to pay me. MutualPool shows ${org} only totals: how many people joined and how many pods are running. MutualPool does not tell ${org} who joined, who is behind or when anyone is paid. Coworkers in my pod can see my payments as any member can.`,
  ].join('\n');
}
