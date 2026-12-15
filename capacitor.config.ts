// The iOS and Android apps (Capacitor). They bundle the React app built by
// `npm run build:app` (dist-app/) and talk to https://themutualpool.com for
// everything else (src/lib/native.ts). See docs/app-store/mobile-apps.md.
import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  // Must match NATIVE_APP_ID in src/server/appLinks.ts. Can't change once the
  // app is in a store.
  appId: 'com.themutualpool.app',
  appName: 'MutualPool',
  webDir: 'dist-app',
  backgroundColor: '#F8FAFC',
  ios: {
    contentInset: 'automatic',
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1500,
      launchAutoHide: false, // hidden by initNativeApp() once the app has started
      backgroundColor: '#F8FAFC',
      showSpinner: false,
    },
    FirebaseAuthentication: {
      // The Firebase web SDK keeps the session; the phone only shows the
      // Google/Apple sign-in sheet (src/lib/nativeAuth.ts).
      skipNativeAuth: true,
      providers: ['google.com', 'apple.com'],
    },
    FirebaseMessaging: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
  },
  experimental: {
    ios: {
      spm: {
        swiftToolsVersion: '6.1',
        // Avoids a Swift package name clash between the two Firebase plugins.
        packageOptions: {
          '@capacitor-firebase/authentication': { symlink: true },
          '@capacitor-firebase/messaging': { symlink: true },
        },
        // Google sign-in only: leaves the Facebook SDK out of the app.
        packageTraits: {
          '@capacitor-firebase/authentication': ['Google'],
        },
      },
    },
  },
};

export default config;
