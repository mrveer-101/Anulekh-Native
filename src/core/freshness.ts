/**
 * core/freshness — skips reloading a tab that was loaded moments ago.
 *
 * `loadIfStale(key, load)` calls `load` unless the same key ran within the last FRESH_MS (30 s).
 * Any save sent to the server (insert/update/delete in core/api) and any sign-in/sign-out calls
 * `markAllStale()`, so a tab always reloads after something changed. Pull-to-refresh and actions call
 * their load functions directly and are never skipped.
 */
const FRESH_MS = 30_000;
const loadedAt = new Map<string, number>();

export function loadIfStale(key: string, load: () => unknown) {
  const now = Date.now();
  const at = loadedAt.get(key);
  if (at !== undefined && now - at < FRESH_MS) return;
  loadedAt.set(key, now);
  load();
}

export function markAllStale() {
  loadedAt.clear();
}
