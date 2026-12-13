# Work log — December 2026 (Anulekh app + backend)

What was changed, why, and where it is. Newest work is at the bottom of each section.
Related: [GOOGLE_SIGN_IN.md](GOOGLE_SIGN_IN.md) · [DEV_AND_RELEASE.md](DEV_AND_RELEASE.md) ·
backend log `Anulekh - Axum/docs/work/WORK_LOG.md`.

> Secrets are **not** in this file (this folder is public via GitHub Pages). They live in the
> git-ignored `Native-Mobile/CREDENTIALS_GOOGLE_SIGNIN.md` and `CREDENTIALS_SECRET.md` on the dev machine.

---

## 0. Workspace layout (as found on 11 Dec 2026)

```
D:\ANTI-GRAVITY\Anulekh\              ← stale old git repo (ArionGD/Anulekh = same repo as Anulekh-Native). Do not commit here.
├── Anulekh - Axum\                    ← backend repo: ArionGD/Anulekh-Axum (remote "ariongd"), mrveer-101/Anulekh-Axum ("origin")
└── Native-Mobile\                     ← app repo:     ArionGD/Anulekh-Native (remote "ariongd"), mrveer-101/Anulekh-Native ("origin")
```

- Rule (`.agents/rules/pr_workflow.md`): never push straight to `main`; use a branch + pull request.
- Live backend: Render service `anulekh-axum` → https://anulekh-axum.onrender.com (live Turso database).
- The live web site (Cloud Run + `anulekh.green-era.org`) was **down** on 11 Dec; web hosting is moving to
  a self-hosted Oracle Cloud server (Docker + nginx).

## 1. Repo sync & cleanup (11 Dec)

| What | Result |
|---|---|
| Checked local vs GitHub (ariongd) | Backend `main` identical (`4913aee`). App `NEXT` identical (`979f3d5`); app `main` was 1 commit behind. |
| PR #1 `NEXT → main` (app) | Merged → `1629734`. https://github.com/ArionGD/Anulekh-Native/pull/1 |
| Root `tools/` (Android platform-tools copy, 17 MB) | Deleted — unused; adb is installed via WinGet. |
| Netlify / Vercel | `netlify.toml`, `.netlify/`, `vercel.json` removed; `.netlify/` git-ignored. |
| Stale docs | `doc.md`, `README_expo.md`, `architecture.md`, `implementation_plan.md`, `safe_implementation_roadmap.md`, `run_how.md` removed. |
| Linux-only build scripts | `scripts/build-apk.sh`, `build-bundle.sh` (+ 4 npm scripts) removed — builds use EAS. |
| Unused code | `MiniCalendar`, `StudentHomePCView`, `StudentRequestsPCView`, `ExamStatusBadge`, `RequestFilterBar`, `dev/navbar-preview`, `FloatingPillNavBar` removed. |
| Local-only junk | 5 old 1.0.2 `.aab/.apk/.ipa` (209 MB), stale `dist/`, backend `target/` (6.4 GB) + `target_local/` deleted. |
| Assets (done by the owner) | Store screenshots → `assets/App_Store`, `assets/Play_Store`; logo → `assets/images/Anulekh_Logo.png` (all 11 references updated). |
| `.easignore` | Now excludes `*.p8` and `*CREDENTIALS*.md` so secrets are never uploaded to EAS. |

## 2. UI fixes for the native apps (11–12 Dec)

Root cause of most "looks different on phone" issues: Android `elevation` shadows and view flattening
behave differently from the browser (see DEV_AND_RELEASE.md → "Web vs native").

| Issue | Fix |
|---|---|
| Bottom tab highlight square on Android | Always-mounted highlight layer with fixed radius; only opacity changes (`console/student|scribe/index.tsx`). |
| Octagon icons on intro slides | Solid pre-mixed tint + `boxShadow` instead of translucent fill + `elevation` (`landing/induction.tsx`). |
| Landing page dark/sticky fade on phones | Original design kept; all shadows → `boxShadow` with identical values; logo zoomed to fill its tile (`landing/index.tsx`). |
| Login/register | Content centred; top bar fixed under the safe area (no iPhone notch overlap), 44 pt pills; higher-contrast labels/placeholders/borders; focus ring; all shadows → `boxShadow`. |

## 3. Real Google sign-in (12 Dec)

The old "Continue with Google" button (removed 8 Dec, still in Play build code 9) sent a hard-coded
`mock-google-token` → everyone landed in one shared account. Replaced with real sign-in:

- **Android:** `@react-native-google-signin/google-signin` v17 → phone's account chooser every time.
- **Web/desktop:** Google Identity Services popup (`prompt: select_account`) from our own pill.
- **iOS:** Google hidden until Sign in with Apple exists (App Store guideline 4.8). Apple pill built but hidden.
- **New accounts** choose Student/Scribe (login) or use the selected role (register, Terms required);
  start `unverified` → normal verification.
- **Backend** verifies every token with Google and only accepts Anulekh's client ID (`GOOGLE_CLIENT_IDS`).

Full setup and runbook: [GOOGLE_SIGN_IN.md](GOOGLE_SIGN_IN.md).

## 4. Desktop code split (12 Dec)

- All desktop-only screens moved to **`src/desktop/`**; routes import them from `@/desktop`.
- `desktop/index.web.ts` = real components (web); `desktop/index.ts` = typed empty stand-ins (Android/iOS),
  so phones bundle **no desktop code** (Android bundle 5,669,676 → 5,554,882 bytes).
- One rule decides desktop: `useIsDesktopWeb()` (web and window ≥ 768 px). Tablets get the phone layout.
- Details: `docs/codebase/ARCHITECTURE.md` → "Desktop".

## 5. Commits

**App — `Native-Mobile` (branch `refactor/desktop-split`, based on `NEXT`):**

| Commit | Change | On GitHub? |
|---|---|---|
| `f2168a7` | local web can use `EXPO_PUBLIC_API_URL` (Render backend) | `NEXT` ✅ |
| `d53dfeb` | asset reorganisation + `Anulekh_Logo.png` | `NEXT` ✅ |
| `fa91ba5` | native UI fixes (tab highlight, icons, landing shadows) | `NEXT` ✅ |
| `b367925` | cleanup (Netlify/Vercel, docs, scripts, unused code) | `NEXT` ✅ |
| `e7199f6` | `.easignore` keeps secrets out of EAS uploads | `NEXT` ✅ |
| `fae476e` | Google sign-in (Android) + login/register redesign | local only |
| `0cd4b5e` | Google sign-in (web popup) | local only |
| `aeecee0` | desktop code moved to `src/desktop` | local only |
| `581e156` | desktop screens load on web only | local only |
| `44f2df4` | docs for `src/desktop` | local only |
| `c6cf192` | Google web client ID in `.env` + all EAS profiles | local only |

PR #2 `NEXT → main` (https://github.com/ArionGD/Anulekh-Native/pull/2) is open — merge on GitHub.

**Backend — `Anulekh - Axum` (branch `chore/cleanup`, based on `main` `4913aee`), all local only:**
`1f648c6` cleanup · `b43904b` strict Google ID-token checks + role step · `b108c7e` web access-token support.

## 6. Builds

| Build | Result |
|---|---|
| EAS preview APK, 11 Dec (UI fixes, before Google sign-in) | https://expo.dev/accounts/orion-celestial/projects/anulekh/builds/0f47c89a-8bf6-4f5a-ac30-d9fcb152e366 |

## 7. Open items

- [x] Owner: create the 4 Android OAuth clients (done 12 Dec 2026).
- [x] Owner: Render → Environment → `GOOGLE_CLIENT_IDS` (done; Render deploys mrveer-101/Anulekh-Axum main).
- [ ] Push backend `chore/cleanup` + app `refactor/desktop-split`, open PRs, owner merges, Render deploys.
- [ ] New preview APK → test Google sign-in with two accounts.
- [ ] **Play upload key:** Expo's keystore (`8E:C2…`) is not Play's upload key → fix before a Play release
      (DEV_AND_RELEASE.md §4).
- [ ] Optional: rotate the "Anulekh Web" client secret (it was shared in chat; the app does not use it).
- [ ] Unlink Netlify sites `tryithard` / `artemiseco` from the GitHub repo (Netlify dashboard).
- [ ] Oracle Cloud web hosting; then add its address to the Web client's JavaScript origins and `CORS_ORIGINS`.
- [ ] Later: Sign in with Apple (then show Google on iOS too).

## 8. Update — 12 Dec 2026 (afternoon)

- **Backend live with Google sign-in:** PR https://github.com/mrveer-101/Anulekh-Axum/pull/5 merged by the owner; Render redeployed (live 10:52 UTC). Render deploys from `mrveer-101/Anulekh-Axum` `main`; `GOOGLE_CLIENT_IDS` is set there. Web Google sign-in tested OK by the owner.
- **Mobile number for new Google accounts:** the "One last step" card now asks Student/Scribe, then a +91 mobile number (validated on the device). Backend requires role + phone for new Google accounts, stores `+91` + 10 digits and refuses numbers already used (409). App commit `9c716bc`; backend commit `8c321ad` → PR https://github.com/mrveer-101/Anulekh-Axum/pull/6 (merge to deploy).
- **Builds:** preview APK `c8fb7b62` cancelled (built before the phone step); replaced by `3ec1f377` → https://expo.dev/accounts/orion-celestial/projects/anulekh/builds/3ec1f377-3be1-4c81-872d-8a943387e8f8
- **How backend changes reach Render:** push a branch to `mrveer-101/Anulekh-Axum` (the ArionGD account has no write access there; the mrveer-101 account does), open a PR into `main`, owner merges → Render auto-deploys in ~10–20 min.

## 9. Code clean-up (12 Dec 2026, branch `refactor/cleanup-phases`)

| Commit | Change |
|---|---|
| `fa1f99b` | Renamed the data client `core/supabase.ts` → `core/api.ts` (`supabase` → `api`, 296 refs). No Supabase code/package was in use — data is Turso via the Rust backend, files R2/Oracle. |
| `e8405fc` | **Bug:** web visitors without a session were signed into a shared fake account (`std_test_id`, "Hi, Test"). Removed. |
| `5a11720` | **Bug:** `Alert.alert` does nothing on web (errors/confirmations invisible). New `core/alertBox()`; all 184 calls switched. |
| `42c3285` | Dead code: unused `services/api` layer (608 lines), 29 unused imports, duplicate imports; logs tidied. Lint 251 → 203. |
| `7628733` | Every Android `elevation` shadow (193 groups, 43 files) → `boxShadow` (new `core/shadow.ts` for dynamic ones). Fixes dark/heavy look on phones app-wide. |
| `eaeb8c9` | Session kept in memory; identical simultaneous reads share one request. |

Next (planned): split the five 1,500–2,200-line screens; theme colours + shared Card/Pill/EmptyState; merge student/scribe duplicates; fix lint/types per file.
