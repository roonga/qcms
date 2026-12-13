/**
 * The flow page's own address, read off the path the caller renders at: the environment
 * prefix is whatever precedes the session segment, which is all a client component can
 * know without the request (Q21). `href="."` resolved above the session instead.
 */
const SESSION_SEGMENT = /^(?<prefix>.*?)\/s\/(?<id>[^/?#]+)/;

export function sessionPath(pathname: string): string {
  const groups = SESSION_SEGMENT.exec(pathname)?.groups;
  if (groups === undefined) return pathname;
  return `${groups["prefix"] ?? ""}/s/${groups["id"] ?? ""}`;
}
