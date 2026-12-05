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
 * comes from. The day is assembled from the parts rather than parsed out of a formatted
 * string, whose separators and field order belong to the locale, and a part that is
 * missing or not the expected width throws rather than yielding a day no bound can
 * resolve against.
 */
export function calendarDate(clock: Clock, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    calendar: "gregory",
    numberingSystem: "latn",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(clock.now());

  const part = (type: Intl.DateTimeFormatPartTypes, width: number): string => {
    const found = parts.find((one) => one.type === type)?.value ?? "";
    const padded = found.padStart(width, "0");
    if (!new RegExp(`^\\d{${String(width)}}$`, "u").test(padded)) {
      throw new Error(`Calendar day in time zone ${timeZone} has no usable ${type}`);
    }
    return padded;
  };

  return `${part("year", 4)}-${part("month", 2)}-${part("day", 2)}`;
}
