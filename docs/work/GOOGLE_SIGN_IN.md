# Google sign-in — setup and runbook

How Google sign-in works in Anulekh, how it was configured (Dec 2026), and how to redo or fix it.
No secrets here — the client secret is in the git-ignored `Native-Mobile/CREDENTIALS_GOOGLE_SIGNIN.md`
(and the app does not need it).

---

## 1. How it works

```
 Android app ── @react-native-google-signin ──► phone's Google account chooser ──► ID token ─┐
 Web / desktop ── Google Identity Services popup (prompt=select_account) ──► access token ───┤
                                                                                             ▼
                                         POST /api/auth/google-login { id_token | access_token, role? }
                                                                                             │
   Backend (auth.rs) ── Google tokeninfo ──► audience ∈ GOOGLE_CLIENT_IDS? Google issuer? email verified?
                                                                                             │
             existing email → signed in      new email, no role → 428 ROLE_REQUIRED      new email + role → account
                                             (app asks "Student or Scribe?")             created, status 'unverified'
```

| Platform | Google button | Notes |
|---|---|---|
| Android | shown | chooser opens every time (`signOut()` before `signIn()`) |
| Web / desktop | shown | needs the site's address in the Web client's "Authorized JavaScript origins" |
| iOS | **hidden** | App Store guideline 4.8 needs Sign in with Apple too; Apple pill is built but hidden (`SHOW_APPLE_SIGN_IN` in `SocialSignIn.tsx`) |

**Code:**
- `src/core/googleAuth.ts` (native) · `src/core/googleAuth.web.ts` (web) — `getGoogleCredential()`
- `src/core/supabase.ts` → `supabase.auth.signInWithGoogle()`
- `src/components/auth/SocialSignIn.tsx` — pill buttons + Student/Scribe picker (used by login and register)
- `src/core/authRouting.ts` — where to go after sign-in (shared with email login)
- Backend: `Anulekh - Axum/src/auth.rs` → `google_login`, `verify_google_identity`

## 2. Google Cloud configuration (done 12 Dec 2026)

| Item | Value |
|---|---|
| Console | https://console.cloud.google.com/auth/overview?project=anulekh |
| Project | **Anulekh** — ID `anulekh`, number `230556106549` (no organisation) |
| Owner / support email | `support.anulekh@gmail.com` |
| Audience | External, **In production** |
| Branding | App name `Anulekh`; home page + privacy policy `https://mrveer-101.github.io/Anulekh-Native/`; authorised domain `mrveer-101.github.io`; **no logo** (a logo forces Google verification) |
| Scopes | default sign-in scopes: `openid`, `email`, `profile` |

### OAuth clients

| Client | Type | Details |
|---|---|---|
| **Anulekh Web** | Web application | **Client ID `230556106549-32qd7fsj7u93hda8l3oiitah5amhcn5i.apps.googleusercontent.com`** · JS origins: `http://localhost:8081` (+ add the production web address) · no redirect URIs |
| Anulekh Android (Expo) | Android | package `com.celestialsteam.anulekh` · SHA-1 `8E:C2:FC:32:BD:FE:33:17:A8:DF:11:53:6A:02:93:FC:BB:09:60:44` · client ID `230556106549-40ol5jttlsfllb054qceh56b30u85bav.apps.googleusercontent.com` |
| Anulekh Android (Play 1) | Android | package `com.celestialsteam.anulekh` · SHA-1 `ED:C7:66:E3:65:C2:71:BB:5C:4A:B8:5C:8A:CF:B1:F3:3C:59:3E:1C` · client ID `230556106549-efid5e4ukjog5ppgrtehf0mvs0ul2jqj.apps.googleusercontent.com` |
| Anulekh Android (Play 2) | Android | package `com.celestialsteam.anulekh` · SHA-1 `6D:A7:AD:8E:82:20:C3:45:0F:32:66:02:EE:2A:F9:85:87:80:4C:5E` · client ID `230556106549-0ju53s1e5436bgtekfjnkhplmkmi6mts.apps.googleusercontent.com` |
| Anulekh Android (Play 3) | Android | package `com.celestialsteam.anulekh` · SHA-1 `B2:CB:2F:D9:0D:46:09:27:96:EF:D6:1D:86:00:FF:60:CF:90:D5:17` · client ID `230556106549-vs0fd09ego7gju8a8g18s9b1sdrnic7p.apps.googleusercontent.com` |

The Web Client ID is what the app and backend use. Android clients are matched by package + SHA-1 of the
key that signed the installed app — they are needed even though their IDs are not in the code.

### Where the SHA-1 fingerprints come from

- **Expo (test APKs built with EAS):** https://expo.dev/accounts/orion-celestial/projects/anulekh/credentials →
  Android → `com.celestialsteam.anulekh` → keystore "Build Credentials WP9ELgti4f" → SHA-1.
- **Google Play (store installs):** Play Console → Anulekh → *Protected with Play* → Play Store protection →
  **Manage Play app signing** → *Copy all certificate fingerprints → Copy SHA-1*. Returns the current
  signing key, the previous signing key (key upgraded 16 Sep 2026) and the upload key — all three registered.

## 3. Configuration values

| Where | Name | Value |
|---|---|---|
| App `.env` (local dev) | `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` | Web Client ID |
| App `eas.json` (development, preview, production) | `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` | Web Client ID |
| Backend Render → Environment | `GOOGLE_CLIENT_IDS` | Web Client ID (comma-separate if more are ever added) |
| Backend local `.env` (git-ignored) | `GOOGLE_CLIENT_IDS` | Web Client ID |

The Client ID is public (it ships inside every app build). The **client secret is not used** anywhere.

## 4. Redo from scratch (checklist)

1. Google Cloud → create project → Google Auth Platform → **Get started** (name, support email, External, contact).
2. **Branding:** home page + privacy link, authorised domain, contact email, **no logo** → Save.
3. **Audience → Publish app** (if it errors, wait a minute and retry — it worked on the second try).
4. **Clients:** Web application (JS origins) + one Android client per SHA-1.
5. Put the Web Client ID in app `.env`, `eas.json`, and backend `GOOGLE_CLIENT_IDS`.
6. Deploy the backend, build a new APK (native module → needs a new build), test with two accounts.

## 5. Troubleshooting

| Symptom | Cause / fix |
|---|---|
| "Google sign-in is not set up yet" | `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` missing from the build → check `.env` / `eas.json`, rebuild. |
| "Google sign-in is not available in this version of the app yet" (Android) | `DEVELOPER_ERROR`: the installed build's signing SHA-1 is not registered as an Android client. Also wait — Google changes can take minutes to hours. |
| "Google sign-in is not available right now…" | Backend `GOOGLE_CLIENT_IDS` not set (503). |
| "This Google sign-in was not issued for Anulekh." | Token audience not in `GOOGLE_CLIENT_IDS` → wrong client ID in app or backend. |
| Web: popup blocked | Allow pop-ups for the site; the script is preloaded so this should be rare. |
| Web: Google error page about origin | Add the exact site address (scheme + host + port) to the Web client's Authorized JavaScript origins. |
| New Google user skipped "Student or Scribe?" / auto-approved | The deployed backend is older than commit `b43904b` — deploy the backend. |
