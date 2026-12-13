/**
 * The flow page's own address. The environment serves its pages behind a prefix the
 * router does not see, so the prefix is put back when the path arrives without it, the
 * same rule the appearance form's `returnTo` follows (Q21).
 */
const SESSION_SEGMENT = /^(?<prefix>.*?)\/s\/(?<id>[^/?#]+)/;

export function sessionPath(pathname: string, basePath = ""): string {
  const groups = SESSION_SEGMENT.exec(pathname)?.groups;
  const path =
    groups === undefined ? pathname : `${groups["prefix"] ?? ""}/s/${groups["id"] ?? ""}`;
  if (basePath === "" || path === basePath || path.startsWith(`${basePath}/`)) return path;
  return `${basePath}${path}`;
}
