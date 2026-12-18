# MutualPool iOS and Android apps

The apps are built with Capacitor from the same React code as the website.
The screens are bundled inside the app; everything else (sign-in checks,
pods, payments, chat, images) comes from https://themutualpool.com. The
website itself is unchanged and stays online.

## How the app differs from the website

| | Website | App |
|---|---|---|
| API calls | same site | `https://themutualpool.com/api/...` (src/lib/apiClient.ts) |
| Google / Apple sign-in | browser pop-up | the phone's own sign-in sheet (src/lib/nativeAuth.ts); Apple button on iPhone only |
| Notifications | in-app and email | also push notifications (src/lib/nativePush.ts, src/server/push.ts) |
| Stripe and Astra pages | full-page redirect | in-app browser; Stripe returns via `/app-return`, which reopens the app |
| Invite links, creator pages, sleeve QR links | open the website | open the app once app links are set up (below) |
| Promo video | site | streamed from the site (not bundled) |
| Old versions | always current | below `MIN_APP_VERSION` the app asks the member to update |
| Opening | homepage | the phone's still launch image, then the animated logo once per launch (src/components/AppIntro.tsx) |
| Signed out | homepage | a welcome screen: Create account / Sign in (src/components/NativeWelcome.tsx) |
| Signed in | dashboard | dashboard (no homepage) |
| Partners, Advertise, Creators pages | in the site | open the website in the in-app browser |

App id (both stores): `com.themutualpool.app`. It can't be changed after the
first store upload. To change it, edit `capacitor.config.ts`,
`src/server/appLinks.ts` (`NATIVE_APP_ID`) and the Play Store link in
`server.ts`, then regenerate `ios/` and `android/`.

## Building

```bash
npm run build:app      # builds dist-app/ and copies it into ios/ and android/
npm run app:ios        # opens Xcode
npm run app:android    # opens Android Studio
```

Run `npm run build:app` after every change to the React code, and after a
fresh clone (it also regenerates `ios/App/CapApp-SPM/symlinks`).

What you need on the Mac:
- **Xcode** from the App Store (iOS builds). Open it once to accept the licence.
- **Android Studio** (Android builds). It installs the Android SDK and Java.

## One-time setup (yours: needs your accounts)

### 1. Firebase: register the two apps
In the Firebase console, project `mutualpool-a7a3e`, go to Project settings → Your apps:
- **Add an iOS app** with bundle id `com.themutualpool.app`. Download
  `GoogleService-Info.plist`, put it in `ios/App/App/`, and add it to the
  "App" target in Xcode (drag it into the App folder, tick "Copy items if needed").
- **Add an Android app** with package name `com.themutualpool.app`. Download
  `google-services.json` and put it in `android/app/`.
- In `ios/App/App/Info.plist`, replace
  `com.googleusercontent.apps.REPLACE_WITH_REVERSED_CLIENT_ID` with the
  `REVERSED_CLIENT_ID` value from `GoogleService-Info.plist`. Google sign-in
  on iPhone needs it.
- **Android Google sign-in:** add the app's SHA-1 fingerprints (debug and
  Play app-signing) under the Android app in Firebase.

Both Firebase files are in `.gitignore`. Keep copies safe; they aren't secret,
but they belong to this project.

If the Firebase web API key has website restrictions in Google Cloud
(APIs & Services → Credentials), sign-in from the app can be blocked. Check
that the key isn't limited to themutualpool.com referrers.

### 2. Apple (needs the Apple Developer account)
- **Certificates, Identifiers & Profiles → Identifiers:** create the App ID
  `com.themutualpool.app` with **Push Notifications**, **Associated Domains**
  and **Sign in with Apple** turned on. Xcode's automatic signing can do this
  once your team is selected under Signing & Capabilities.
- **Keys:** create an APNs key (.p8) and upload it in Firebase → Project
  settings → Cloud Messaging → Apple app configuration. Without it, iPhones
  get no pushes.
- **Sign in with Apple** for the website still needs the Services ID steps
  from Phase 1, then `APPLE_SIGNIN_ENABLED=true`.

### 3. Server settings (Fly secrets, staged on your go-ahead)
| Setting | Value | What it does |
|---|---|---|
| `FIREBASE_SERVICE_ACCOUNT` | already set | needed to send pushes |
| `APPLE_TEAM_ID` | 10-character Team ID (Apple Developer → Membership) | serves `/.well-known/apple-app-site-association` so links open the iPhone app |
| `ANDROID_CERT_SHA256` | SHA-256 of the Play app-signing certificate (Play Console → App integrity), comma-separated if more than one | serves `/.well-known/assetlinks.json` so links open the Android app |
| `APP_STORE_URL` | the App Store link, once the app is listed | the "Update now" button on iPhone |
| `PLAY_STORE_URL` | defaults to the Play listing for `com.themutualpool.app` | the "Update now" button on Android |
| `MIN_APP_VERSION` | e.g. `1.1.0`; leave unset at first | app versions below this must update |

Until `APPLE_TEAM_ID` / `ANDROID_CERT_SHA256` are set, links simply open the
website as they do today.

## Before each store release
1. `npm run build:app`.
2. Raise the version: Xcode → App target → General → Version (and Build);
   Android `versionName` / `versionCode` in `android/app/build.gradle`.
3. Archive in Xcode → upload to App Store Connect → TestFlight.
   Android Studio → Build → Generate Signed App Bundle → upload to Play
   Console internal testing.
4. If the server stops supporting an older app version, set
   `MIN_APP_VERSION` after the new version is live in both stores.

## Icons and launch screen
The launch image is always light (also in dark mode) and the animated logo
starts at the same size and place, so the two look like one animation. If you
change `resources/splash.png`, keep the logo centred at 760 px on the 2732 px
square, or update `SPLASH_LOGO_RATIO` in `src/components/AppIntro.tsx`.

`resources/icon-only.png` (1024×1024) and `resources/splash*.png` are
placeholders made from the 512-pixel logo. For the store, replace
`resources/icon-only.png` with a sharp 1024×1024 square icon with no
transparency (a simpler mark without the small tagline reads better at
phone-icon size), then run:

```bash
cp resources/splash.png resources/splash-dark.png   # the launch image stays light in dark mode
npx @capacitor/assets@3 generate --assetPath resources --iconBackgroundColor '#F1EEEA' --iconBackgroundColorDark '#F1EEEA' --splashBackgroundColor '#F8FAFC' --splashBackgroundColorDark '#F8FAFC'
git checkout -- public/      # the tool also rewrites the website's icons and manifest; keep those
rm -rf icons
```

## Testing on a phone
- iPhone: plug in, pick it in Xcode, Run. Push notifications need a real
  iPhone (not the simulator) and the APNs key from step 2.
- Android: enable USB debugging, pick the phone in Android Studio, Run.
- Things to try: email, Google and Apple sign-in; get a push (e.g. mark a
  Direct Pay payment as sent to another test member); open an invite link
  from Notes or Messages; add a fee card (Stripe opens in the in-app browser,
  then returns to the app); scan a sleeve QR code; delete a test account.
