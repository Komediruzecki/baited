/** Connected time in one calendar month (UTC), across every channel. `live` is how many were connected at `since`. */
export interface PilotUsage { month: string; ms: number; since: number; live: number }

/** Adds the time since the count last changed. Returns `prior` unchanged while the count and the month stay the same. */
export function meterUsage(prior: PilotUsage | undefined, live: number, now: number): PilotUsage | undefined {
  const month = new Date(now).toISOString().slice(0, 7);
  if (prior ? prior.live === live && prior.month === month : !live) return prior;
  const from = prior ? Math.max(prior.since, Date.parse(`${month}-01T00:00:00Z`)) : now;
  return { month, ms: (prior?.month === month ? prior.ms : 0) + Math.max(0, now - from) * (prior?.live ?? 0),
    since: Math.max(prior?.since ?? now, now), live };
}
