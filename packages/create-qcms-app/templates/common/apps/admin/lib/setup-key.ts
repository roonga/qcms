const GROUP = 4;

/**
 * The TOTP setup key in groups of four, for reading off a screen into another device. The
 * key itself is unchanged: the copy control and the authenticator both take it ungrouped.
 */
export function groupSetupKey(key: string): string {
  const groups: string[] = [];
  for (let at = 0; at < key.length; at += GROUP) groups.push(key.slice(at, at + GROUP));
  return groups.join(" ");
}
