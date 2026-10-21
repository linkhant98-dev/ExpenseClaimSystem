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

In `capacitor.config.ts`, set `url` (or the `CAP_SERVER_URL` environment variable) to your production address, and change `appId` to your own, e.g. `com.yourcompany.expenses`. The bundle ID must be unique in the App Store and Google Play, and **cannot change after the first release**.

```bash
npm install
export CAP_SERVER_URL=https://your-app.vercel.app
```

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

## Icons

`assets/icon.png` is the 1024px source. After changing the drawing in `scripts/icon-draw.mjs`:

```bash
npm run icons:native       # writes the iOS and Android launcher icons
```

## Keeping branches up to date

```bash
git checkout mobile && git merge main
git checkout mobile-IOS && git merge mobile
git checkout mobile-Andriod && git merge mobile
```
