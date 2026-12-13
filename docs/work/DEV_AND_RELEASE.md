# Local development, builds and releases (Windows dev machine)

How the app was run and built in Dec 2026, and what to watch before a store release.

---

## 1. Run the app locally against the live Render backend

Node 20.18 on the default PATH (`D:\Programs\NODE-JS`) is too old for React Native 0.85 (needs ≥ 20.19.4)
and has no npm. Use the Node 24 install at **`D:\ANTI-GRAVITY\Programs\NODE-JS`** (Node 24.14, npm 11.9):

```powershell
cd D:\ANTI-GRAVITY\Anulekh\Native-Mobile
$env:Path = "D:\ANTI-GRAVITY\Programs\NODE-JS;" + $env:Path
npm install
npx expo start --web          # http://localhost:8081
```

- `.env` sets `EXPO_PUBLIC_API_URL=https://anulekh-axum.onrender.com`; on localhost the web app uses it
  when set (falls back to `http://localhost:3000` for a local backend).
- ⚠️ The Render backend uses the **live database** — test with dedicated test accounts.
- Render free plan sleeps: the first request can take 30–60 s.

## 2. Checks before committing / building

```bash
npx tsc --noEmit -p .                      # must be 0 errors
npx eslint src                             # baseline 251 problems (old); do not add new ones
npx expo export -p web     --output-dir <tmp>
npx expo export -p android --output-dir <tmp>
cd "../Anulekh - Axum" && cargo check      # backend
```

## 3. EAS builds (cloud — this PC has no Java/Android SDK)

EAS CLI is logged in as **orion-celestial** (via `EXPO_TOKEN`). Project ID `d9f3efd7-1ab3-4b4d-b3b3-cafdac5dfbe6`.

| Goal | Command | Output |
|---|---|---|
| Test APK (sideload) | `eas build --platform android --profile preview` | `.apk` |
| Play Store | `eas build --platform android --profile production` | `.aab` |
| App Store | `eas build --platform ios --profile production` | `.ipa` → `eas submit -p ios` |

- Google sign-in is a native module: **every APK built before 12 Dec lacks it** → new build needed.
- A Play-installed Anulekh may refuse a sideloaded APK ("App not installed") — different signing key; uninstall first.
- Release: bump `app.json` `version`, `android.versionCode`, `ios.buildNumber` (currently 1.2.0 / 9 / 9)
  and Render `LATEST_VERSION*` for the update popup.

## 4. ⚠️ Play upload key mismatch (fix before the next Play release)

Expo's Android keystore ("Build Credentials WP9ELgti4f", SHA-1 `8E:C2:FC…`) is **not** among Play's keys
(`ED:C7…`, `6D:A7…`, `B2:CB…`). Play only accepts bundles signed with its **upload key**, so an EAS
production `.aab` will likely be rejected. Earlier releases were probably signed with a keystore on the
old Ubuntu machine. Fix one of two ways:

1. **Have the old release keystore** (`.jks`/`.keystore` + passwords) → upload it to EAS credentials.
2. **Lost it** → Play Console → App signing → **request upload key reset**, register Expo's key as the new
   upload key (Google approves in ~1–2 days).

This does not affect test APKs or Google sign-in.

## 5. Web vs native — why the same code looks different

React Native draws with the browser on web (`react-native-web` → `<div>` + CSS) but with real Android/iOS
views on phones. Lessons from Dec 2026:

| Feature | Web | Android | Rule we follow |
|---|---|---|---|
| Shadows | CSS `box-shadow` | `elevation` drawn under the view; shows through translucent fills and stays dark while fading in | Use **`boxShadow`** (same values as before), not `shadow*` + `elevation` |
| Fade-in of shadowed views | fades as one | shadow and content fade separately | `boxShadow` + opaque backgrounds |
| Views with only a toggled background | always exist | may be **flattened** (removed) and redrawn without radius | keep decorative layers always mounted; toggle opacity; `collapsable={false}` |
| Safe area / notch | none | status bar + notch insets | keep fixed headers outside ScrollViews, inside `SafeAreaView` |

Always confirm visual changes on a real phone build — the browser preview cannot show these.

## 6. Hosting notes

- Web build: `npm run build` → `dist/`; served by `Dockerfile` (nginx:alpine) + `nginx.conf` (gzip, SPA fallback).
  Moving to self-hosted Oracle Cloud; `scripts/deploy-web.sh` + `.gcloudignore` are the old Cloud Run setup.
- Privacy policy page: `docs/index.html`, published by GitHub Pages from `mrveer-101/Anulekh-Native` `main/docs`
  → https://mrveer-101.github.io/Anulekh-Native/ (App Store + Google consent screen link). **Keep it.**
