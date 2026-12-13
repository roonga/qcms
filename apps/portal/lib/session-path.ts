/**
 * The flow page's own address, read off the path the caller is rendering at. The
 * environment prefix survives because it is whatever precedes the session segment, which
 * is what a client component can know without the request (Q21); `href="."` resolved to
 * the segment above the session instead (#1079).
 */
const SESSION_SEGMENT = /^(?<prefix>.*?)\/s\/(?<id>[^/?#]+)/;

export function sessionPath(pathname: string): string {
  const groups = SESSION_SEGMENT.exec(pathname)?.groups;
  if (groups === undefined) return pathname;
  return `${groups["prefix"] ?? ""}/s/${groups["id"] ?? ""}`;
}
