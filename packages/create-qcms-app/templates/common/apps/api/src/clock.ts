export interface Clock {
  now(): Date;
}

// The only place production reads wall time.
export const systemClock: Clock = {
  now: () => new Date(),
};

/**
 * The server's calendar day in one IANA zone, `YYYY-MM-DD` (ADR-45). The kernel never
 * reads a clock, so this is the only place the day that resolves a relative date bound
 * comes from. `en-CA` is asked for because its short date format is already ISO order.
 */
export function calendarDate(clock: Clock, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(clock.now());
}
