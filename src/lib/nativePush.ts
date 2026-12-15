// Push notifications in the iOS and Android apps (Firebase Cloud Messaging).
// After sign-in the app asks permission once, then tells the server this
// phone's token; the server sends a push with each in-app notification.
import { isNativeApp, nativePlatform } from './native';

let registeredToken: string | null = null;
let listenersAdded = false;

async function sendToken(token: string): Promise<void> {
  if (token === registeredToken) return;
  const res = await fetch('/api/users/push-tokens', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, platform: nativePlatform() }),
  }).catch(() => null);
  if (res?.ok) registeredToken = token;
}

/** Call once the member is signed in. Does nothing on the website. */
export async function registerForPush(): Promise<void> {
  if (!isNativeApp()) return;
  try {
    const { FirebaseMessaging } = await import('@capacitor-firebase/messaging');
    let { receive } = await FirebaseMessaging.checkPermissions();
    if (receive === 'prompt' || receive === 'prompt-with-rationale') {
      ({ receive } = await FirebaseMessaging.requestPermissions());
    }
    if (receive !== 'granted') return;

    if (!listenersAdded) {
      listenersAdded = true;
      FirebaseMessaging.addListener('tokenReceived', ({ token }) => { void sendToken(token); });
      // A tap on a push opens the app (on the dashboard, where the notification
      // is waiting), or the screen it links to.
      FirebaseMessaging.addListener('notificationActionPerformed', ({ notification }) => {
        const url = (notification.data as Record<string, unknown> | undefined)?.url;
        if (typeof url === 'string' && url.startsWith('/') && !url.startsWith('//')) {
          window.location.assign(url);
        }
      });
    }
    const { token } = await FirebaseMessaging.getToken();
    if (token) await sendToken(token);
  } catch (err) {
    console.warn('[push] registration failed:', err);
  }
}

/** Before signing out: stop pushes to this phone for that member. */
export async function unregisterPush(): Promise<void> {
  if (!isNativeApp() || !registeredToken) return;
  const token = registeredToken;
  registeredToken = null;
  await fetch('/api/users/push-tokens', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  }).catch(() => null);
}
