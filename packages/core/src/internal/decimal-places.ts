/**
 * Whether `value` is the double nearest a decimal of at most `places` places.
 * Multiplying by a power of ten is wrong on doubles (`0.57 * 100` is
 * `56.99999999999999`) and is never used (ADR-32's decimals Note).
 */
export function hasAtMostDecimalPlaces(value: number, places: number): boolean {
  return Number(value.toFixed(places)) === value;
}
