// Push notifications to the iOS and Android apps, through Firebase Cloud
// Messaging. Each phone the member signs in on registers a token; every in-app
// notification is also pushed to those phones (server.ts createNotification).
// Without FIREBASE_SERVICE_ACCOUNT nothing is sent and attempts are recorded
// as skipped.
import type { Messaging } from 'firebase-admin/messaging';
import type { User } from '../types';

export type PushPlatform = 'ios' | 'android';
export interface PushToken {
  token: string;
  platform: PushPlatform;
  addedAt: string;
}

/** Phones per member; the oldest drops off. */
export const MAX_PUSH_TOKENS = 5;

type WithTokens = Pick<User, 'id'> & { pushTokens?: PushToken[] };

export function isValidPushToken(token: unknown): token is string {
  return typeof token === 'string' && token.length >= 20 && token.length <= 4096 && /^[A-Za-z0-9_:\-.]+$/.test(token);
}

/**
 * Register a phone for a member. A phone belongs to whoever signed in on it
 * last, so the token is taken off anyone else.
 */
export function addPushToken(user: WithTokens, token: string, platform: PushPlatform, allUsers: WithTokens[], now = new Date()): void {
  for (const other of allUsers) {
    if (other && other.id !== user.id && other.pushTokens?.some(t => t.token === token)) {
      other.pushTokens = other.pushTokens.filter(t => t.token !== token);
    }
  }
  const rest = (user.pushTokens || []).filter(t => t.token !== token);
  user.pushTokens = [...rest, { token, platform, addedAt: now.toISOString() }].slice(-MAX_PUSH_TOKENS);
}

export function removePushToken(user: WithTokens, token: string): boolean {
  const before = user.pushTokens?.length || 0;
  user.pushTokens = (user.pushTokens || []).filter(t => t.token !== token);
  return user.pushTokens.length !== before;
}

export interface PushMessage {
  title: string;
  body: string;
  /** A screen in the app to open when tapped ("/..."). */
  url?: string;
  notificationId?: string;
}

export interface PushRecord {
  userId: string;
  title: string;
  phones: number;
  status: 'sent' | 'skipped' | 'failed';
  delivered: number;
  removedTokens: number;
  at: string;
}

const outbox: PushRecord[] = [];
/** Recent attempts (newest last), for tests and support. */
export function getPushOutbox(): readonly PushRecord[] {
  return outbox;
}

// FCM says the token will never work again: the app was removed or the
// member turned off notifications for good.
const DEAD_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
  'messaging/invalid-argument',
]);

export async function sendPush(user: WithTokens, msg: PushMessage, messaging: Messaging | null): Promise<PushRecord> {
  const tokens = (user.pushTokens || []).map(t => t.token);
  const record: PushRecord = {
    userId: user.id,
    title: msg.title,
    phones: tokens.length,
    status: 'skipped',
    delivered: 0,
    removedTokens: 0,
    at: new Date().toISOString(),
  };
  const remember = () => {
    outbox.push(record);
    if (outbox.length > 200) outbox.splice(0, outbox.length - 200);
    return record;
  };
  if (!tokens.length || !messaging) return remember();

  const data: Record<string, string> = {};
  if (msg.url && msg.url.startsWith('/') && !msg.url.startsWith('//')) data.url = msg.url;
  if (msg.notificationId) data.notificationId = msg.notificationId;
  try {
    const res = await messaging.sendEachForMulticast({
      tokens,
      notification: { title: msg.title.slice(0, 120), body: msg.body.slice(0, 240) },
      data,
      apns: { payload: { aps: { sound: 'default' } } },
      android: { priority: 'high', notification: { sound: 'default' } },
    });
    record.delivered = res.successCount;
    record.status = res.successCount > 0 ? 'sent' : 'failed';
    res.responses.forEach((r, i) => {
      const code = (r.error as { code?: string } | undefined)?.code;
      if (!r.success && code && DEAD_TOKEN_CODES.has(code) && removePushToken(user, tokens[i])) record.removedTokens++;
    });
  } catch (err) {
    record.status = 'failed';
    console.warn('[push] send failed:', err instanceof Error ? err.message : err);
  }
  return remember();
}
