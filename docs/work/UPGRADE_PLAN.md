# Version upgrade plan (app + backend)

Status check done **12 Dec 2026**. Nothing here is broken today; this is the plan to stay supported.
Do the steps **in order**, one at a time, each on its own branch with its own commits and a test build.
Related: [WORK_LOG.md](WORK_LOG.md) · [DEV_AND_RELEASE.md](DEV_AND_RELEASE.md).

---

## 1. Where we are

### App — `Native-Mobile`

| Item | Installed | Latest (Dec 2026) | Risk |
|---|---|---|---|
| **Expo SDK** | 56.0.17 | **58.1.3** (SDK 56 patch: 56.0.24) | 🔴 High over time — 2 majors behind |
| React Native | 0.85.3 | 0.89.0 | follows Expo (never upgrade alone) |
| React | 19.2.3 | 19.3.1 | follows Expo |
| Android target / min SDK | API 36 / 24 | — | ✅ meets Google Play today |
| NativeWind / Tailwind | 4.2.6 / 3.4.19 | 4.2.7 / 4.3.5 | 🟡 later (NativeWind 5 = Tailwind 4) |
| AsyncStorage | 2.2.0 | 3.1.1 | ✅ pinned by Expo — moves with the SDK |
| Gesture Handler | 2.31 | 3.5 | ✅ pinned by Expo |
| Reanimated / Worklets | 4.3.1 / 0.8.3 | 4.8.1 / 0.14.1 | ✅ pinned by Expo |
| Google Sign-In | 17.0.0 | 17.0.0 | ✅ current |
| TypeScript / ESLint | 6.0.3 / 9.39 | 7.0.2 / 10.17 | 🟡 optional |

**Within SDK 56, out of date** (`npx expo install --check` says "may not work correctly"):
`expo` 56.0.17→56.0.24, `expo-asset`, `expo-build-properties`, `expo-constants`, `expo-file-system`,
`expo-image`, `expo-image-picker`, `expo-linking`, `expo-location`, `expo-notifications`,
`expo-router` 56.2.16→56.2.22, `expo-splash-screen`, `expo-symbols`, and `react-native-svg`
(15.15.5 installed, SDK expects 15.15.4).

**Deprecated packages:** only 2 copies of `uuid` (≤ v10) inside tooling — one via the dev-only
`@expo/ngrok` (tunnel mode). Harmless; remove `@expo/ngrok` if tunnel mode is never used.

**Code using APIs on their way out:**

| Usage | Where | Replace with |
|---|---|---|
| `expo-file-system/legacy` (old file API; uploads depend on it) | `src/services/storageService.ts`, `src/app/console/student/request_form.tsx` | new `expo-file-system` `File` / `Paths` API (keep streaming uploads) |
| `LayoutAnimation` + `UIManager.setLayoutAnimationEnabledExperimental` (no-op on the new architecture) | `app/console/student/index.tsx`, `app/console/scribe/index.tsx`, `app/console/common/chat.tsx` | Reanimated layout animations (already used elsewhere) |
| `pointerEvents` passed as a prop (deprecated — "props.pointerEvents is deprecated" warning) | 21 uses in 16 files | `style={{ pointerEvents: ... }}` |
| `Image` from `react-native` | 7 files | optional: `expo-image` (better caching) |
| `TouchableOpacity` | 441 uses | **not deprecated — no action** (use `Pressable` for new code) |

### Backend — `Anulekh - Axum` (versions actually locked in `Cargo.lock`)

| Crate | Locked | Latest | Risk / note |
|---|---|---|---|
| **libsql** (Turso client) | **0.6.0** | **0.10.0** | 🔴 4 majors behind; pulls a second, older stack (axum 0.6, hyper 0.14, tonic 0.11) |
| axum | 0.7.9 | 0.8.9 | 🟠 route syntax change (`:id` → `{id}`, `*path` → `{*path}`) |
| tower-http | 0.5.2 | 0.7.1 | 🟡 with axum |
| reqwest | 0.12.28 | 0.13.5 | 🟡 |
| base64 | 0.22.1 | 0.23.1 | 🟡 small API changes |
| tokio, serde, lettre, aws-sdk-s3, chrono, uuid, tracing | current within major | — | ✅ `cargo update` |
| Docker base | `rust:bookworm` / `debian:bookworm-slim` | — | ✅ Debian 12 supported to 2028 |

### Tools on the dev PC

| Tool | Now | Should be |
|---|---|---|
| Node on default PATH (`D:\Programs\NODE-JS`) | **20.18 — end-of-life (Apr 2026)**, no npm | Node 24 (`D:\ANTI-GRAVITY\Programs\NODE-JS`) as the default |
| EAS CLI | 24.12.1 | 28.x (`npm install -g eas-cli`) |
| Rust | 1.100.1 | ✅ |

### Why it can't wait forever
- **Apple** requires apps to be built with the latest Xcode / iOS SDK each spring.
- **Google Play** raises the minimum Android target API every August.
- Only newer Expo SDKs ship those. Expect to be **forced** onto a newer SDK within about a year.

---

## 2. The plan (in order)

Every step: own branch → small commits → `npx tsc --noEmit` (0 errors) → `npx eslint src` (no new
problems) → web + Android export → click-through of the touched screens → **test APK on a phone**
for anything native. Backend steps: `cargo check` + local run on `local.db` (never the live Turso DB)
→ PR into `mrveer-101/Anulekh-Axum` `main` → Render deploys.

### Step 1 — Safe tidy-up within SDK 56 (low risk, ~1 hour)
1. `npx expo install --fix` (SDK 56 patch versions, fixes `react-native-svg`).
2. `pointerEvents` prop → `style.pointerEvents` (21 uses).
3. `LayoutAnimation` / `setLayoutAnimationEnabledExperimental` → Reanimated (3 files).
4. Optional: remove `@expo/ngrok` from devDependencies.
5. Test APK: tab switching, chat, landing/login animations.

### Step 2 — Backend libraries (medium, ~half a day)
1. `libsql` 0.6 → 0.10; check the connection code in `src/db.rs` (local file + Turso remote) and the
   row-reading code in `query.rs` / `auth.rs` / `admin.rs` against the new API.
2. `axum` 0.8 + `tower-http` 0.7: update route patterns in `src/main.rs`
   (`/api/scribe/achievements/:scribe_id`, `/api/certificates/view/:scribe_id`, `/uploads/*path`).
3. `reqwest` 0.13, `base64` 0.23; then `cargo update`.
4. Test locally (`DATABASE_URL=local.db TURSO_AUTH_TOKEN= cargo run`): sign-in, Google sign-in,
   `/api/query`, uploads, admin panel; then PR → merge → check Render logs.

### Step 3 — New file API for uploads (medium, needs phone testing)
1. `storageService.ts` + `request_form.tsx`: `expo-file-system/legacy` → new `File` / `Paths` API,
   keeping streaming upload (no base64) and progress.
2. Phone test: chat photo, PDF, voice note, ID proof, profile photo, hall-ticket scan; 30 MB file
   refused; airplane-mode retry.

### Step 4 — Expo SDK 56 → 57 → 58 (larger; one SDK at a time)
For each SDK:
1. Read the Expo changelog / upgrade guide for that SDK (breaking changes).
2. `npx expo install expo@^57.0.0 --fix` (then `^58`), then `npx expo-doctor`.
3. Re-check: Google Sign-In, notifications, audio (record/play), speech recognition, image picker,
   location, splash screen, Siri / Android shortcuts plugins (`plugins/`), web build.
4. Test APK + TestFlight build; bump `versionCode` / `buildNumber` only for store releases.

### Step 5 — Tooling and optional upgrades
- Make Node 24 the default PATH entry; update EAS CLI.
- Later: NativeWind 5 + Tailwind 4; TypeScript 7; ESLint 10; `expo-image` for remaining `Image` uses.

---

## 3. How to re-check versions

```bash
# App (in Native-Mobile, with Node 24 on PATH)
npx expo install --check          # packages not matching the installed SDK
npm outdated                      # installed vs latest
npm view expo dist-tags           # which SDKs exist
# Backend (in "Anulekh - Axum")
cargo update --dry-run            # newer compatible versions
grep -A1 '^name = "libsql"' Cargo.lock   # what is actually locked
```
