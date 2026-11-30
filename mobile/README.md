# AI Companion (iPhone)

Expo / React Native app that shows the AI Companion desktop app's usage (allowances, chats waiting on you) on your phone. It talks to the desktop app over your local network or Tailscale.

## Run

```
cd mobile
npm install
npm start          # Expo dev server; use a dev build on device (camera, Bonjour and push need native code)
npm test
npm run typecheck
```

## Pair

1. On the PC, open AI Companion and turn on **Phone access** (off by default).
2. In the phone app, scan the QR code shown on the PC, or type the 8-character pairing code (`XXXX-XXXX`, single use, valid 10 minutes).
3. The phone stores the token in the iOS keychain and polls every 5 s while the app is in the foreground.

## Build (iOS)

Builds run locally on the Mac mini over `ssh macmini` (`eas build --local`); never run a bare `eas build`. See [docs/local-builds.md](docs/local-builds.md) for the one-time Mac setup.

```
npm run build:ios     # production .ipa -> build/ios/
npm run submit:ios    # upload the newest .ipa
npm run ship:ios      # both
```

Not yet set up (each needs the owner's go-ahead when the time comes):

- EAS project: `extra.eas.projectId` is not in `app.json` yet.
- App Store Connect: `submit.production.ios.ascAppId` is not in `eas.json` yet (add it once the app record exists).
- APNs key for push notifications.
