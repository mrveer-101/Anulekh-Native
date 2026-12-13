/**
 * core/polling — one small timer helper for the app's polling loops (notifications, chat).
 *
 * `startPolling(task, intervalMs)` runs `task` now and then again after each interval, where
 * `intervalMs()` is asked before every wait, so callers can speed up or slow down (or return null to
 * pause while the app is in the background). Runs never overlap. When the app comes back to the
 * foreground the task runs at once. Returns `{ stop, kick }`: `kick()` runs the task immediately
 * (e.g. when a chat opens) and restarts the wait.
 */
import { AppState, type AppStateStatus } from 'react-native';

export interface Poller { stop: () => void; kick: () => void }

export function startPolling(
  task: () => Promise<void> | void,
  intervalMs: (appState: AppStateStatus) => number | null,
): Poller {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let running = false;
  let stopped = false;

  const schedule = () => {
    if (stopped) return;
    if (timer) clearTimeout(timer);
    const ms = intervalMs(AppState.currentState);
    timer = ms === null ? null : setTimeout(run, ms);
  };

  const run = async () => {
    if (stopped || running) return;
    running = true;
    try {
      await task();
    } catch {
      // A failed run is simply retried on the next tick.
    } finally {
      running = false;
      schedule();
    }
  };

  const sub = AppState.addEventListener('change', (state) => {
    if (state === 'active') run();
    else schedule(); // switch to the background interval (or pause)
  });

  run();
  return {
    stop: () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      sub.remove();
    },
    kick: () => {
      if (timer) clearTimeout(timer);
      run();
    },
  };
}
