/**
 * Google Sign-In for the native apps (Android; iOS once Sign in with Apple ships).
 *
 * Uses @react-native-google-signin/google-signin, which opens the phone's own Google account
 * chooser and returns a Google ID token. The token is sent to the backend
 * (POST /api/auth/google-login, see core/supabase.ts `signInWithGoogle`), which verifies it with
 * Google and checks that it was issued for Anulekh's OAuth client before signing the user in.
 *
 * Configuration: EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID — the "Web application" OAuth client ID from
 * Google Cloud. Android also needs an "Android" OAuth client registered with the app's package name
 * and the SHA-1 of the key that signed the installed build, otherwise Google answers DEVELOPER_ERROR.
 *
 * The web build uses googleAuth.web.ts instead, so this native module is never loaded in a browser.
 */
import { Platform } from 'react-native';
import {
  GoogleSignin,
  isErrorWithCode,
  isSuccessResponse,
  statusCodes,
} from '@react-native-google-signin/google-signin';

const WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || '';

/**
 * Whether the Google button is shown on this platform. Hidden on iOS: App Store guideline 4.8
 * requires Sign in with Apple next to Google, and that is not built yet.
 */
export const GOOGLE_SIGN_IN_ENABLED = Platform.OS === 'android';

/**
 * Result of {@link getGoogleCredential}: a token for the backend, or the user closed the chooser.
 * Native returns an ID token; the web build (googleAuth.web.ts) returns an access token.
 */
export type GoogleCredentialResult =
  | { idToken: string; accessToken?: undefined }
  | { accessToken: string; idToken?: undefined }
  | { cancelled: true };

/** Web preloads Google's script; nothing to do natively. */
export function preloadGoogleSignIn(): void {}

let configured = false;

/** Configures the native module once, on first use. */
function ensureConfigured() {
  if (configured) return;
  GoogleSignin.configure({ webClientId: WEB_CLIENT_ID });
  configured = true;
}

/**
 * Opens the Google account chooser and returns the chosen account's ID token.
 *
 * Signs out of the native Google session first, so the chooser is shown every time instead of
 * silently reusing the last account. Throws an Error with a user-facing message on failure.
 */
export async function getGoogleCredential(): Promise<GoogleCredentialResult> {
  if (!WEB_CLIENT_ID) {
    throw new Error('Google sign-in is not set up yet. Please sign in with your email or phone for now.');
  }
  ensureConfigured();
  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    try {
      await GoogleSignin.signOut();
    } catch {
      // Nothing to sign out of — fine.
    }
    const response = await GoogleSignin.signIn();
    if (!isSuccessResponse(response)) return { cancelled: true };
    const idToken = response.data.idToken;
    if (!idToken) throw new Error('Google did not return an ID token. Please try again.');
    return { idToken };
  } catch (err: any) {
    if (isErrorWithCode(err)) {
      switch (err.code) {
        case statusCodes.SIGN_IN_CANCELLED:
          return { cancelled: true };
        case statusCodes.IN_PROGRESS:
          throw new Error('Google sign-in is already open.');
        case statusCodes.PLAY_SERVICES_NOT_AVAILABLE:
          throw new Error('Google Play services are missing or out of date on this phone.');
        default:
          // '10' = DEVELOPER_ERROR: this build's signing key (SHA-1) is not registered in Google Cloud.
          if (String(err.code) === '10' || /DEVELOPER_ERROR/i.test(String(err.message))) {
            console.warn('[googleAuth] DEVELOPER_ERROR: register this build\'s SHA-1 in an Android OAuth client.');
            throw new Error('Google sign-in is not available in this version of the app yet.');
          }
      }
    }
    throw err instanceof Error ? err : new Error('Google sign-in failed. Please try again.');
  }
}

/** Clears the native Google session (called on app sign-out). Never throws. */
export async function signOutGoogle(): Promise<void> {
  if (!WEB_CLIENT_ID) return;
  try {
    ensureConfigured();
    await GoogleSignin.signOut();
  } catch {
    // Not signed in with Google — nothing to do.
  }
}
