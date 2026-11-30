# Free mobile builds on the Mac mini

iOS and Android builds run `eas build --local` on the Mac mini (`ssh macmini`), not on Expo's
build servers, so they don't use the EAS plan's build quota. Signing uses the certificates and
keystore EAS already stores for the app. Store uploads use `eas submit`, run from the dev box with
its existing Expo login (submits don't count against the quota).

```
npm run build:ios             # production .ipa                 -> build/ios/
npm run submit:ios            # upload the newest .ipa to App Store Connect
npm run ship:ios              # both
npm run build:android         # preview .apk, installable       -> build/android/
npm run build:android:store   # production .aab for Play        -> build/android/
npm run submit:android        # upload the newest .aab/.apk (needs a Play service-account key on EAS)
```

Raw form: `node scripts/local-build.mjs <build|submit|ship> <ios|android> [--profile p] [--host h]`
(`MOBILE_BUILD_HOST` also sets the host). The Mac keeps each app's work under `~/builds/<slug>/`.

## One-time Mac setup

Done already over SSH (2026-11-30): `brew install cocoapods fastlane openjdk@17` and
`brew install --cask android-commandlinetools`.

Left to do at the Mac (these need the GUI, sudo, or accepting agreements):

1. **Xcode** (iOS): install from the App Store, open it once, then in Terminal:
   ```
   sudo xcode-select -s /Applications/Xcode.app/Contents/Developer
   sudo xcodebuild -license accept
   ```
2. **Android SDK licenses**: read and accept them with
   ```
   JAVA_HOME=/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home \
   ANDROID_HOME=/opt/homebrew/share/android-commandlinetools sdkmanager --licenses
   ```
   Gradle downloads the SDK platforms, build tools and NDK it needs on the first build.
3. **Expo login**: `npx eas-cli@latest login` once, so local builds can fetch signing credentials.

Each build checks for its platform's tools first and says what is missing.

## Adding another Expo app

Copy `scripts/local-build.mjs` into the app's `scripts/`, add the npm scripts above, and add
`/build` to `.gitignore` and `.easignore`. The app needs signing credentials on EAS: if it has
never been built, run one interactive `npx eas-cli credentials` per platform first.
