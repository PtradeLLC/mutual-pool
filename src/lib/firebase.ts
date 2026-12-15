// Firebase on the client is used for sign-in only (Firebase Auth). All
// application data comes from the authenticated /api endpoints; the server
// stores it in Postgres.
import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, initializeAuth, indexedDBLocalPersistence, GoogleAuthProvider, OAuthProvider, type Auth } from 'firebase/auth';
import { Capacitor } from '@capacitor/core';
import firebaseConfigJson from '../../firebase-applet-config.json';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || firebaseConfigJson.apiKey,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || firebaseConfigJson.authDomain,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || firebaseConfigJson.projectId,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || firebaseConfigJson.storageBucket,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || firebaseConfigJson.messagingSenderId,
  appId: import.meta.env.VITE_FIREBASE_APP_ID || firebaseConfigJson.appId,
};

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

// In the iOS and Android apps, getAuth() waits for a browser pop-up helper
// that the app's web view never loads, and sign-in hangs; there the session is
// kept in IndexedDB only. Sign-in itself goes through the phone (AuthModal).
function createAuth(): Auth {
  if (!Capacitor.isNativePlatform()) return getAuth(app);
  try {
    return initializeAuth(app, { persistence: indexedDBLocalPersistence });
  } catch {
    return getAuth(app); // already initialised (hot reload)
  }
}

export const auth = createAuth();

export const googleProvider = new GoogleAuthProvider();
// Sign in with Apple (Firebase Authentication > Sign-in method > Apple).
export const appleProvider = new OAuthProvider('apple.com');
appleProvider.addScope('email');
appleProvider.addScope('name');
googleProvider.setCustomParameters({
  prompt: 'select_account'
});

export default app;
