/**
 * The `detail` of an audit row is `key=value` fields. A value an administrator types (a group
 * name) is written JSON-quoted, so no text inside it can read as a field of its own.
 */

/** The fields whose value is text a person typed rather than an id or a fixed word. */
const FREE_TEXT_KEYS: ReadonlySet<string> = new Set(["name", "previousName", "group"]);

/** `group=` names the act when it opens a group row, a fixed word and never typed. */
const GROUP_ACTS: ReadonlySet<string> = new Set(["created", "changed", "deleted"]);

/** One typed value as a field, quoted so a space or an `=` inside it stays inside it. */
export function textField(key: string, value: string): string {
  return `${key}=${JSON.stringify(value)}`;
}

const KEY = /^([A-Za-z][\w.-]*)=/u;

interface Field {
  readonly key: string;
  value: string;
  readonly quoted: boolean;
  readonly first: boolean;
}

interface Read {
  readonly value: string;
  readonly end: number;
}

function quotedValue(detail: string, start: number): Read {
  let end = detail.length;
  for (let at = start + 1; at < detail.length; at += 1) {
    if (detail[at] === "\\") {
      at += 1;
    } else if (detail[at] === '"') {
      end = at + 1;
      break;
    }
  }
  const raw = detail.slice(start, end);
  try {
    const parsed: unknown = JSON.parse(raw);
    return { value: typeof parsed === "string" ? parsed : raw, end };
  } catch {
    return { value: raw.slice(1), end };
  }
}

function wordEnd(detail: string, start: number): number {
  const next = detail.indexOf(" ", start);
  return next < 0 ? detail.length : next;
}

function isLegacyText(field: Field): boolean {
  if (field.quoted || !FREE_TEXT_KEYS.has(field.key)) return false;
  return !(field.key === "group" && field.first && GROUP_ACTS.has(field.value));
}

/** One step through `detail` from `at`: a field, or a stray word an unquoted typed value runs on into. */
function step(detail: string, at: number, fields: Field[]): number {
  const key = KEY.exec(detail.slice(at));
  if (key === null) {
    const end = wordEnd(detail, at);
    const last = fields.at(-1);
    if (last !== undefined && isLegacyText(last)) last.value += ` ${detail.slice(at, end)}`;
    return end;
  }
  const start = at + key[0].length;
  const name = key[1] ?? "";
  if (detail[start] === '"') {
    const read = quotedValue(detail, start);
    fields.push({ key: name, value: read.value, quoted: true, first: fields.length === 0 });
    return read.end;
  }
  const end = wordEnd(detail, start);
  fields.push({
    key: name,
    value: detail.slice(start, end),
    quoted: false,
    first: fields.length === 0,
  });
  return end;
}

function fieldsOf(detail: string): readonly Field[] {
  const fields: Field[] = [];
  let at = 0;
  while (at < detail.length) {
    at = detail[at] === " " ? at + 1 : step(detail, at, fields);
  }
  return fields;
}

/**
 * The fields a row's detail holds. The first of a repeated key wins, so a later one cannot
 * rewrite it. A row written before typed values were quoted is read only up to its first
 * typed value: whatever follows it may be the value's own text.
 */
export function readAuditDetail(detail: string | null): ReadonlyMap<string, string> {
  const read = new Map<string, string>();
  for (const field of fieldsOf(detail ?? "")) {
    if (!read.has(field.key)) read.set(field.key, field.value);
    if (isLegacyText(field)) break;
  }
  return read;
}

/** The `detail` keys whose value is an account id. */
const ACCOUNT_KEYS = ["subject", "requester", "approver", "proposer", "target"] as const;

const ACCOUNT_ID = /^[A-Za-z0-9_-]{1,64}$/u;

/** Every value in an account field that has the shape of an account id. */
export function accountsNamedIn(detail: string | null): readonly string[] {
  const read = readAuditDetail(detail);
  return ACCOUNT_KEYS.map((key) => read.get(key)).filter(
    (id): id is string => id !== undefined && ACCOUNT_ID.test(id),
  );
}
