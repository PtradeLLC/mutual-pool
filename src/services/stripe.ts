import Stripe from 'stripe';
import { getSiteUrl } from '../utils/siteUrl';
import { DEMO_MODE } from '../server/runtime';

// Initialize Stripe lazily
let stripeClient: Stripe | null = null;
export function getStripe(): Stripe {
  if (!stripeClient) {
    const key = process.env.STRIPE_SECRET_KEY || (DEMO_MODE ? 'sk_test_placeholder_key_mutualpool' : '');
    if (!key) {
      throw new Error('STRIPE_SECRET_KEY is not configured.');
    }
    // API version: the one bundled with the installed stripe-node release
    // (its TypeScript types are generated for it). Upgrade by bumping the
    // `stripe` package, then set the same version on the webhook destinations
    // in the Stripe dashboard.
    stripeClient = new Stripe(key, {
      typescript: true,
      timeout: 20_000,
      maxNetworkRetries: 2, // idempotency keys make retries safe
    });
  }
  return stripeClient;
}

// Proxied stripe object for backwards compatibility
const stripe = new Proxy({} as Stripe, {
  get: (_target, prop) => {
    const client = getStripe();
    const value = (client as any)[prop];
    return typeof value === 'function' ? value.bind(client) : value;
  }
});

export interface StripeConnectAccount {
  id: string;
  email: string;
  capabilities: {
    transfers: 'active' | 'inactive' | 'pending';
    treasury: 'active' | 'inactive' | 'pending';
  };
  requirements: {
    currently_due: string[];
    eventually_due: string[];
    past_due: string[];
  };
  settings: {
    payouts: {
      schedule: {
        interval: 'manual' | 'daily' | 'weekly' | 'monthly';
      };
    };
  };
}

export interface TreasuryFinancialAccount {
  id: string;
  account: string; // Connect account ID
  currency: string;
  status: 'open' | 'closed';
  features: {
    deposit: { status: 'active' | 'inactive' };
    withdraw: { status: 'active' | 'inactive' };
    outbound_transfer: { status: 'active' | 'inactive' };
    inbound_transfer: { status: 'active' | 'inactive' };
  };
}

export interface OutboundTransfer {
  id: string;
  financial_account: string;
  amount: number;
  currency: string;
  status: 'pending' | 'posted' | 'failed' | 'canceled';
  destination_payment_method: string;
  description: string;
  metadata: Record<string, string>;
}

export interface InboundTransfer {
  id: string;
  financial_account: string;
  amount: number;
  currency: string;
  status: 'pending' | 'posted' | 'failed' | 'canceled';
  origin_payment_method: string;
  description: string;
}

export interface FinancialConnectionsSession {
  id: string;
  client_secret: string;
  accounts: Array<{
    id: string;
    display_name: string;
    last4: string;
    institution_name: string;
  }>;
}

// Create Stripe Connect Custom Account for user
export async function createConnectAccount(userId: string, email: string, displayName: string): Promise<StripeConnectAccount> {
  const account = await stripe.accounts.create({
    type: 'custom',
    country: 'US',
    email,
    business_type: 'individual',
    capabilities: {
      transfers: { requested: true },
    },
    business_profile: {
      name: displayName,
      url: getSiteUrl(),
    },
    metadata: {
      userId,
      platform: 'gig-mutual-pool',
    },
  });

  return {
    ...account,
    capabilities: account.capabilities as any,
    requirements: account.requirements as any,
    settings: account.settings as any,
  };
}

// Get Connect Account
export async function getConnectAccount(accountId: string): Promise<StripeConnectAccount> {
  const account = await stripe.accounts.retrieve(accountId);
  return {
    ...account,
    capabilities: account.capabilities as any,
    requirements: account.requirements as any,
    settings: account.settings as any,
  };
}

// Update Connect Account
export async function updateConnectAccount(accountId: string, data: Partial<StripeConnectAccount>): Promise<StripeConnectAccount> {
  const account = await stripe.accounts.update(accountId, data as any);
  return {
    ...account,
    capabilities: account.capabilities as any,
    requirements: account.requirements as any,
    settings: account.settings as any,
  };
}

// Create Treasury Financial Account
export async function createTreasuryFinancialAccount(
  connectAccountId: string,
  userId: string,
  podId?: string
): Promise<TreasuryFinancialAccount> {
  const financialAccount = await stripe.treasury.financialAccounts.create({
    supported_currencies: ['usd'],
    features: {
      withdraw: { requested: true },
      outbound_transfer: { requested: true },
      inbound_transfer: { requested: true },
    } as any,
    account: connectAccountId,
    metadata: {
      userId,
      podId: podId || '',
      platform: 'gig-mutual-pool',
    },
  } as any);

  return financialAccount as any;
}

// Get Financial Account
export async function getFinancialAccount(financialAccountId: string): Promise<TreasuryFinancialAccount> {
  const account = await stripe.treasury.financialAccounts.retrieve(financialAccountId);
  return account as any;
}

// Create Outbound Transfer (Payout to member)
export async function createOutboundTransfer(
  financialAccountId: string,
  amount: number, // in cents
  destinationPaymentMethodId: string,
  description: string,
  metadata: Record<string, string>
): Promise<OutboundTransfer> {
  const transfer = await stripe.treasury.outboundTransfers.create({
    financial_account: financialAccountId,
    amount,
    currency: 'usd',
    destination_payment_method: destinationPaymentMethodId,
    description,
    metadata,
  });

  return transfer as any;
}

// Create Inbound Transfer (Deposit from member)
export async function createInboundTransfer(
  financialAccountId: string,
  amount: number, // in cents
  originPaymentMethodId: string,
  description: string,
  metadata: Record<string, string>
): Promise<InboundTransfer> {
  const transfer = await stripe.treasury.inboundTransfers.create({
    financial_account: financialAccountId,
    amount,
    currency: 'usd',
    origin_payment_method: originPaymentMethodId,
    description,
    metadata,
  });

  return transfer as any;
}

// Create Financial Connections Session for bank linking
export async function createFinancialConnectionsSession(
  connectAccountId: string,
  userId: string
): Promise<FinancialConnectionsSession> {
  const session = await stripe.financialConnections.sessions.create({
    account_holder: {
      type: 'account',
      account: connectAccountId,
    },
    permissions: ['balances', 'ownership', 'transactions'],
    prefetch: ['balances', 'ownership', 'transactions'],
  } as any);

  return {
    id: session.id,
    client_secret: session.client_secret!,
    accounts: [],
  };
}

// Get Financial Connections Accounts
export async function getFinancialConnectionsAccounts(sessionId: string): Promise<any[]> {
  const accounts = await stripe.financialConnections.accounts.list({
    session: sessionId,
  });
  return accounts.data;
}

// Create Payment Method from Financial Connections Account
export async function createPaymentMethodFromFinancialConnections(
  financialConnectionsAccountId: string,
  connectAccountId: string
): Promise<Stripe.PaymentMethod> {
  const paymentMethod = await stripe.paymentMethods.create({
    type: 'us_bank_account',
    us_bank_account: {
      financial_connections_account: financialConnectionsAccountId,
    },
    metadata: {
      connectAccountId,
    },
  });

  // Attach to Connect account
  await stripe.paymentMethods.attach(paymentMethod.id, {
    customer: connectAccountId, // For Connect, we attach to the account
  });

  return paymentMethod;
}

// Create Test Mode Payment Method (for development)
export async function createTestPaymentMethod(
  connectAccountId: string,
  bankName: string,
  last4: string
): Promise<Stripe.PaymentMethod> {
  const paymentMethod = await stripe.paymentMethods.create({
    type: 'us_bank_account',
    us_bank_account: {
      account_type: 'checking',
      routing_number: '110000000', // Test routing number
      account_number: '000123456789', // Test account number
    },
    billing_details: {
      name: bankName,
    },
    metadata: {
      connectAccountId,
      testMode: 'true',
    },
  });

  return paymentMethod;
}

// Get Financial Account Balance
export async function getFinancialAccountBalance(financialAccountId: string): Promise<{ available: number; pending: number }> {
  const balance = await (stripe.treasury.financialAccounts as any).retrieveBalance(financialAccountId);
  return {
    available: balance?.available?.[0]?.amount || 0,
    pending: balance?.pending?.[0]?.amount || 0,
  };
}

// Create Identity Verification Session for KYC
export async function createIdentityVerificationSession(
  userId: string,
  email: string,
  displayName: string
): Promise<Stripe.Identity.VerificationSession> {
  const session = await stripe.identity.verificationSessions.create({
    type: 'document',
    metadata: {
      userId,
      platform: 'gig-mutual-pool',
    },
    options: {
      document: {
        allowed_types: ['driving_license', 'passport', 'id_card'],
        require_matching_selfie: true,
        require_id_number: true,
      },
    },
    client_reference_id: userId,
  });

  return session;
}

// Get Verification Session
export async function getVerificationSession(sessionId: string): Promise<Stripe.Identity.VerificationSession> {
  return stripe.identity.verificationSessions.retrieve(sessionId);
}

// Create Test Clock for testing (optional)
export async function createTestClock(frozenTime?: number): Promise<Stripe.TestHelpers.TestClock> {
  return stripe.testHelpers.testClocks.create({
    frozen_time: frozenTime || Math.floor(Date.now() / 1000),
  });
}

// Advance Test Clock
export async function advanceTestClock(testClockId: string, frozenTime: number): Promise<Stripe.TestHelpers.TestClock> {
  return stripe.testHelpers.testClocks.advance(testClockId, {
    frozen_time: frozenTime,
  });
}

// Create PaymentIntent for deposit or top-up (PCI SAQ A compliant - card details never touch server)
export async function createDepositPaymentIntent(
  amountUsd: number,
  userId: string,
  podId?: string,
  description?: string,
  depositAmountUsd?: number
): Promise<{ clientSecret: string; paymentIntentId: string; amountCents: number }> {
  const stripe = getStripe();
  const amountCents = Math.round(amountUsd * 100);

  try {
    const paymentIntent = await stripe.paymentIntents.create({
      amount: amountCents,
      currency: 'usd',
      automatic_payment_methods: { enabled: true },
      description: description || `MutualPool Deposit for user ${userId}`,
      metadata: {
        userId,
        podId: podId || '',
        platform: 'gig-mutual-pool',
        kind: 'treasury_topup',
        depositAmountUsd: String(depositAmountUsd ?? amountUsd),
      },
    });

    return {
      clientSecret: paymentIntent.client_secret || '',
      paymentIntentId: paymentIntent.id,
      amountCents,
    };
  } catch (err: any) {
    if (!DEMO_MODE) throw err;
    console.warn('[Stripe] PaymentIntent creation fallback (DEMO_MODE):', err?.message);
    const mockId = `pi_test_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    return {
      clientSecret: `${mockId}_secret_test`,
      paymentIntentId: mockId,
      amountCents,
    };
  }
}

function getServerBaseUrl(returnBase?: string): string {
  return (returnBase || process.env.APP_URL || getSiteUrl()).replace(/\/+$/, '');
}

// Create Connect Onboarding Link. Redirect URLs always point at our own APP_URL.
// returnBase: where Stripe sends the member back (the iOS/Android apps use the
// site's /app-return page, which reopens the app). Defaults to APP_URL.
export async function createConnectOnboardingLink(accountId: string, returnBase?: string): Promise<string> {
  const stripe = getStripe();
  const baseUrl = getServerBaseUrl(returnBase);
  try {
    const link = await stripe.accountLinks.create({
      account: accountId,
      refresh_url: `${baseUrl}?stripe_refresh=true`,
      return_url: `${baseUrl}?stripe_success=true`,
      type: 'account_onboarding',
    });
    return link.url;
  } catch (err: any) {
    if (!DEMO_MODE) throw err;
    console.warn('[Stripe] Account link fallback (DEMO_MODE):', err?.message);
    return `${baseUrl}?stripe_simulated_onboarding=success`;
  }
}

// Hosted Stripe Checkout for Treasury top-ups. Card details never touch our
// servers; the ledger is credited only from the verified
// `checkout.session.completed` webhook.
export async function createDepositCheckoutSession(params: {
  userId: string;
  email?: string;
  depositAmountUsd: number;
  platformFeeUsd: number;
  returnBase?: string;
}): Promise<{ id: string; url: string }> {
  const stripe = getStripe();
  const baseUrl = getServerBaseUrl(params.returnBase);
  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    customer_email: params.email || undefined,
    client_reference_id: params.userId,
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: 'usd',
          unit_amount: Math.round(params.depositAmountUsd * 100),
          product_data: { name: 'MutualPool Treasury deposit' },
        },
      },
      ...(params.platformFeeUsd > 0
        ? [{
            quantity: 1,
            price_data: {
              currency: 'usd',
              unit_amount: Math.round(params.platformFeeUsd * 100),
              product_data: { name: 'Platform fee' },
            },
          }]
        : []),
    ],
    metadata: {
      userId: params.userId,
      kind: 'treasury_topup',
      depositAmountUsd: params.depositAmountUsd.toFixed(2),
    },
    success_url: `${baseUrl}/?topup=success&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${baseUrl}/?topup=cancelled`,
  });
  if (!session.url) throw new Error('Stripe did not return a Checkout URL');
  return { id: session.id, url: session.url };
}

// --- Bank-debit mandate (ACH) ---
// The member authorizes debits once, through Stripe Checkout in setup mode
// (Financial Connections bank picker + Stripe's standard ACH mandate text).
// The resulting us_bank_account payment method lives on a platform Customer.

export async function getOrCreateCustomer(user: { id: string; email?: string; displayName?: string; stripeCustomerId?: string }): Promise<string> {
  if (user.stripeCustomerId && user.stripeCustomerId.startsWith('cus_')) return user.stripeCustomerId;
  const stripe = getStripe();
  const customer = await stripe.customers.create({
    email: user.email || undefined,
    name: user.displayName || undefined,
    metadata: { userId: user.id, platform: 'gig-mutual-pool' },
  });
  return customer.id;
}

export async function createDebitMandateCheckoutSession(params: {
  userId: string;
  customerId: string;
  returnBase?: string;
}): Promise<{ id: string; url: string }> {
  const stripe = getStripe();
  const baseUrl = getServerBaseUrl(params.returnBase);
  const session = await stripe.checkout.sessions.create({
    mode: 'setup',
    customer: params.customerId,
    allowed_payment_method_types: ['us_bank_account'],
    payment_method_options: {
      us_bank_account: {
        financial_connections: { permissions: ['payment_method'] },
        // Instant verification through Financial Connections where the bank
        // supports it; micro-deposits otherwise (mandate stays PENDING until verified).
        verification_method: 'automatic',
      },
    },
    metadata: { userId: params.userId, kind: 'debit_mandate' },
    // Checkout does not copy session metadata onto the SetupIntent it creates;
    // the setup_intent.* webhooks need it to find the member.
    setup_intent_data: { metadata: { userId: params.userId, kind: 'debit_mandate' } },
    success_url: `${baseUrl}/?mandate=success&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${baseUrl}/?mandate=cancelled`,
  });
  if (!session.url) throw new Error('Stripe did not return a Checkout URL');
  return { id: session.id, url: session.url };
}

// The SetupIntent (with payment method and mandate) behind a completed
// setup-mode Checkout session; null if the session has none yet.
export async function retrieveSetupIntentForSession(sessionId: string, kind: 'debit_mandate' | 'fee_billing' = 'debit_mandate'): Promise<Stripe.SetupIntent | null> {
  const stripe = getStripe();
  const session = await stripe.checkout.sessions.retrieve(sessionId, {
    expand: ['setup_intent', 'setup_intent.payment_method', 'setup_intent.mandate'],
  });
  const si = session.setup_intent;
  if (!si || typeof si === 'string') return null;
  if (session.metadata?.kind !== kind) return null;
  return si;
}

// Direct Pay: the card or bank MutualPool bills its own fees to. Members pay
// each other directly; this payment method is only ever charged MutualPool's
// fees (src/server/directPayFees.ts).
export async function createFeeBillingCheckoutSession(params: {
  userId: string;
  customerId: string;
  returnBase?: string;
}): Promise<{ id: string; url: string }> {
  const stripe = getStripe();
  const baseUrl = getServerBaseUrl(params.returnBase);
  const session = await stripe.checkout.sessions.create({
    mode: 'setup',
    currency: 'usd',
    customer: params.customerId,
    allowed_payment_method_types: ['card', 'us_bank_account'],
    payment_method_options: {
      us_bank_account: {
        financial_connections: { permissions: ['payment_method'] },
        verification_method: 'automatic',
      },
    },
    metadata: { userId: params.userId, kind: 'fee_billing' },
    setup_intent_data: {
      description: 'MutualPool fees (5% safety-net fee on each payment, billed weekly; 10% platform fee on your payout)',
      metadata: { userId: params.userId, kind: 'fee_billing' },
    },
    success_url: `${baseUrl}/?fees=success&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${baseUrl}/?fees=cancelled`,
  });
  if (!session.url) throw new Error('Stripe did not return a Checkout URL');
  return { id: session.id, url: session.url };
}

// Off-session charge of MutualPool's own fees. Cards usually settle at once;
// bank debits settle by webhook (metadata.kind = 'direct_pay_fees').
export async function createFeeCharge(params: {
  customerId: string;
  paymentMethodId: string;
  kind: 'CARD' | 'BANK';
  mandateId?: string;
  amountUsd: number;
  idempotencyKey: string;
  description: string;
  metadata: Record<string, string>;
}): Promise<{ id: string; status: string }> {
  const stripe = getStripe();
  const intent = await stripe.paymentIntents.create(
    {
      amount: Math.round(params.amountUsd * 100),
      currency: 'usd',
      customer: params.customerId,
      payment_method: params.paymentMethodId,
      allowed_payment_method_types: [params.kind === 'BANK' ? 'us_bank_account' : 'card'],
      confirm: true,
      off_session: true,
      ...(params.kind === 'BANK' && params.mandateId ? { mandate: params.mandateId } : {}),
      description: params.description,
      statement_descriptor_suffix: 'FEES',
      metadata: params.metadata,
    },
    { idempotencyKey: params.idempotencyKey }
  );
  return { id: intent.id, status: intent.status };
}

export async function retrieveSetupIntent(setupIntentId: string): Promise<Stripe.SetupIntent> {
  return getStripe().setupIntents.retrieve(setupIntentId, { expand: ['payment_method', 'mandate'] });
}

export async function retrievePaymentMethod(paymentMethodId: string): Promise<Stripe.PaymentMethod> {
  return getStripe().paymentMethods.retrieve(paymentMethodId);
}

// Off-session ACH debit under the member's mandate. ACH settles in a few
// business days: the result arrives by webhook (payment_intent.succeeded /
// payment_intent.payment_failed), keyed by metadata.collectionId.
export async function createAchDebit(params: {
  customerId: string;
  paymentMethodId: string;
  mandateId?: string;
  amountUsd: number;
  idempotencyKey: string;
  description: string;
  metadata: Record<string, string>;
}): Promise<{ id: string; status: string }> {
  const stripe = getStripe();
  const intent = await stripe.paymentIntents.create(
    {
      amount: Math.round(params.amountUsd * 100),
      currency: 'usd',
      customer: params.customerId,
      payment_method: params.paymentMethodId,
      allowed_payment_method_types: ['us_bank_account'],
      confirm: true,
      off_session: true,
      ...(params.mandateId ? { mandate: params.mandateId } : {}),
      description: params.description,
      metadata: params.metadata,
    },
    { idempotencyKey: params.idempotencyKey }
  );
  return { id: intent.id, status: intent.status };
}

// Move funds from the platform balance to a member's connected account. Stripe
// then pays them out to the bank account collected during Connect onboarding.
export async function transferToConnectedAccount(params: {
  destinationAccountId: string;
  amountUsd: number;
  idempotencyKey: string;
  description: string;
  metadata: Record<string, string>;
}): Promise<{ id: string }> {
  const stripe = getStripe();
  const transfer = await stripe.transfers.create(
    {
      amount: Math.round(params.amountUsd * 100),
      currency: 'usd',
      destination: params.destinationAccountId,
      description: params.description,
      metadata: params.metadata,
    },
    { idempotencyKey: params.idempotencyKey }
  );
  return { id: transfer.id };
}

export { stripe };