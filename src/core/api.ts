/**
 * api.ts — the app's single data client for the Anulekh backend.
 *
 * WHAT IT IS
 * A small query-builder client that turns calls like
 * `api.from('exam_requests').select('*').eq('student_id', id)` and `api.auth.signInWithPassword(...)`
 * into HTTP requests to the project's own Rust/Axum backend (Anulekh-Axum). The backend stores data in
 * Turso (libSQL/SQLite; `local.db` in development) and files in Cloudflare R2 / Oracle object storage.
 * (Its chainable style came from the Supabase client the app used years ago; no Supabase code remains.)
 *
 * HOW A QUERY TRAVELS
 *   api.from(table)           -> new QueryBuilder(table)
 *     .select()/.insert()/.update()/.delete()   chooses the action
 *     .eq()/.neq()/.gte()/.lte()                 appends filters (all ANDed)
 *     .order()/.limit()/.single()               shapes the result
 *   await builder                  -> builder.then() -> execute()
 *     -> POST {API_URL}/api/query  with JSON
 *        { table, action, filters, data, sortField, sortAscending, limit, single }
 *     <- { data, error }  (the backend's JSON is returned to the caller as-is)
 * The backend (Anulekh-Axum/src/query.rs) only accepts a fixed allow-list of tables (users, profiles,
 * exam_requests, scribe_applications, notifications, chat_messages, support_tickets, scribe_reviews,
 * student_reviews, assignment_requests) and builds the SQL itself.
 *
 * AUTH
 * `api.auth.*` calls the backend's /api/auth/* routes. There are no tokens: a "session" is just
 * `{ user }` saved under the AsyncStorage key 'local_db_session', and `getSession()` reads it back.
 * Google sign-in is wrapped as `api.auth.signInWithGoogle` (token from core/googleAuth).
 * Other auth flows (OTP signup, password reset, account deletion) are not wrapped here;
 * screens such as app/auth/register.tsx and app/auth/login.tsx call /api/auth/... with fetch directly.
 *
 * BEHAVIOUR NOTES (worth knowing before relying on it)
 *   - Nothing ever throws: network/HTTP failures resolve to `{ data: null, error: <string> }`.
 *     `error` is a plain string, not an object with `.message`.
 *   - `.select(columns)` ignores its argument; the backend always returns full rows (SELECT *).
 *   - `.single()` with no matching row gives `{ data: null }` with no error.
 *   - Calling `.select()` after `.insert()`/`.update()` switches the action back to 'select'.
 *   - insert/update `data` must be a single object (the backend expects a JSON map, not an array).
 *
 * Also exports `API_URL` and `friendlyAuthError()` for screens that call the backend directly.
 */
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { clearScreenCache } from '@/core/screenCache';
import { markAllStale } from '@/core/freshness';
import { signOutGoogle } from '@/core/googleAuth';

/**
 * Base URL of the Rust/Axum backend.
 * - Web build served from localhost/127.0.0.1 -> EXPO_PUBLIC_API_URL if set (e.g. the hosted Render
 *   backend), otherwise a local backend on http://localhost:3000.
 * - Everywhere else -> EXPO_PUBLIC_API_URL if set at build time, otherwise the hosted Render instance.
 */
export const API_URL = (() => {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    if (window?.location?.hostname === 'localhost' || window?.location?.hostname === '127.0.0.1') {
      return process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000';
    }
    if (window?.location?.origin) {
      return window.location.origin;
    }
  }
  return process.env.EXPO_PUBLIC_API_URL || 'https://anulekh-axum.onrender.com';
})();

// fetch() rejects with a generic "Network request failed" (or "Failed to fetch" on web)
// when the backend host is unreachable — surface that as a clear connectivity message
// instead of a confusing raw error.
/**
 * Converts any thrown value into a user-facing error string.
 *
 * @param err      The caught error (Error, string, or anything else).
 * @param fallback Message to use when `err` carries no text.
 * @returns A connectivity message for network failures, otherwise the error's own message or `fallback`.
 */
export function friendlyAuthError(err: any, fallback: string): string {
  const msg = err?.message ? String(err.message) : (typeof err === 'string' ? err : '');
  if (/network request failed/i.test(msg) || /failed to fetch/i.test(msg) || /load failed/i.test(msg)) {
    return 'Not connected to server. Please check your internet connection or try again later.';
  }
  return msg || fallback;
}

/**
 * Chainable query builder returned by `api.from(table)`.
 *
 * Each chained method only records state and returns `this`; nothing is sent until the builder is
 * awaited (via `then`), at which point `execute()` POSTs the recorded query to /api/query.
 * A builder is meant to be used once — build, await, discard.
 */
class QueryBuilder {
  // Recorded query state, serialised into the /api/query request body by execute().
  private table: string;
  private action: 'select' | 'insert' | 'update' | 'delete' = 'select';
  private filters: { column: string; operator: string; value: any }[] = [];
  private insertData: any = null;
  private updateData: any = null;
  private sortField: string | null = null;
  private sortAscending: boolean = true;
  private limitVal: number | null = null;
  private isSingle: boolean = false;

  /** @param table Database table to query; must be on the backend's allow-list or the request fails. */
  constructor(table: string) {
    this.table = table;
  }

  /**
   * Makes this a read (SELECT) query. This is also the default action.
   * @param columns Accepted for call-site readability but ignored — full rows are always returned.
   */
  select(columns?: string) {
    this.action = 'select';
    return this;
  }

  /**
   * Makes this an INSERT of one row, or of several rows when given an array (sent as one insert each).
   * @param data Column -> value object for the new row, or an array of them.
   *             On success the backend echoes this object back as `data`.
   */
  insert(data: any) {
    this.action = 'insert';
    this.insertData = data;
    return this;
  }

  /**
   * Makes this an UPDATE of the rows matched by the filters (add `.eq(...)` or every row is affected).
   * @param data Column -> new value object. The backend responds with `data: null`.
   */
  update(data: any) {
    this.action = 'update';
    this.updateData = data;
    return this;
  }

  /** Makes this a DELETE of the rows matched by the filters (always add a filter). */
  delete() {
    this.action = 'delete';
    return this;
  }

  /** Adds a `field = value` filter. Multiple filters are combined with AND. */
  eq(field: string, value: any) {
    this.filters.push({ column: field, operator: 'eq', value });
    return this;
  }

  /** Adds a `field != value` filter. */
  neq(field: string, value: any) {
    this.filters.push({ column: field, operator: 'neq', value });
    return this;
  }

  /**
   * Adds a `field > value` filter (e.g. only rows newer than a known id). On a backend without
   * support it loads without this filter and keeps only the matching rows on the phone.
   */
  gt(field: string, value: any) {
    this.filters.push({ column: field, operator: 'gt', value });
    return this;
  }

  /**
   * Adds a `field IN (values)` filter, to load related rows in one request instead of one per row.
   * Duplicates and empty values are dropped; an empty list returns no rows without a request.
   * On a backend without `in` support the select is split into one `eq` request per value (results
   * merged, so ordering/limit then apply per value) — see backendSupportsIn().
   */
  in(field: string, values: any[]) {
    const unique = Array.from(new Set((values || []).filter((v) => v !== null && v !== undefined && v !== '')));
    this.filters.push({ column: field, operator: 'in', value: unique });
    return this;
  }

  /**
   * Sorts SELECT results by one column (a later call replaces an earlier one).
   * @param field     Column name (the backend strips anything that isn't alphanumeric or `_`).
   * @param ascending Defaults to true.
   */
  order(field: string, { ascending = true } = {}) {
    this.sortField = field;
    this.sortAscending = ascending;
    return this;
  }

  /** Caps the number of rows a SELECT returns. */
  limit(val: number) {
    this.limitVal = val;
    return this;
  }

  /**
   * Asks for one row instead of an array: `data` becomes the first matching row, or null when none
   * match (no error is raised).
   */
  single() {
    this.isSingle = true;
    return this;
  }

  /**
   * Sends the recorded query to the backend.
   *
   * POSTs to `${API_URL}/api/query` and resolves with the backend's JSON body, normally
   * `{ data, error: null }`. Never rejects: network errors, non-2xx responses and non-JSON bodies all
   * resolve to `{ data: null, error: <string> }` (via friendlyAuthError).
   */
  async execute(): Promise<any> {
    // The backend inserts one row per request: a list of rows is sent as one insert each (in parallel).
    if (this.action === 'insert' && Array.isArray(this.insertData)) {
      const results: any[] = await Promise.all(this.insertData.map((row: any): Promise<any> => {
        const q = new QueryBuilder(this.table);
        q.action = 'insert';
        q.insertData = row;
        return q.execute();
      }));
      return results.find((r) => r?.error) || { data: this.insertData, error: null };
    }
    const gtFilter = this.filters.find((flt) => flt.operator === 'gt');
    if (gtFilter && this.action === 'select' && !(await backendSupportsIn())) {
      // Older backend: load without the 'gt' filter, keep only the newer rows here.
      const q = new QueryBuilder(this.table);
      q.filters = this.filters.filter((flt) => flt !== gtFilter);
      q.sortField = this.sortField;
      q.sortAscending = this.sortAscending;
      const r = await q.execute();
      if (r?.error) return r;
      const above = (x: any) => {
        const a = Number(x), b = Number(gtFilter.value);
        return Number.isFinite(a) && Number.isFinite(b) ? a > b : String(x) > String(gtFilter.value);
      };
      return { data: (r?.data || []).filter((row: any) => above(row[gtFilter.column])), error: null };
    }
    const inFilter = this.filters.find((flt) => flt.operator === 'in');
    if (inFilter && this.action === 'select') {
      if (inFilter.value.length === 0) return { data: this.isSingle ? null : [], error: null };
      if (!(await backendSupportsIn())) return this.executeInFallback(inFilter);
    }
    // Only insert/update carry a row payload; select/delete send `data: undefined` (omitted).
    const data = this.action === 'insert' ? this.insertData : (this.action === 'update' ? this.updateData : undefined);
    const body = JSON.stringify({
      table: this.table,
      action: this.action,
      filters: this.filters,
      data,
      sortField: this.sortField,
      sortAscending: this.sortAscending,
      limit: this.limitVal,
      single: this.isSingle
    });
    if (this.action !== 'select') {
      markAllStale(); // something changed: tabs reload on their next visit
      return sendQuery(body);
    }
    // Identical reads made at the same moment (e.g. several tabs loading the profile) share one
    // request. Nothing is cached afterwards, so data is never stale. Each caller gets its own copy.
    let pending = inflightSelects.get(body);
    if (!pending) {
      pending = sendQuery(body).finally(() => inflightSelects.delete(body));
      inflightSelects.set(body, pending);
    }
    const result = await pending;
    return result == null ? result : JSON.parse(JSON.stringify(result));
  }

  /** Older backend: one `eq` request per value of the `in` filter, results merged. */
  private async executeInFallback(inFilter: { column: string; operator: string; value: any[] }): Promise<any> {
    const others = this.filters.filter((flt) => flt !== inFilter);
    const results: any[] = await Promise.all(inFilter.value.map((v): Promise<any> => {
      const q = new QueryBuilder(this.table);
      q.filters = [...others, { column: inFilter.column, operator: 'eq', value: v }];
      q.sortField = this.sortField;
      q.sortAscending = this.sortAscending;
      q.limitVal = this.limitVal;
      return q.execute();
    }));
    const failed = results.find((r) => r?.error);
    if (failed) return failed;
    const rows = results.flatMap((r) => r?.data || []);
    return { data: this.isSingle ? (rows[0] ?? null) : rows, error: null };
  }

  // Support thenable for direct await calls
  then(onfulfilled?: (value: any) => any, onrejected?: (reason: any) => any) {
    return this.execute().then(onfulfilled, onrejected);
  }
}

/**
 * Whether the backend understands the `in` and `gt` filters (both arrived together; asked once, then remembered). Servers that support
 * it reject a non-array `in` value with "'in' filter value must be an array"; older servers treat it
 * as a normal equality and answer without an error. A network failure is not remembered.
 */
let inSupport: Promise<boolean> | null = null;
function backendSupportsIn(): Promise<boolean> {
  if (!inSupport) {
    inSupport = sendQuery(JSON.stringify({
      table: 'profiles', action: 'select', limit: 1,
      filters: [{ column: 'id', operator: 'in', value: 'probe' }],
    })).then((r) => {
      if (typeof r?.error === 'string' && r.error.includes("'in' filter")) return true;
      if (r?.error) { inSupport = null; return false; } // network/other error: ask again next time
      return false;
    });
  }
  return inSupport;
}

/** Identical in-flight SELECT requests, keyed by request body (see QueryBuilder.execute). */
const inflightSelects = new Map<string, Promise<any>>();

/** POSTs one query to /api/query. Never throws: failures resolve to `{ data: null, error }`. */
async function sendQuery(body: string): Promise<any> {
    try {
      const res = await fetch(`${API_URL}/api/query`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      });
      
      // The backend replies with JSON on success but a plain-text message on errors, so parse defensively.
      const resText = await res.text();
      let result: any = {};
      try {
        result = JSON.parse(resText);
      } catch {
        result = { error: resText };
      }
      // Non-2xx: turn into a thrown error so the single catch below shapes the response.
      if (!res.ok) {
        throw new Error(result.error || 'Query failed');
      }
      return result;
    } catch (err: any) {
      return { data: null, error: friendlyAuthError(err, 'Query failed') };
    }
}

/**
 * `auth` namespace, backed by the Axum /api/auth/* routes and AsyncStorage.
 * The stored "session" ('local_db_session') is simply `{ user }` — there is no token or expiry, and
 * other requests are not authenticated with it.
 */
const SESSION_KEY = 'local_db_session';

/** The saved session kept in memory after the first read (undefined = not read yet, null = signed out). */
let memSession: any | null | undefined = undefined;

/** Saves the session to memory and to AsyncStorage (the only place that writes it). */
async function saveSession(session: any | null): Promise<void> {
  memSession = session;
  markAllStale(); // signed in/out: every tab must load again
  if (session) await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(session));
  else await AsyncStorage.removeItem(SESSION_KEY);
}

/** Loads the session once from AsyncStorage; later calls use the in-memory copy. */
async function loadSession(): Promise<any | null> {
  if (memSession === undefined) {
    const val = await AsyncStorage.getItem(SESSION_KEY);
    memSession = val ? JSON.parse(val) : null;
  }
  return memSession;
}

const authClient = {
  /**
   * Creates an account via POST /api/auth/signup and, on success, stores `{ user }` as the session
   * (so the new user is signed in immediately).
   * @returns `{ data: { user }, error: null }` or `{ data: { user: null }, error: <string> }`.
   */
  signUp: async ({ email, password }: { email: string; password?: string }) => {
    try {
      const res = await fetch(`${API_URL}/api/auth/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      });
      const resText = await res.text();
      let data: any = {};
      try {
        data = JSON.parse(resText);
      } catch {
        data = { error: resText };
      }
      if (data.user?.email) {
        const lower = String(data.user.email).toLowerCase();
        if (lower.endsWith('@anulekh.app') || lower.endsWith('@anulekh.internal') || lower.startsWith('phone_') || lower.startsWith('user_')) {
          data.user.email = '';
        }
      }

      const session = { user: data.user };
      await saveSession(session);
      return { data: { user: data.user }, error: null };
    } catch (err: any) {
      return { data: { user: null }, error: friendlyAuthError(err, 'Signup failed') };
    }
  },

  /**
   * Signs in via POST /api/auth/signin. The caller may pass `email`, `phone` or a generic
   * `identifier` (email or phone) together with `password`; the backend decides how to match it.
   * On success stores `{ user }` under 'local_db_session'.
   * @returns `{ data: { user }, error: null }` or `{ data: { user: null }, error: <string> }`.
   */
  signInWithPassword: async ({
    email,
    phone,
    identifier,
    password
  }: {
    email?: string;
    phone?: string;
    identifier?: string;
    password?: string;
  }) => {
    try {
      const res = await fetch(`${API_URL}/api/auth/signin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, phone, identifier, password })
      });
      const resText = await res.text();
      let data: any = {};
      try {
        data = JSON.parse(resText);
      } catch {
        data = { error: resText };
      }
      if (!res.ok) throw new Error(data.error || data.message || 'Signin failed');

      if (data.user?.email) {
        const lower = String(data.user.email).toLowerCase();
        if (lower.endsWith('@anulekh.app') || lower.endsWith('@anulekh.internal') || lower.startsWith('phone_') || lower.startsWith('user_')) {
          data.user.email = '';
        }
      }

      const session = { user: data.user };
      await saveSession(session);
      return { data: session, error: null };
    } catch (err: any) {
      return { data: { user: null }, error: friendlyAuthError(err, 'Signin failed') };
    }
  },

  /**
   * Signs in with Google via POST /api/auth/google-login, using the credential from
   * core/googleAuth `getGoogleCredential`: an ID token (native apps) or an access token (web).
   * The backend verifies it with Google.
   *
   * - Existing account (matched by the Google email): signs in.
   * - New account: the backend needs a role and a mobile number first. Without both it answers
   *   428 `ROLE_REQUIRED`, returned here as `needsRole: true` so the screen can ask "Student or
   *   Scribe?" and the number, then call again with the same token, `role` and `phone` (+91…).
   *   A number already used by another account comes back as an error (HTTP 409).
   *
   * On success stores `{ user }` under 'local_db_session', like `signInWithPassword`.
   * @returns `{ data: { user }, error: null }`, `{ data: { user: null }, error: null, needsRole: true }`
   *   or `{ data: { user: null }, error: <string> }`.
   */
  signInWithGoogle: async ({
    idToken,
    accessToken,
    role,
    phone,
  }: {
    idToken?: string;
    accessToken?: string;
    role?: 'student' | 'scribe';
    phone?: string;
  }): Promise<{ data: { user: any }; error: string | null; needsRole?: boolean }> => {
    try {
      const res = await fetch(`${API_URL}/api/auth/google-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id_token: idToken, access_token: accessToken, role, phone }),
      });
      const resText = await res.text();
      if (res.status === 428 && resText.trim() === 'ROLE_REQUIRED') {
        return { data: { user: null }, error: null, needsRole: true };
      }
      let data: any = {};
      try {
        data = JSON.parse(resText);
      } catch {
        data = { error: resText };
      }
      if (!res.ok || !data.user) throw new Error(data.error || data.message || 'Google sign-in failed');

      const session = { user: data.user };
      await saveSession(session);
      return { data: session, error: null };
    } catch (err: any) {
      return { data: { user: null }, error: friendlyAuthError(err, 'Google sign-in failed') };
    }
  },

  /**
   * Reads the locally stored session (no network call).
   * @returns `{ data: { session } }` where session is `{ user }` or null when signed out.
   */
  getSession: async () => {
    try {
      const stored = await loadSession();
      // A copy, so callers can never change the saved session by accident.
      const session = stored ? JSON.parse(JSON.stringify(stored)) : null;
      if (session?.user?.email) {
        const lower = String(session.user.email).toLowerCase();
        if (lower.endsWith('@anulekh.app') || lower.endsWith('@anulekh.internal') || lower.startsWith('phone_') || lower.startsWith('user_')) {
          session.user.email = '';
        }
      }
      return { data: { session }, error: null };
    } catch (err: any) {
      return { data: { session: null }, error: err.message || err };
    }
  },

  /**
   * Signs out locally: removes the stored session, wipes per-user screen/profile caches and clears
   * the native Google session. Makes no backend call.
   */
  /**
   * Merges fields into the signed-in user of the saved session (e.g. after changing the email) and
   * returns the updated user, or null when nobody is signed in.
   */
  updateSessionUser: async (patch: Record<string, any>): Promise<any | null> => {
    const stored = await loadSession();
    if (!stored?.user) return null;
    const next = { ...stored, user: { ...stored.user, ...patch } };
    await saveSession(next);
    return { ...next.user };
  },

  signOut: async () => {
    try {
      await saveSession(null);
      // Cached screens/profiles belong to this user — never show them to the next one.
      await clearScreenCache();
      await signOutGoogle();
      return { error: null };
    } catch (err: any) {
      return { error: err.message || err };
    }
  }
};

/**
 * The client object imported throughout the app (`import { api } from '@/core/api'`).
 * `from(table)` returns a fresh query builder per call; `auth` is the shared auth namespace above.
 */
export const api = {
  auth: authClient,
  from: (table: string) => new QueryBuilder(table)
};

/**
 * Placeholder default export that renders nothing; this module is not a screen. It exists only so
 * tooling that expects a default export (e.g. Expo Router route scanning) stays quiet.
 */
export default function ApiNonRoute() {
  return null;
}

