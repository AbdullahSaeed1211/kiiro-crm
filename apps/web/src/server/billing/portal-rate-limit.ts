const WINDOW_MS = 60_000
const MAX_ANSWERS = 6
const MAX_KEYS = 2_000

const attempts = new Map<string, number[]>()

/**
 * Counts one answer attempt for `key` and allows at most six a minute. The counts live in this Worker instance, so the
 * limit is per instance; the one-answer-per-version write is what makes a repeat harmless across instances.
 */
export function allowDeliverableAnswer(key: string, now = Date.now()): { allowed: boolean; retryAfterSeconds: number } {
  const recent = (attempts.get(key) ?? []).filter((at) => now - at < WINDOW_MS)
  const allowed = recent.length < MAX_ANSWERS
  if (allowed) recent.push(now)
  if (attempts.size >= MAX_KEYS && !attempts.has(key)) attempts.clear()
  attempts.set(key, recent)
  const oldest = recent[0] ?? now
  return { allowed, retryAfterSeconds: allowed ? 0 : Math.max(1, Math.ceil((oldest + WINDOW_MS - now) / 1000)) }
}
