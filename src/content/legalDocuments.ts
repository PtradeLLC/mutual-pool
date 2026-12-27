// The Privacy Policy and Terms of Service as data, so the same text is rendered
// by the server as standalone HTML pages (/privacy, /terms — linkable from
// Stripe, app stores, email) and by the in-app modals.
//
// Inline markup supported in strings: **bold** and [label](url).
// Shared by the browser and the server: no React, no DOM, no Node APIs.

import { FEES, GOVERNING_LAW_STATE, PRIVACY_VERSION, SUPPORT_EMAIL, TERMS_VERSION } from '../lib/legal';

export interface LegalSection {
  title: string;
  paragraphs?: string[];
  bullets?: string[];
  // Paragraph shown after the bullets.
  after?: string;
}

export interface LegalDocument {
  slug: 'privacy' | 'terms';
  title: string;
  heading: string;
  version: string;
  intro: string;
  sections: LegalSection[];
  contact: string;
}

export interface LegalContext {
  entity: string;
  supportEmail?: string;
  retentionYears?: number;
  governingLawState?: string;
  // Only true once member funds are held in Stripe Treasury accounts.
  treasuryEnabled?: boolean;
  // Direct Pay: members pay each other directly; MutualPool holds no member money.
  directPay?: boolean;
}

export type InlineToken =
  | { type: 'text'; text: string }
  | { type: 'bold'; text: string }
  | { type: 'link'; text: string; href: string };

// Parse **bold**, [label](url) and bare email addresses into tokens.
export function parseInline(text: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  const re = /\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)]+)\)|([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) tokens.push({ type: 'text', text: text.slice(last, m.index) });
    if (m[1] !== undefined) tokens.push({ type: 'bold', text: m[1] });
    else if (m[2] !== undefined) tokens.push({ type: 'link', text: m[2], href: m[3] });
    else tokens.push({ type: 'link', text: m[4], href: `mailto:${m[4]}` });
    last = m.index + m[0].length;
  }
  if (last < text.length) tokens.push({ type: 'text', text: text.slice(last) });
  return tokens;
}

const pct = (rate: number) => `${Math.round(rate * 100)}%`;

export function getPrivacyPolicy(ctx: LegalContext): LegalDocument {
  const email = ctx.supportEmail || SUPPORT_EMAIL;
  const years = ctx.retentionYears || 7;
  const custody = ctx.treasuryEnabled
    ? 'Your Treasury balance is held in a Stripe Treasury financial account in your name.'
    : 'Your Treasury balance is our record of funds we hold for you in MutualPool\'s account with Stripe; it is not a bank account in your name.';
  return {
    slug: 'privacy',
    title: 'Privacy Policy',
    heading: 'How MutualPool handles your information',
    version: PRIVACY_VERSION,
    intro: `MutualPool is operated by **${ctx.entity}** ("MutualPool", "we"). This policy explains what we collect when you use the MutualPool app and website, why we collect it, who we share it with, and the choices you have. We don't sell your personal information, and we only collect what the service needs to work.`,
    sections: [
      {
        title: 'Information we collect',
        paragraphs: [
          '**Account details.** When you sign up we collect your name, email address and, if you use them, your phone number or Google profile (name and photo). Sign-in is handled by Firebase Authentication.',
          '**Profile choices.** The gig platform you work for, your city, the name your community uses for a savings circle (for example "Tanda" or "Susu"), the app language you choose and your device\'s language setting.',
          '**Identity and payout details.** Identity verification and bank-account collection are done by Stripe through its secure onboarding. Stripe tells us whether you\'re verified, the name of your bank and the last four digits of the account, and a non-reversible "fingerprint" of the account that we use only to stop the same person opening several accounts. We never see your full bank account number, card number or government ID.',
          '**Bank debit authorization.** Before you create or join a pod you authorize bank debits through Stripe. Stripe gives us a reference to that authorization, the name of the bank and the last four digits and fingerprint of the account you chose, and the status of each debit we request. We use it only to collect amounts you owe under the Terms of Service, and we record each debit in the audit log.',
          `**Payments and balances.** Deposits and withdrawals are processed by Stripe. We keep records of amounts, dates, status and Stripe reference numbers, and we maintain your Treasury balance and transaction history. ${custody}`,
          '**Pod activity.** The pods you create or join, your position in the rotation, deposits, payouts, spot-swap requests and votes, and hardship requests together with the reason you give.',
          '**People you invite.** When you invite someone to a pod we store the name and email address or phone number you enter, so the pod can recognise them if they join. We use it for nothing else, delete it when the pod completes if they never joined, and anyone who was invited can ask us to remove their details at any time.',
          '**Brand-campaign shifts.** If you take part in a sponsored campaign: the photos you take of yourself wearing campaign gear, the start and end times of your shift, the neighbourhood you select, and the results of each gear check. When you enroll in a campaign, the shipping address and clothing sizes you enter, so we can send you the campaign gear; only MutualPool staff who ship gear can see them. We do not collect your device\'s GPS location; if that ever changes we will update this policy and ask for your permission first.',
          '**Messages and support.** Pod and direct chat messages, questions you ask the Lainie voice guide, and messages you send to support.',
          '**Perks and partners.** Perks you redeem; and, if you submit an offer or a campaign inquiry as a business, the contact details you provide.',
          '**Technical information.** Your IP address and request logs (used for security and rate limiting), browser type, and basic usage records such as sign-in times. We keep an audit log of actions that affect money in a pod.',
          '**App health and usage.** To find and fix problems and make the app easier to use, the app sends us: errors you run into (the error message, the screen you were on, the last few buttons you tapped, your browser and device type, and the app version); which screens are opened; and when you reach key steps such as verifying your identity or joining a pod. We never record what you type into forms, and we mask email addresses and long numbers before anything is sent. This data stays with MutualPool and is not shared with analytics or advertising companies. If you answer a "Was this easy?" question or report a problem, we keep your answer with the screen it relates to.',
        ],
      },
      {
        title: 'How we use it',
        bullets: [
          'To run the service: form pods, collect deposits, make payouts, keep balances and send notifications.',
          'To verify who you are and prevent fraud, including detecting duplicate accounts and reviewing hardship requests for signs of abuse.',
          'To process payments and withdrawals through Stripe.',
          'To confirm you are wearing campaign gear during sponsored shifts, using automated image analysis (see "Automated gear checks and AI").',
          'To answer your questions through support and the voice guide.',
          'To meet legal obligations such as tax reporting, anti-money-laundering rules and responding to lawful requests.',
          'To understand which languages and communities use MutualPool, so we can decide which translations to add. We look at this in aggregate.',
          'To find errors and the steps where people get stuck, and to fix them. We look at this in aggregate.',
        ],
      },
      {
        title: 'Who we share it with',
        bullets: [
          '**Stripe** — identity verification, bank accounts, deposits, withdrawals. Stripe\'s own privacy policy applies to the information it collects from you directly.',
          '**Google (Firebase)** — sign-in and the database where your account and pod records are stored.',
          '**OpenAI** — automated analysis of campaign gear photos, answers to the questions you ask the voice guide, and the guide\'s spoken voice. **Groq** does the photo analysis and answers when OpenAI is unavailable.',
          '**Fourthwall** — if sponsored gear is shipped to you, the name and address needed to deliver it.',
          '**Other members of your pod** — they can see your display name, photo, platform, rotation slot, whether you have deposited, and your email address, as pod members need to coordinate with each other. People who are not in your pod see only your display name, photo and platform.',
          '**Brand partners** — for shifts on their campaign, your display name, shift times, neighbourhood and whether gear checks passed. They do not receive your photos, contact details or financial information.',
          '**Our hosting and infrastructure providers** — who process data on our behalf under contract.',
          '**Authorities and advisers** — when the law requires it, to protect members from fraud, or to enforce our agreements.',
        ],
        after: 'We don\'t sell your personal information and we don\'t share it with advertisers for their own marketing.',
      },
      {
        title: 'Automated gear checks and AI',
        paragraphs: [
          'During a sponsored shift the app asks for selfies at random times. Each photo is sent to an automated image-analysis service (OpenAI, with Groq as a fallback) which reports whether the campaign gear is visible. The result decides whether the shift\'s payout is released. Photos are used only for this purpose and are kept as part of the shift record. Questions you type or speak to the voice guide are sent to OpenAI (or Groq, as a fallback) to generate an answer, together with basic account context such as your first name and balance. The guide\'s voice is generated by AI; it is not a recording of a person. We don\'t use your photos or questions to train our own models.',
          'If you believe an automated gear check was wrong, contact support and a person will review it.',
        ],
      },
      {
        title: 'How long we keep it',
        paragraphs: [
          `Financial records — balances, deposits, payouts, pod membership, identity-verification status and related audit logs — are kept for **${years} years** after the activity, as tax and anti-money-laundering rules require. Chat messages, shift photos and support correspondence are kept while your account is open and for up to one year afterwards, unless they form part of a financial record. If you close your account we delete or anonymise everything else within 90 days.`,
        ],
      },
      {
        title: 'Your choices and rights',
        bullets: [
          'You can see and update your name, photo, platform, city and savings-circle name in Edit Profile, and change your language at any time.',
          'You can turn off app health and usage data in Edit Profile ("Share anonymous usage and error data"). When you turn it off we stop recording it and remove the usage steps we had linked to your account.',
          'You can delete your account yourself at any time in Edit Profile ("Delete account"); see themutualpool.com/account-deletion.html. Your sign-in and personal details are removed straight away, your name is replaced with "Deleted member" in other members\' history, and we keep only the financial records and fraud-prevention information described above. If you are still in a pod that has not finished, or money is owed either way, the app asks you to settle it first.',
          'You can ask us for a copy of the personal information we hold about you, ask us to correct it, or ask us to delete it, subject to the retention periods above and to any pod you are still part of.',
          'We send transactional messages (pod activity, payments, verification, shift checks) by in-app notification and email, and by SMS if you signed up with a phone number. You can turn off push notifications in your device settings. We do not send marketing messages without your consent.',
          'Depending on where you live you may have additional rights, such as those under the California Consumer Privacy Act. We honour these for everyone regardless of location.',
        ],
        after: `To make a request, email ${email} from the address on your account. We'll respond within 30 days.`,
      },
      {
        title: 'Cookies and local storage',
        paragraphs: [
          'We don\'t use advertising trackers or third-party analytics cookies. The app stores your preferences (language, country, chosen tradition name), a cached copy of your pod list, and a random device identifier used only for app health and usage data in your browser\'s local storage; you can clear this through your browser. Firebase and Stripe set the cookies they need to keep you signed in and to protect against fraud.',
        ],
      },
      {
        title: 'Where your information is processed',
        paragraphs: [
          'MutualPool runs on servers in the United States, and our providers (Stripe, Google, OpenAI, Groq) process data there and in other countries where they operate. If you use MutualPool from outside the United States, your information will be transferred to and processed in the United States.',
        ],
      },
      {
        title: 'Security',
        paragraphs: [
          'All traffic is encrypted in transit. Card and bank details are entered directly with Stripe and never touch our servers. Access to member data inside MutualPool is restricted to staff who need it, every money-related action is written to an audit log, and we apply rate limits and automated checks against abuse. No system is perfectly secure, so if you suspect your account has been accessed without permission, contact us straight away.',
        ],
      },
      {
        title: 'Children',
        paragraphs: [
          'MutualPool is for people aged 18 and over who work with delivery or rideshare platforms. We don\'t knowingly collect information from anyone under 18; if you believe we have, contact us and we\'ll delete it.',
        ],
      },
      {
        title: 'Changes to this policy',
        paragraphs: [
          'When we change this policy we\'ll update the version at the top and, for significant changes, tell you in the app or by email before they take effect.',
        ],
      },
    ],
    contact: `Questions about privacy: ${email} · ${ctx.entity}`,
  };
}

export function getTermsOfService(ctx: LegalContext): LegalDocument {
  const email = ctx.supportEmail || SUPPORT_EMAIL;
  const state = ctx.governingLawState || GOVERNING_LAW_STATE;
  const balance = ctx.treasuryEnabled
    ? '**Balances are held with Stripe Treasury.** Your Treasury balance is held in a Stripe Treasury financial account in your name, provided by Stripe\'s partner bank.'
    : '**Balances are a record, not a bank deposit.** Your Treasury balance is our record of funds we hold for you in MutualPool\'s account with Stripe. It is not a deposit account in your name and it is not FDIC insured.';
  const doc: LegalDocument = {
    slug: 'terms',
    title: 'Terms of Service',
    heading: 'MutualPool Terms of Service',
    version: TERMS_VERSION,
    intro: `These terms are an agreement between you and **${ctx.entity}** ("MutualPool", "we"). By creating an account or using MutualPool you agree to them, to our [Privacy Policy](/privacy), and to the Pod Agreement shown whenever you join a pod. Please read them: they explain what you're committing to when you join a savings pod, how fees work, and what happens if a member stops paying.`,
    sections: [
      {
        title: 'Who can use MutualPool',
        bullets: [
          'You must be at least 18, live in the United States, and work with (or be eligible to work with) a delivery or rideshare platform.',
          'One account per person. We verify identity through Stripe, and we may close duplicate accounts and withhold any benefit obtained through them.',
          'You must give accurate information and keep your sign-in details private. You are responsible for everything done through your account until you tell us it has been compromised.',
          'Businesses that submit perks or run brand campaigns ("partners") accept these terms on behalf of the business (see "Partners and advertisers").',
        ],
      },
      {
        title: 'What MutualPool is, and what it is not',
        paragraphs: [
          'MutualPool is software that lets groups of gig workers run a rotating savings pod: each member deposits the same amount every week, and each week one member receives the pot, in a fixed order, until everyone has had a turn.',
        ],
        bullets: [
          '**Not a bank, lender or investment.** Pods pay no interest and are not investments. We don\'t lend you money (the hardship fund is an advance against your own future payouts, not a loan product).',
          balance,
          '**Not an employer.** Taking part in brand campaigns is as an independent contractor.',
          '**Members rely on each other.** Whether every member of your pod keeps paying is not something we can guarantee; "Missed deposits, defaults and what we may do" explains the protections and their limits.',
        ],
      },
      {
        title: 'Your Treasury balance, deposits and withdrawals',
        bullets: [
          'Deposits are made through Stripe. Funds appear in your balance only after Stripe confirms the payment.',
          'You can withdraw your available balance to the bank account you verified with Stripe. Withdrawals have no MutualPool fee; your bank may take 1–3 business days to post them.',
          'We may hold or reverse funds that are the subject of a chargeback, refund, fraud review or legal requirement, and we may delay withdrawals of recently deposited funds while a payment is still contestable.',
          'Your weekly pod deposits are taken from your balance automatically on the schedule in the Pod Agreement. Keep enough balance to cover them.',
          '**Bank debit authorization.** Before you create or join a pod you authorize MutualPool, through Stripe, to debit your linked bank account for amounts you owe under these terms and your Pod Agreement: a weekly deposit your balance could not cover, anything advanced on your behalf, and the remaining deposits you committed to if you leave or are removed from a pod after receiving its payout. We tell you in the app before each debit. You can revoke the authorization by contacting support; revoking it does not cancel what you owe, and you can\'t create or join pods without it.',
          'If a payment to you was made in error, you agree we may deduct it from your balance or future payouts.',
        ],
      },
      {
        title: 'Pods',
        bullets: [
          'When you create or join a pod you commit to making the weekly deposit for the full length of the cycle (one week per member), even after you have received your payout.',
          'The rotation order is set when the creator locks the pod and cannot be changed except by a mutual swap or a reprioritization vote, both described in the Pod Agreement. Decisions reached that way are binding on all members.',
          'Pod size follows your track record. Until you have completed a pod you can join pods with a total pot of up to $1,000; the limit rises to $2,500 after one completed pod, $5,000 after two, and is removed after three. A pod where you missed a deposit does not count, and an unresolved missed deposit returns you to the first limit until it is settled.',
          'The first half of each rotation goes to the members with the longest track record: completed pods first, then at least 90 days on MutualPool, then newer members. In pods with a pot over $1,000 those slots are only held by members with a completed pod or 90 days\' tenure. A swap or vote can\'t move a member ahead of a more established one in the early half.',
          'The pod creator takes the final payout slot and receives the host reward for doing so; if they trade that slot, the reward goes with it.',
          'You can only leave a pod once every member has received a payout.',
          'A pod is a group of the members in it, not a product we sell. Other members can see your name, photo, platform and payment status within the pod.',
        ],
      },
      {
        title: 'Fees',
        paragraphs: ['These are the only amounts taken from members beyond their deposits:'],
        bullets: [
          `**Contingency buffer contribution: ${pct(FEES.depositFeeRate)}** of each weekly deposit, taken with the deposit. It is not a MutualPool fee: it goes into your pod's own contingency buffer, which covers a member's missed deposit so the week's payout stays whole. When the pod completes, whatever the buffer did not need is refunded to the members in proportion to the deposits they made.`,
          `**Payout fee: ${pct(FEES.payoutFeeRate)}** of each rotation payout, deducted before the payout is credited. ${pct(FEES.hostRewardRate)} of the pot goes to the member holding the final slot (normally the creator) as the host reward; the rest goes to MutualPool.`,
          `**Hardship repayment fee: ${pct(FEES.hardshipRepaymentFeeRate)}** of a hardship advance, added when you repay it.`,
        ],
        after: 'We may change fees with at least 30 days\' notice in the app; changes apply to pods that start after the notice period.',
      },
      {
        title: 'Missed deposits, defaults and what we may do',
        bullets: [
          'If your balance can\'t cover a deposit, the pod draws on its contingency buffer (the welcome match plus the members\' 5% contributions) or on MutualPool\'s escrow so the week\'s payout still happens. Any amount advanced on your behalf becomes money you owe.',
          'We may deduct what you owe from your balance, from any future payout in any pod, and, under your bank debit authorization, from your linked bank account.',
          'A member who misses deposits may be given a grace period, removed from the pod, or both, as described in the Pod Agreement.',
          'A member who receives a payout and then stops depositing is in default of this agreement. We may suspend their account, keep any balance to cover the shortfall, pursue the amount owed, and share the default with other members of the pod.',
          'We are not obliged to cover a shortfall caused by another member, and our escrow and contingency buffers are limited and discretionary.',
        ],
      },
      {
        title: 'Hardship advances and the welcome match',
        bullets: [
          'A hardship request asks MutualPool to make one weekly deposit on your behalf. Requests are reviewed by MutualPool, may be declined for any reason, and are limited per pod and per week. An approved advance must be repaid with the hardship repayment fee before you can join or create another pod.',
          'The welcome match is a promotional cushion we may add to a member\'s first pod to cover a missed deposit. It is granted once per person, is never paid out as cash, returns to MutualPool if unused, and may be changed or withdrawn at any time.',
        ],
      },
      {
        title: 'Spot swaps and reprioritization',
        paragraphs: [
          'A swap needs both members\' consent in the app. A reprioritization vote moves the requesting member into the next payout slot if more than half of the pod votes for it, and the member displaced moves to the requester\'s old slot. You accept that a vote can change your position. Members who have already received their payout cannot swap.',
        ],
      },
      {
        title: 'Brand campaigns and shifts',
        bullets: [
          'Campaigns are optional. When you start a shift you act as an independent contractor: you choose when to work, you use your own vehicle and platform accounts, and you are responsible for your own taxes (we may issue tax forms where the law requires).',
          'Pay is the campaign\'s stated daily rate for each shift that is completed and verified. Verification means a passing gear photo when you start, passing responses to the random selfie checks during the shift (each with a 5-minute window), and a passing photo when you finish. A rejected check, or missing more than a quarter of the day\'s checks, means the shift is not paid.',
          'Checks arrive at random times and are only delivered while the app is open. Keep it open during your shift.',
          'Verification is automated. If you believe a check was wrong, contact support within 7 days and a person will review it. Our decision after review is final.',
          'Campaign gear sent to you is for use during campaign shifts. You may keep it when the campaign ends unless the campaign says otherwise.',
          'We don\'t guarantee that shifts or campaigns will be available, and a partner may pause or end a campaign at any time; completed, verified shifts are still paid.',
          'Payment for shifts depends on the partner funding the campaign. We will show each shift\'s payout status in the app.',
        ],
      },
      {
        title: 'Perks',
        paragraphs: [
          'Perks are offers from third-party businesses. We check that a submitted offer looks genuine before listing it, but the business, not MutualPool, is responsible for honouring it, and its own terms apply. If you submit an offer, you confirm you are authorised to and that it is accurate; we may edit or remove listings at any time.',
        ],
      },
      {
        title: 'Things you must not do',
        bullets: [
          'Create more than one account, or an account for someone else.',
          'Coordinate with other members to obtain hardship advances, welcome matches, host rewards or payouts you are not entitled to, or to swing a reprioritization vote.',
          'Sell, trade or promise a rotation slot outside the app\'s swap feature.',
          'Submit photos that are not of you, taken at another time, or altered.',
          'Harass, threaten or deceive other members, in chat or elsewhere.',
          'Interfere with the service, scrape it, or try to access accounts or data that aren\'t yours.',
        ],
        after: 'If you break these rules we may remove you from pods, withhold payouts and rewards obtained by breaking them, freeze your balance while we investigate, and close your account.',
      },
      {
        title: 'Suspension and closing your account',
        bullets: [
          'We may suspend your account or freeze your balance while we investigate suspected fraud, a chargeback or a legal request. We will tell you unless the law prevents it.',
          'You can close your account by emailing support once you are not in an active pod and owe nothing. Your obligations to pods you were in, and amounts you owe, survive closure.',
          'If we close your account, we will pay out your available balance, less anything you owe, to your verified bank account.',
          'Balances untouched for 3 years may be treated as abandoned property under state law.',
        ],
      },
      {
        title: 'Partners and advertisers',
        bullets: [
          'Campaign and perk partners must be legitimate businesses and provide accurate information. Campaign fees are as quoted when a campaign is created; gear orders become non-refundable once sent to production.',
          'Impression and reach figures shown in the app are estimates, not guarantees.',
          'Partners grant MutualPool a licence to display their names, logos and campaign content in the app for the purpose of the campaign or offer.',
        ],
      },
      {
        title: 'Messages from us',
        paragraphs: [
          'We send transactional messages about your account, pods, payments, verification and shifts by in-app notification and email, and by SMS if you signed up with a phone number. Message and data rates may apply. We don\'t send marketing messages without your consent, and you can opt out of any marketing at any time.',
        ],
      },
      {
        title: 'Content and intellectual property',
        paragraphs: [
          'You keep ownership of what you post and upload. You give us permission to use it to run the service, including sharing it with your pod, verifying shifts, and showing a partner that a shift was completed. MutualPool\'s software, design and name belong to us; these terms don\'t give you any rights in them beyond using the app.',
        ],
      },
      {
        title: 'Disclaimers and limits on our liability',
        paragraphs: [
          'MutualPool is provided "as is". We don\'t promise it will be uninterrupted or error-free, that other members will pay, or that campaigns or perks will be available. To the fullest extent the law allows, we are not liable for indirect, incidental or consequential losses, and our total liability to you for any claim is limited to the greater of the fees you paid us in the 12 months before the claim and $100. Nothing in these terms limits liability that can\'t be limited by law, including for our fraud or gross negligence, or your rights as a consumer where they can\'t be waived.',
        ],
      },
      {
        title: 'Indemnity',
        paragraphs: [
          'If your breach of these terms, your default in a pod, or your use of the service causes a claim against MutualPool by another member, a partner or a third party, you agree to cover our reasonable costs and losses from that claim.',
        ],
      },
      {
        title: 'Disputes',
        bullets: [
          `Talk to us first. Email ${email} with the details and we'll try to resolve it within 30 days.`,
          'If we can\'t, any dispute will be resolved by binding individual arbitration administered by the American Arbitration Association under its Consumer Arbitration Rules, except that either side may bring an individual claim in small-claims court. You and MutualPool each waive the right to a jury trial and to bring or join a class or representative action.',
          'You can opt out of arbitration by emailing support within 30 days of first accepting these terms.',
          `These terms are governed by the laws of the State of ${state}, without regard to its conflict-of-law rules.`,
        ],
      },
      {
        title: 'Changes to these terms',
        paragraphs: [
          'When we change these terms we\'ll update the version at the top and ask you to accept the new version in the app before you next move money. If you don\'t agree, you may close your account; terms in force when you joined a pod continue to apply to that pod until it completes.',
        ],
      },
    ],
    contact: `Questions: ${email} · ${ctx.entity}`,
  };
  return ctx.directPay ? withDirectPay(doc) : doc;
}

// Direct Pay (src/server/directPay.ts): members pay each other directly with
// their own payment apps, and MutualPool bills only its own fees. These
// sections replace the ones about balances, debits and the contingency buffer.
function withDirectPay(doc: LegalDocument): LegalDocument {
  const replace: Record<string, LegalSection | null> = {
    'What MutualPool is, and what it is not': {
      title: 'What MutualPool is, and what it is not',
      paragraphs: [
        'MutualPool is software that lets groups of gig workers run a rotating savings pod: every week each member pays that week\'s recipient the same amount directly, in a fixed order, until everyone has had a turn. MutualPool organizes the pod, sends reminders, records each payment and enforces the pod\'s rules.',
      ],
      bullets: [
        '**We never hold your pod money.** Members pay each other directly from their own Cash App, Venmo, PayPal, Zelle or bank accounts. MutualPool doesn\'t receive, hold or transmit those payments, and nothing is FDIC insured through MutualPool.',
        '**Not a bank, lender or investment.** Pods pay no interest and are not investments. We don\'t lend you money.',
        '**Not an employer.** Taking part in brand campaigns is as an independent contractor.',
        `**The safety net covers missed payments.** Every member pays a ${pct(FEES.depositFeeRate)} safety-net fee on each payment they make, billed weekly. If a member misses a payment, MutualPool pays that week\'s recipient from the safety net. "Missed payments and the safety net" explains how.`,
      ],
    },
    'Your Treasury balance, deposits and withdrawals': {
      title: 'Paying and getting paid',
      bullets: [
        'You add at least one account where you can be paid (Cash App, Venmo, PayPal or Zelle) and confirm it is yours and shows your name. Your pod\'s members see it only while a payment to you is open.',
        'Each week\'s payment opens on Friday and is due by the end of Thursday, Eastern Time. You make it yourself, from your own account, to that week\'s recipient. You are responsible for sending the right amount to the right account: MutualPool can\'t reverse, refund or trace a payment made in another app.',
        'Tapping a payment button only opens that app. A payment counts as made when the recipient confirms they received it, or when MutualPool confirms it after a review. Marking a payment as sent is not proof of payment.',
        'Recipients must confirm or dispute payments honestly and promptly. Falsely marking a payment as sent, or falsely denying that one arrived, breaks these terms.',
        'Your use of Cash App, Venmo, PayPal, Zelle and your bank is governed by their own terms; MutualPool isn\'t a party to those payments. Any fees those services charge (for example for card-funded payments) are between you and them.',
        '**Fee payment method.** To create or join a pod you add a card or bank account through Stripe in "How you pay and get paid" and authorize MutualPool to charge it for MutualPool\'s fees, and for amounts you owe MutualPool, under these terms. Nothing is charged just for creating or joining a pod. It is never charged to pay another member.',
      ],
    },
    'Fees': {
      title: 'Fees',
      paragraphs: ['MutualPool charges only these two fees, each to your fee payment method. They are billed separately from the payments members send each other, on MutualPool\'s fee bill on Fridays:'],
      bullets: [
        `**Safety-net fee: ${pct(FEES.depositFeeRate)}** of each payment you make in the pod, billed weekly on the Friday right after that week's payment deadline, so you are only ever billed for a week you were covered, never in advance. It is billed every week you make a payment, before and after your payout week alike. If you miss a payment, you still owe that week's safety-net fee, because the safety net covered that week. The fee pays for the safety net that covers missed payments (see "Missed payments and the safety net"). Nothing is charged before your pod starts. It is not refundable, including when the pod finishes with no missed payments.`,
        `**Platform fee: ${pct(FEES.payoutFeeRate)}** of your payout, counted on the payments you confirm in your payout week, and billed on the Friday after your payout week. Any part of your payout paid from the safety net already has the platform fee taken out, so you are not charged for it again.`,
        `For example, in a pod of six members paying $10 a week where you are paid in week 3, you make a $10 payment in weeks 1, 2, 4, 5 and 6, and each following Friday you are billed a $0.50 safety-net fee: five payments, $2.50 in total. In week 3 the other five members send you $10 each and you pick up $50. On the Friday after your payout week, MutualPool bills you the $5 platform fee (${pct(FEES.payoutFeeRate)}). Whatever your turn, every member pays $2.50 in safety-net fees in total.`,
        `**Host Reward.** The pod creator takes the last payout week and earns ${pct(FEES.hostRewardRate)} of the payments each other recipient confirms in their payout week. It comes out of that recipient's ${pct(FEES.payoutFeeRate)} platform fee, so members pay nothing extra. A reward is earned only once that platform fee has been collected: if the fee charge fails or is later returned, there is no reward for it, and a reward already paid is taken back from the creator's next reward payment. There is no reward on the creator's own payout week, on payments the safety net covered, while the creator's account is restricted (for example after a missed payment), or after the creator has left or been removed from the pod. Rewards are paid monthly, early each month for the month before and when the pod ends, by Stripe to the creator's Stripe payout account (set up when the first reward is due; Stripe's Connected Account Agreement applies). Rewards are taxable income; MutualPool may ask for tax information and send a tax form (1099) when required. MutualPool may withhold a reward if it finds fraud or abuse. Pods hosted by MutualPool itself have no Host Reward.`,
        'There is no membership fee or interest.',
        'If you pay fees by card, amounts under $10 may be combined for up to 4 weeks. If a fee can\'t be charged, we will tell you and try again after 72 hours; if it fails again, your account is restricted (you can\'t create, join or start pods) until it is paid. You can always keep paying and confirming payments in your current pods.',
        'Hardship advances and the welcome match are not offered in Direct Pay pods.',
      ],
      after: 'We may change fees with at least 30 days\' notice in the app; changes apply to pods that start after the notice period.',
    },
    'Missed deposits, defaults and what we may do': {
      title: 'Missed payments and the safety net',
      bullets: [
        'A payment not marked as sent by the deadline is late. You and the rest of the pod are told.',
        'If it is still unpaid 48 hours after the deadline, it is a missed payment. The member who missed it is removed from the pod.',
        `**The safety net pays the recipient.** For every missed payment, MutualPool automatically pays that week's recipient the full missed amount, less the ${pct(FEES.payoutFeeRate)} platform fee. If the member who missed had already received their payout, the safety net also pays each later recipient the payment that member would have made. The safety net is funded by the safety-net fees and is owned and run by MutualPool across all Direct Pay pods; it is not money held for you or your pod.`,
        'To receive a safety-net payment, the recipient sets up a payout account with Stripe when we ask (only needed if a payment to them is missed). Stripe\'s Connected Account Agreement applies to that account. We pay once the account is ready.',
        'Once the safety net has covered a missed payment, the member who missed it owes that amount to MutualPool, not to the recipient, and the recipient should not accept it from them. Their account is restricted until they repay MutualPool. We may suspend their account, share the missed payment with the other members of the pod, and keep it on their payment record.',
        'We don\'t pay from the safety net, and may recover a safety-net payment, if we find that a payment was falsely reported as missed or the miss was arranged between members.',
        '**Filling a removed member\'s seat.** If a member is removed for a missed payment before they received their payout, and at least 2 weeks are left after the current one, the pod creator is told first and decides: invite a replacement, list the pod publicly so any verified MutualPool member can take the seat, or continue with one member fewer. If the creator doesn\'t decide within 48 hours, the seat is listed publicly automatically. If the creator is no longer in the pod, any member can decide. The new member takes the payout week just before the creator\'s, and the creator\'s payout week moves back one week, so the creator stays last. If the creator is no longer in the pod, the new member takes the last payout week. The new member signs the Pod Agreement. They pay each recipient who was short a payment since the removal (a catch-up payment, due at least 72 hours after joining), then pay every week like everyone else. A member removed after their payout leaves no seat: the safety net covers their remaining weeks.',
        'If a recipient says a payment didn\'t arrive, MutualPool may ask both members for evidence (such as the transaction ID) and decide whether it was paid. If we decide it wasn\'t, it is treated as a missed payment.',
      ],
    },
    'Hardship advances and the welcome match': null,
  };
  const sections: LegalSection[] = [];
  for (const s of doc.sections) {
    if (s.title in replace) {
      const r = replace[s.title];
      if (r) sections.push(r);
      continue;
    }
    if (s.title === 'Pods') {
      sections.push({
        ...s,
        bullets: (s.bullets || []).map(b => b
          .replace('making the weekly deposit for the full length of the cycle', 'making the weekly payment for the full length of the cycle')
          .replace('A pod where you missed a deposit does not count, and an unresolved missed deposit', 'A pod where you missed a payment does not count, and an unresolved missed payment')
          .replace('The pod creator takes the final payout slot and receives the host reward for doing so; if they trade that slot, the reward goes with it.', 'The pod creator takes the final payout slot and earns the Host Reward described in "Fees".')),
      });
      continue;
    }
    if (s.title === 'Things you must not do') {
      sections.push({
        ...s,
        bullets: [...(s.bullets || []), 'Falsely mark a payment as sent, or falsely deny receiving one.'],
        after: 'If you break these rules we may remove you from pods, correct the pod\'s records, and close your account.',
      });
      continue;
    }
    if (s.title === 'Suspension and closing your account') {
      sections.push({
        ...s,
        bullets: [
          'We may suspend your account while we investigate suspected fraud, a false payment report, a chargeback on a fee, or a legal request. We will tell you unless the law prevents it.',
          'You can close your account by emailing support once you are not in an active pod and owe nothing. Your obligations to pods you were in, and amounts you owe, survive closure.',
        ],
      });
      continue;
    }
    sections.push(s);
  }
  return {
    ...doc,
    intro: doc.intro.replace('and what happens if a member stops paying.', 'what happens if a member stops paying, and that MutualPool never holds your pod money: members pay each other directly.'),
    sections,
  };
}
