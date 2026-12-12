/**
 * Google Sign-In — web build stand-in for googleAuth.ts.
 *
 * The native Google Sign-In module does not run in a browser, so Metro picks this file for web.
 * The button is shown (same design as the apps) and explains that Google sign-in is in the Android
 * app for now. A browser flow (Google Identity Services) can replace this later with the same API.
 */

/** The Google button is shown on web; pressing it explains where Google sign-in is available. */
export const GOOGLE_SIGN_IN_ENABLED = true;

/** Result of {@link getGoogleIdToken}: a token, or the user closed the account chooser. */
export type GoogleIdTokenResult = { idToken: string } | { cancelled: true };

/** Not available in the browser yet: always throws a user-facing message. */
export async function getGoogleIdToken(): Promise<GoogleIdTokenResult> {
  throw new Error(
    'Google sign-in is available in the Anulekh Android app. On the web, please sign in with your email or phone for now.'
  );
}

/** Nothing to clear on web. */
export async function signOutGoogle(): Promise<void> {}
