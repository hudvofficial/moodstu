// Coalesce concurrent mount requests, but drain again for writes during a run.
export function createCalendarSyncRunner() {
  let pending: Promise<boolean> | undefined;
  let again = false;
  async function drain() {
    let changed = false;
    try {
      do {
        again = false;
        try {
          const response = await fetch("/api/calendar/sync-worker", { method: "POST" });
          const result = await response.json();
          changed ||= !response.ok || result.processed > 0;
        } catch {
          // A partial run may have succeeded. Refresh and leave retries to the queue.
          changed = true;
        }
      } while (again);
      return changed;
    } finally {
      pending = undefined;
    }
  }
  return (afterWrite = false) => {
    if (pending && afterWrite) again = true;
    return pending ??= drain();
  };
}
