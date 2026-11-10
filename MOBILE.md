# Expense Claims: mobile apps

The iOS and Android apps are a [Capacitor](https://capacitorjs.com) shell. They open the **live web app** (the `main` branch, deployed on Vercel) in a native window, so:

* every Vercel deploy updates both apps straight away, with no store re-release for normal changes;
* you only rebuild the apps to change the app name, icon, permissions or native plugins.

Inside the apps, **Take photo** uses the camera for receipts. Excel and ZIP downloads open the share sheet, where you can save to Files or Drive, or send by email.

## Branches

| Branch | Contains |
|---|---|
| `mobile` | The shared setup (this branch): `capacitor.config.ts`, `cap-shell/` (offline page), `assets/` (1024px icon), `scripts/make-native-icons.mjs` |
| `mobile-IOS` | This branch plus `ios/`, the Xcode project (Swift Package Manager, no CocoaPods needed) |
| `mobile-Andriod` | This branch plus `android/`, the Android Studio project |

## 1. Point the apps at your live site

The apps open the live site **https://expense-claim-system-ten.vercel.app** (set as `PRODUCTION_URL` in `capacitor.config.ts`). Sign-in, the API and every screen come from there, so each Vercel deploy updates the apps without a new store release. If the site moves to another address (for example a custom domain), change `PRODUCTION_URL` and run `npx cap sync` again.

To try the apps against a local dev server instead, set `CAP_SERVER_URL` before syncing:

```bash
npm install
CAP_SERVER_URL=http://localhost:3000 npx cap sync   # local testing only
npx cap sync                                       # back to the live Vercel site
```

Change `appId` to your own before the first store release, e.g. `com.yourcompany.expenses`. The bundle ID must be unique in the App Store and Google Play, and **cannot change after the first release**.

## 2. iOS (branch `mobile-IOS`)

You need a Mac with **Xcode 15 or later** and an Apple Developer account.

```bash
git checkout mobile-IOS
npm install
npx cap sync ios           # copies the config and adds the Swift packages
npx cap open ios           # opens Xcode
```

In Xcode, open **App → Signing & Capabilities**, pick your Team and set the Bundle Identifier. Run it on a simulator or iPhone, then use **Product → Archive** to upload to App Store Connect.

The camera and photo permission messages are already in `ios/App/App/Info.plist`.

## 3. Android (branch `mobile-Andriod`)

You need **Android Studio** (it installs the SDK and Java).

```bash
git checkout mobile-Andriod
npm install
npx cap sync android
npx cap open android       # opens Android Studio
```

Run it on an emulator or phone. Then use **Build → Generate Signed App Bundle** to make an `.aab` and upload it to Google Play Console. Keep the keystore safe, because every future update must be signed with it.

The camera permission is already in `android/app/src/main/AndroidManifest.xml`.

## Push notifications

The server sends every alert (approval needed, approved, rejected, paid, petty cash low) to the phone as well. Each person can turn this off in **Profile**. **Settings → Phone notifications** shows whether iPhone and Android are set up.

**iPhone (APNs)**
1. In Apple Developer, go to **Certificates, IDs & Profiles → Keys → +**, tick **Apple Push Notifications service (APNs)**, then download the `.p8` file. You can only download it once.
2. In Vercel, add these environment variables, then redeploy:
   * `APNS_KEY`: the whole contents of the `.p8` file
   * `APNS_KEY_ID`: the key's 10-character ID
   * `APNS_TEAM_ID`: your Team ID (shown in Membership)
   * `APNS_BUNDLE_ID`: the app's bundle ID, e.g. `com.sunfix.expenseclaims`
3. The `mobile-IOS` project already has the Push Notifications capability (`App.entitlements`).

**Android (Firebase Cloud Messaging)**
1. In console.firebase.google.com, create a project, then **Add app → Android** with the same application ID.
2. Download `google-services.json` and put it in `android/app/`, then run `npx cap sync android` and rebuild. The Gradle build picks it up, and the app tells the site that Firebase is present (`ExpenseClaimsFCM/1` in its user agent). Without this file the app works normally but skips phone notifications: registering without Firebase would crash the app.
3. Go to **Project settings → Service accounts → Generate new private key**. Paste the JSON, on one line, into the Vercel variable `FCM_SERVICE_ACCOUNT`, then redeploy.

## Store review checklist

Already in the apps:

| Requirement | Where |
|---|---|
| Sunfix splash screen and icon, with no alpha channel on iOS | `npm run icons:native` |
| Privacy manifest (iOS) | `ios/App/App/PrivacyInfo.xcprivacy` |
| Camera, photo library and Face ID permission messages | `ios/App/App/Info.plist` |
| Camera, notification and biometric permissions | `android/app/src/main/AndroidManifest.xml` |
| iPhone only (no iPad screenshots needed) | Xcode target, `TARGETED_DEVICE_FAMILY = 1` |
| Export compliance (standard HTTPS only) | `ITSAppUsesNonExemptEncryption = NO` in Info.plist |
| Native features: push notifications, Face ID / fingerprint app lock, camera receipts, share sheet | Profile and claim screens |
| In-app account deletion | Profile → Delete my account |
| Privacy policy, support and account-deletion pages | `/privacy`, `/support`, `/account-deletion` on your live site |

You enter these in **App Store Connect** or **Play Console**:
* **Privacy policy URL**: `https://<your-site>/privacy`. **Support URL**: `https://<your-site>/support`. Google Play also asks for a **delete-account URL**: `https://<your-site>/account-deletion`.
* **Demo accounts for the reviewer** on the live site (an employee and an approver, with a few claims), with the usernames and passwords in the review notes. Set **Settings → General → Support email** first.
* **Review notes**: "Internal expense-claim app for Sunfix staff. Native features: receipt camera, push notifications for approvals, Face ID / fingerprint lock, share sheet for Excel/ZIP exports."
* **App Privacy / Data safety answers**:
  * Collected: name, email, user ID, photos (receipts), other financial info (expense amounts), device ID (push token).
  * Used for: app functionality only.
  * Not used for tracking or advertising.
  * Encrypted in transit.
  * Users can request deletion.
* **Screenshots**: iPhone 6.9″. For Android, phone screenshots plus a 1024×500 feature graphic.
* **Age rating** 4+ / Everyone. **Category**: Business (or Finance).

## Icons

`assets/icon.png` is the 1024px source. After changing the drawing in `scripts/icon-draw.mjs`:

```bash
npm run icons:native       # writes the iOS and Android launcher icons and splash screens
```

## Keeping branches up to date

```bash
git checkout mobile && git merge main
git checkout mobile-IOS && git merge mobile
git checkout mobile-Andriod && git merge mobile
```

## Version numbers

One version for web and apps, taken from `package.json` (`"version"`). The web app shows it with the build commit in the side menu, on the sign-in page and on More (e.g. `v1.0.0 · 44d9bdc`); inside the iOS / Android app it also shows `App 1.0.0`.

For a new release:
1. Raise `version` in `package.json` on `main` (e.g. `1.1.0`), commit, and tag it: `git tag v1.1.0 && git push origin v1.1.0`.
2. Merge `main` into `mobile`, then `mobile` into `mobile-IOS` and `mobile-Andriod`.
3. iOS: set `MARKETING_VERSION` to the same version and raise `CURRENT_PROJECT_VERSION` (build number) in Xcode → App target → General. Tag `ios-v1.1.0`.
4. Android: set `versionName` to the same version and raise `versionCode` by 1 in `android/app/build.gradle`. Tag `android-v1.1.0`.
5. Run `npx cap sync` so the app reports the new version.

The App Store and Google Play need a higher build number (`CURRENT_PROJECT_VERSION` / `versionCode`) for every upload.
