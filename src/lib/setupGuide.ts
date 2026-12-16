// The dashboard's Setup guide: what a new member still has to do before their
// pod can go live. Each step mirrors a check the server makes (identity before
// creating a pod; a way to get paid and a card or bank for fees before joining
// one). The guide is finished once every step is done and the member is in a
// pod: one they created or one they joined by invite.

export type SetupStepId = 'email' | 'identity' | 'payout' | 'fees' | 'bank' | 'pod';
export type SetupSectionId = 'account' | 'payments' | 'pod';
export type SetupStepStatus = 'done' | 'todo' | 'in_review';

export interface SetupStep {
  id: SetupStepId;
  section: SetupSectionId;
  title: string;
  description: string;
  status: SetupStepStatus;
  /** Button text for the step's action (absent when done). */
  actionLabel?: string;
}

export interface SetupSection {
  id: SetupSectionId;
  title: string;
  steps: SetupStep[];
  /** Can't be started yet (e.g. creating a pod needs a verified identity). */
  locked: boolean;
  lockedReason?: string;
  done: boolean;
}

export interface SetupGuide {
  sections: SetupSection[];
  steps: SetupStep[];
  doneCount: number;
  total: number;
  complete: boolean;
  /** The first step still to do (the guide opens on it). */
  next: SetupStep | null;
}

export interface SetupGuideInput {
  /** DIRECT: members pay each other. BANK: linked-bank debits. LEDGER: MutualPool balance. */
  mode: 'DIRECT' | 'BANK' | 'LEDGER';
  /** The member signed in with an email address (not phone-only). */
  hasEmail: boolean;
  emailVerified: boolean;
  kycStatus?: string;
  payoutMethodCount: number;
  /** Direct Pay fees are on (a card or bank for fees is required to join). */
  feesEnabled: boolean;
  hasFeeBilling: boolean;
  /** BANK/LEDGER: bank payments ready, or a bank linked. */
  bankReady: boolean;
  createdAPod: boolean;
  inAPod: boolean;
}

export function buildSetupGuide(i: SetupGuideInput): SetupGuide {
  const steps: SetupStep[] = [];
  const done = (b: boolean): SetupStepStatus => (b ? 'done' : 'todo');

  if (i.hasEmail) {
    steps.push({
      id: 'email',
      section: 'account',
      title: 'Confirm your email',
      description: 'Payment reminders and pod invitations go to your email. Click the link we sent when you signed up.',
      status: done(i.emailVerified),
      actionLabel: 'Resend the link',
    });
  }

  const kyc = (i.kycStatus || 'UNVERIFIED').toUpperCase();
  const verified = kyc === 'VERIFIED';
  steps.push({
    id: 'identity',
    section: 'account',
    title: 'Verify your identity',
    description: kyc === 'PENDING'
      ? 'Stripe is checking your ID. This usually takes a few minutes.'
      : 'A quick photo ID and selfie check with Stripe keeps every pod safe. Needed before you create or join a pod.',
    status: verified ? 'done' : kyc === 'PENDING' ? 'in_review' : 'todo',
    actionLabel: kyc === 'PENDING' ? 'Check status' : 'Verify now',
  });

  if (i.mode === 'DIRECT') {
    steps.push({
      id: 'payout',
      section: 'payments',
      title: 'Add how you get paid',
      description: 'On your payout week, pod members pay you directly with Cash App, Venmo, PayPal or Zelle.',
      status: done(i.payoutMethodCount > 0),
      actionLabel: 'Add a payout method',
    });
    if (i.feesEnabled) {
      steps.push({
        id: 'fees',
        section: 'payments',
        title: 'Add a card or bank for fees',
        description: "MutualPool's fees are billed to it weekly, never in advance. Nothing is charged until you're in a running pod.",
        status: done(i.hasFeeBilling),
        actionLabel: 'Add a card or bank',
      });
    }
  } else {
    steps.push({
      id: 'bank',
      section: 'payments',
      title: i.mode === 'BANK' ? 'Set up bank payments' : 'Link your bank',
      description: i.mode === 'BANK'
        ? 'Weekly contributions come from your linked bank, and payouts go back to it.'
        : 'Link the bank account your contributions come from and your payouts go to.',
      status: done(i.bankReady),
      actionLabel: i.mode === 'BANK' ? 'Set up' : 'Link bank',
    });
  }

  const joinedOnly = i.inAPod && !i.createdAPod;
  steps.push({
    id: 'pod',
    section: 'pod',
    title: joinedOnly ? 'Join a pod' : 'Create your pod',
    description: joinedOnly
      ? "You're in a pod. You can create your own any time."
      : 'Start a Trusted Circle, choose the weekly amount and how many members, then invite people you know. It goes live when every seat is filled. Have an invite instead? Open the link you were sent.',
    status: done(i.inAPod || i.createdAPod),
    actionLabel: 'Create a pod',
  });

  const sectionMeta: { id: SetupSectionId; title: string }[] = [
    { id: 'account', title: 'Set up your account' },
    { id: 'payments', title: 'Set up payments' },
    { id: 'pod', title: 'Start your pod' },
  ];
  const sections: SetupSection[] = sectionMeta.map(m => {
    const s = steps.filter(st => st.section === m.id);
    const podLocked = m.id === 'pod' && !verified && !(i.inAPod || i.createdAPod);
    return {
      ...m,
      steps: s,
      locked: podLocked,
      lockedReason: podLocked ? 'Verify your identity first' : undefined,
      done: s.every(st => st.status === 'done'),
    };
  }).filter(s => s.steps.length > 0);

  const doneCount = steps.filter(s => s.status === 'done').length;
  const next = steps.find(s => s.status !== 'done' && !(s.id === 'pod' && sections.find(x => x.id === 'pod')?.locked)) || null;
  return { sections, steps, doneCount, total: steps.length, complete: doneCount === steps.length, next };
}
