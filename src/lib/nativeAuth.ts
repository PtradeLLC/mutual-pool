// Google and Apple sign-in inside the iOS and Android apps. Firebase's
// browser pop-up doesn't work in an app, so the phone's own sign-in sheet runs
// (Capacitor Firebase Authentication) and its token signs the member in to the
// same Firebase web session the rest of the app uses.
import { GoogleAuthProvider, OAuthProvider, signInWithCredential, updateProfile, type UserCredential } from 'firebase/auth';
import { auth } from './firebase';

/** The member closed the phone's sign-in sheet: not an error worth showing. */
export class SignInCancelled extends Error {}

function isCancel(err: unknown): boolean {
  const text = `${(err as any)?.code || ''} ${(err as any)?.message || err || ''}`.toLowerCase();
  return /cancel|12501|1001|user closed|popup_closed/.test(text);
}

export async function nativeProviderSignIn(provider: 'google' | 'apple'): Promise<UserCredential> {
  const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
  try {
    if (provider === 'google') {
      const res = await FirebaseAuthentication.signInWithGoogle({ skipNativeAuth: true });
      const idToken = res.credential?.idToken;
      if (!idToken) throw new Error('Google did not return a sign-in token.');
      return await signInWithCredential(auth, GoogleAuthProvider.credential(idToken, res.credential?.accessToken));
    }
    // Apple (iOS). Apple shares the member's name only on the first sign-in,
    // and only with the phone, so keep it on the Firebase profile.
    const res = await FirebaseAuthentication.signInWithApple({ skipNativeAuth: true });
    const idToken = res.credential?.idToken;
    if (!idToken) throw new Error('Apple did not return a sign-in token.');
    const credential = new OAuthProvider('apple.com').credential({ idToken, rawNonce: res.credential?.nonce });
    const result = await signInWithCredential(auth, credential);
    const name = res.user?.displayName || '';
    if (name && !result.user.displayName) {
      try { await updateProfile(result.user, { displayName: name }); } catch { /* can be set in Edit Profile */ }
    }
    return result;
  } catch (err) {
    if (isCancel(err)) throw new SignInCancelled('cancelled');
    throw err;
  }
}

/** Sign out of the phone's Google/Apple session too, so "switch account" works. */
export async function nativeSignOut(): Promise<void> {
  try {
    const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
    await FirebaseAuthentication.signOut();
  } catch {
    // nothing signed in natively
  }
}
