/**
 * profileLookup — shared helper for resolving user ids to `profiles` rows.
 *
 * Used by the student tab views (StudentHomeView, StudentPlanView, StudentRequestsView) to show the
 * scribe attached to each exam request. Reads the `profiles` table through the `api` client
 * (a custom client that calls the Rust/Axum backend The in-memory cache lives in
 * core/screenCache.ts (`profileMemo`) so that the sign-out cache wipe there also clears these entries.
 */
import { api } from '@/core/api';
import { profileMemo as cache } from '@/core/screenCache';

/**
 * Batched, short-lived lookup of other users' profiles (e.g. the scribe matched to each exam).
 *
 * Several screens need the same handful of profiles. Instead of one request per card, this helper
 * de-duplicates the ids, fetches all the missing ones in one request (`in` filter), and remembers
 * results for a couple of minutes so switching between Home, Plan and Requests doesn't fetch them
 * again. Cleared on sign-out.
 */

/** How long a cached profile (or a cached "not found") is reused before being refetched: 2 minutes. */
const TTL_MS = 2 * 60 * 1000;

/** Returns a map of id → profile (or null if not found) for the given ids. */
export async function getProfilesByIds(ids: (string | null | undefined)[]): Promise<Map<string, any>> {
  // Drop empty ids, de-duplicate, and keep only those with no fresh cache entry.
  const now = Date.now();
  const unique = Array.from(new Set(ids.filter((id): id is string => !!id)));
  const missing = unique.filter((id) => {
    const hit = cache.get(id);
    return !hit || now - hit.at > TTL_MS;
  });

  // Fetch all missing profiles in one request. Ids not found are cached as null so they are not
  // retried on every render within the TTL; on a failed request nothing is cached (retried next time).
  if (missing.length > 0) {
    const { data, error } = await api.from('profiles').select('*').in('id', missing);
    if (!error) {
      const found = new Map<string, any>((data || []).map((p: any) => [String(p.id), p]));
      missing.forEach((id) => cache.set(id, { profile: found.get(id) ?? null, at: now }));
    }
  }

  // Build the answer from the (now up-to-date) cache.
  const result = new Map<string, any>();
  unique.forEach((id) => result.set(id, cache.get(id)?.profile ?? null));
  return result;
}

/** Student ratings (all `student_reviews`, id + overall score), used to rank open requests for scribes. */
let studentReviews: { at: number; result: Promise<{ data: any[] | null; error: any }> } | null = null;
const REVIEWS_TTL_MS = 5 * 60 * 1000;

/**
 * Same shape as `api.from('student_reviews').select(...)`, but remembered for 5 minutes and shared by
 * scribe Home and Search, so the whole table is not downloaded on every visit. Failures aren't kept.
 */
export function getStudentReviews(): Promise<{ data: any[] | null; error: any }> {
  if (!studentReviews || Date.now() - studentReviews.at > REVIEWS_TTL_MS) {
    const result = Promise.resolve(api.from('student_reviews').select('student_id, rating_overall'));
    studentReviews = { at: Date.now(), result };
    result.then((r) => { if (r?.error) studentReviews = null; }, () => { studentReviews = null; });
  }
  return studentReviews.result;
}
