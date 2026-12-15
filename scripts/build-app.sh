#!/usr/bin/env bash
# Build the React app for the iOS and Android apps and copy it into the
# native projects (ios/, android/). The website build (npm run build) is
# separate: dist/ also holds the server bundle, which must never ship inside
# the app.
set -euo pipefail
cd "$(dirname "$0")/.."

rm -rf dist-app
APP_VERSION="${APP_VERSION:-app-$(date -u +%Y%m%d%H%M)}" npx vite build --outDir dist-app --emptyOutDir

# Source maps are for the server's error reports only (App health).
find dist-app -name '*.map' -delete
# The website's offline service worker isn't used in the app, and the promo
# video (70+ MB) streams from the website (WatchVideoModal).
rm -f dist-app/sw.js
rm -rf dist-app/videos

npx cap sync
echo "App build ready in dist-app/ and copied to ios/ and android/."
