// Only notification feeds use this scheduler. Gameplay, quotes and chain
// settlement keep their own cadence. Cursors remain owned by each feed.
export const SAVED_RESULT_POLL_MS = 5 * 60_000;
export const CHESS_INVITATION_POLL_MS = 60_000;

export function createNotificationPollScheduler({ now = Date.now } = {}) {
  const jobs = new Map();
  return async function pollWhenDue(key, intervalMs, poll) {
    let job = jobs.get(key);
    if (!job) {
      job = { nextAt: 0, running: false, failures: 0 };
      jobs.set(key, job);
    }
    if (job.running || now() < job.nextAt) return false;
    job.running = true;
    try {
      await poll();
      job.failures = 0;
      job.nextAt = now() + intervalMs;
      return true;
    } catch (error) {
      // Retry transient failures sooner than the normal saved-result interval,
      // then back off. A failing feed must not throttle any other feed.
      job.failures = Math.min(job.failures + 1, 5);
      job.nextAt = now() + Math.min(300_000, 30_000 * 2 ** (job.failures - 1));
      throw error;
    } finally {
      job.running = false;
    }
  };
}
