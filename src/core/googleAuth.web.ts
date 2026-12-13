/**
 * Google Sign-In for the web build (desktop and mobile browsers). Native apps use googleAuth.ts.
 *
 * Uses Google Identity Services' OAuth token client: our own "Sign in with Google" pill opens
 * Google's popup with `prompt: 'select_account'`, so the account chooser is shown every time. The
 * popup returns an OAuth access token, which the backend (POST /api/auth/google-login) verifies with
 * Google, checking that it was issued for Anulekh's OAuth client.
 *
 * Configuration: EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID — the "Web application" OAuth client ID. Its
 * "Authorized JavaScript origins" must list every site address the app is opened from
 * (e.g. http://localhost:8081 and the production domain), or Google refuses the popup.
 */

const WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || '';
const GIS_SRC = 'https://accounts.google.com/gsi/client';

/** The Google button is shown on web. */
export const GOOGLE_SIGN_IN_ENABLED = true;

/** A verified-by-backend Google credential, or the user closed the chooser. */
export type GoogleCredentialResult =
  | { idToken: string; accessToken?: undefined }
  | { accessToken: string; idToken?: undefined }
  | { cancelled: true };

let gisLoad: Promise<void> | null = null;

/** Loads the Google Identity Services script once. */
function loadGis(): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('No browser window.'));
  if ((window as any).google?.accounts?.oauth2) return Promise.resolve();
  if (!gisLoad) {
    gisLoad = new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = GIS_SRC;
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => {
        gisLoad = null;
        reject(new Error('Could not reach Google. Check your internet connection and try again.'));
      };
      document.head.appendChild(script);
    });
  }
  return gisLoad;
}

/**
 * Loads Google's script ahead of time (called when the sign-in screen mounts), so pressing the
 * button can open the popup immediately — browsers block popups opened after an async wait.
 */
export function preloadGoogleSignIn(): void {
  if (WEB_CLIENT_ID) loadGis().catch(() => {});
}

/**
 * Opens Google's account chooser popup and resolves with an access token.
 * Throws an Error with a user-facing message on failure.
 */
export async function getGoogleCredential(): Promise<GoogleCredentialResult> {
  if (!WEB_CLIENT_ID) {
    throw new Error('Google sign-in is not set up yet. Please sign in with your email or phone for now.');
  }
  // When the script is already loaded (preloaded), this runs synchronously inside the click,
  // which keeps the popup from being blocked.
  if (!(window as any).google?.accounts?.oauth2) await loadGis();
  const oauth2 = (window as any).google.accounts.oauth2;

  return new Promise<GoogleCredentialResult>((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: WEB_CLIENT_ID,
      scope: 'openid email profile',
      prompt: 'select_account',
      callback: (response: any) => {
        if (response?.error) {
          if (response.error === 'access_denied') resolve({ cancelled: true });
          else reject(new Error('Google sign-in failed. Please try again.'));
          return;
        }
        if (!response?.access_token) {
          reject(new Error('Google did not return a sign-in token. Please try again.'));
          return;
        }
        resolve({ accessToken: response.access_token });
      },
      error_callback: (err: any) => {
        if (err?.type === 'popup_closed') resolve({ cancelled: true });
        else if (err?.type === 'popup_failed_to_open') {
          reject(new Error('Your browser blocked the Google window. Allow pop-ups for this site and try again.'));
        } else reject(new Error('Google sign-in failed. Please try again.'));
      },
    });
    client.requestAccessToken();
  });
}

/** Signs out on web: revokes nothing (tokens are short-lived); kept for API parity. */
export async function signOutGoogle(): Promise<void> {}
