/**
 * Each audit row said as one sentence, with the people, groups, roles and workspaces it names
 * in bold. The logs store wire vocabulary in `detail`; this reads it and never shows an id or a
 * `key=value` pair. A shape it does not know reads as the act's kind alone.
 */

import { environmentLabel } from "../environment.ts";
import { formatList } from "../i18n/format.ts";
import { t, type MessageKey } from "../i18n/en.ts";

import { roleName } from "./access-group-form.ts";
import { readAuditDetail } from "./audit-detail.ts";
import { SYSTEM_ACTOR } from "./audit-wording.ts";

export interface SentencePart {
  readonly text: string;
  readonly strong?: true;
}

export type Sentence = readonly SentencePart[];

type Value = string | Sentence | { readonly strong: string };

/** A message whose `{name}` slots take plain text, bold text or a sentence of their own. */
export function sentence(key: MessageKey, values: Readonly<Record<string, Value>> = {}): Sentence {
  const parts: SentencePart[] = [];
  const template = t(key);
  let at = 0;
  for (const match of template.matchAll(/\{(\w+)\}/g)) {
    const index = match.index;
    if (index > at) parts.push({ text: template.slice(at, index) });
    const value = values[match[1] ?? ""];
    if (value === undefined) parts.push({ text: match[0] });
    else if (typeof value === "string") parts.push({ text: value });
    else if (Array.isArray(value)) parts.push(...(value as Sentence));
    else parts.push({ text: (value as { strong: string }).strong, strong: true });
    at = index + match[0].length;
  }
  if (at < template.length) parts.push({ text: template.slice(at) });
  return parts;
}

export function sentenceText(parts: Sentence): string {
  return parts.map((part) => part.text).join("");
}

const strong = (text: string): Sentence => [{ text, strong: true }];

const plain = (text: string): Sentence => [{ text }];

/** `detail` as fields: typed values whole, the first of a repeated key, legacy rows only up to their typed value. */
export function readDetail(detail: string | null): ReadonlyMap<string, string> {
  return readAuditDetail(detail);
}

function list(raw: string | undefined): readonly string[] {
  return (raw ?? "").split(",").filter((entry) => entry !== "");
}

/** The names a row's ids resolve through. */
export interface AuditNames {
  readonly people: ReadonlyMap<string, string>;
  readonly workspaces: ReadonlyMap<string, string>;
  readonly forms?: ReadonlyMap<string, string>;
  /** Who is in the workspace today; anybody else a row names is marked as removed. */
  readonly members?: ReadonlySet<string>;
  readonly locale: string;
}

function person(id: string | undefined, names: AuditNames): Sentence {
  const name = id === undefined ? undefined : names.people.get(id);
  if (id === undefined || name === undefined) return plain(t("audit.sentence.someone"));
  if (names.members !== undefined && !names.members.has(id)) {
    return [{ text: name, strong: true }, { text: t("audit.sentence.removed") }];
  }
  return strong(name);
}

function actor(
  row: { readonly actor: string; readonly actorEmail: string | null },
  names: AuditNames,
): Sentence {
  if (row.actor === SYSTEM_ACTOR) return plain(t("site.audit.system"));
  const name = names.people.get(row.actor) ?? row.actorEmail;
  return name === null ? plain(t("audit.sentence.someone")) : strong(name);
}

function workspace(id: string | undefined, names: AuditNames): Sentence {
  const name = id === undefined ? undefined : names.workspaces.get(id);
  return name === undefined ? plain(t("audit.sentence.anotherWorkspace")) : strong(name);
}

function form(id: string | null, names: AuditNames): Sentence {
  const name = id === null ? undefined : names.forms?.get(id);
  return name === undefined ? plain(t("audit.sentence.aForm")) : strong(name);
}

function roles(raw: string | undefined, names: AuditNames): Sentence {
  const named = list(raw).map(roleName);
  return named.length === 0 ? [] : [{ text: formatList(named, names.locale), strong: true }];
}

function environments(raw: string | undefined, names: AuditNames): Sentence {
  const named = list(raw).map(environmentLabel);
  if (named.length === 0) return [];
  return sentence("audit.sentence.inEnvironments", {
    environments: strong(formatList(named, names.locale)),
  });
}

function join(...sentences: readonly Sentence[]): Sentence {
  return sentences.flat();
}

/** One row of a workspace's access audit. */
export interface AccessAuditLine {
  readonly actor: string;
  readonly actorEmail: string | null;
  readonly kind: string;
  readonly environment: string | null;
  readonly formId: string | null;
  readonly detail: string | null;
}

const WORKSPACE_REQUESTS: Readonly<Record<string, MessageKey>> = {
  "second-approval-off": "audit.sentence.request.secondApprovalOff",
  "self-grant": "audit.sentence.request.selfGrant",
  "move-form": "audit.sentence.request.moveForm",
};

const REQUEST_ACTS: Readonly<Record<string, MessageKey>> = {
  request: "audit.sentence.approval.request",
  approve: "audit.sentence.approval.approve",
  reject: "audit.sentence.approval.reject",
  lapsed: "audit.sentence.approval.lapsed",
  expire: "audit.sentence.approval.expire",
};

function approvedBy(fields: ReadonlyMap<string, string>, names: AuditNames): Sentence {
  const approver = fields.get("approver");
  return approver === undefined
    ? []
    : sentence("audit.sentence.approvedBy", { approver: person(approver, names) });
}

function grantLine(row: AccessAuditLine, f: ReadonlyMap<string, string>, n: AuditNames): Sentence {
  const who = actor(row, n);
  const subject = person(f.get("subject"), n);
  if (f.get("memberRole") === "forms.owner") {
    return sentence("audit.sentence.workspaceCreated", {
      actor: who,
      person: subject,
      role: strong(roleName("forms.owner")),
    });
  }
  if (f.has("siteRole")) {
    return sentence("audit.sentence.siteAdministratorAtInstall", { person: subject });
  }
  const group = strong(f.get("group") ?? t("audit.sentence.aGroup"));
  if (f.get("act") === "reconfirm") {
    return join(
      sentence("audit.sentence.reconfirmed", { actor: who, person: subject, group }),
      f.has("byPerformer") ? sentence("audit.sentence.noOtherAdministrator") : [],
    );
  }
  return join(
    sentence("audit.sentence.added", { actor: who, person: subject, group }),
    f.has("suspended") ? sentence("audit.sentence.heldSuspended") : [],
    approvedBy(f, n),
  );
}

function groupLine(row: AccessAuditLine, f: ReadonlyMap<string, string>, n: AuditNames): Sentence {
  const who = actor(row, n);
  const name = strong(f.get("name") ?? t("audit.sentence.aGroup"));
  const scope = join(roles(f.get("roles"), n), environments(f.get("environments"), n));
  switch (f.get("group")) {
    case "created":
      return scope.length === 0
        ? sentence("audit.sentence.groupCreatedBare", { actor: who, group: name })
        : join(sentence("audit.sentence.groupCreated", { actor: who, group: name }), scope);
    case "deleted":
      return sentence("audit.sentence.groupDeleted", { actor: who, group: name });
    default: {
      const renamed = f.get("previousName");
      const rescoped = f.has("previousRoles") || f.has("previousEnvironments");
      const head =
        renamed === undefined
          ? sentence("audit.sentence.groupChanged", { actor: who, group: name })
          : sentence("audit.sentence.groupRenamed", {
              actor: who,
              before: strong(renamed),
              group: name,
            });
      return join(
        head,
        rescoped ? join(sentence("audit.sentence.nowGrants"), scope) : [],
        approvedBy(f, n),
      );
    }
  }
}

const SETTING_SWITCHES: Readonly<Record<string, readonly [MessageKey, MessageKey]>> = {
  requireSecondApprover: ["audit.sentence.secondApprovalOn", "audit.sentence.secondApprovalOff"],
  appearanceLock: ["audit.sentence.appearanceLocked", "audit.sentence.appearanceUnlocked"],
};

const WEBHOOK_ACTS: Readonly<Record<string, MessageKey>> = {
  propose: "audit.sentence.webhook.propose",
  confirm: "audit.sentence.webhook.confirm",
  withdraw: "audit.sentence.webhook.withdraw",
};

function settingLine(
  row: AccessAuditLine,
  f: ReadonlyMap<string, string>,
  n: AuditNames,
): Sentence {
  const who = actor(row, n);
  if (f.has("library")) {
    return sentence(
      f.get("library") === "marked"
        ? "audit.sentence.libraryMarkedHere"
        : "audit.sentence.libraryUnmarkedHere",
      { actor: who },
    );
  }
  if (f.get("logo") === "takedown") {
    return sentence("audit.sentence.logoTakedownHere", { actor: who });
  }
  const setting = f.get("setting") ?? "";
  const toggle = SETTING_SWITCHES[setting];
  if (toggle !== undefined) {
    const on = (f.get("value") ?? f.get("to")) === "true";
    return join(sentence(on ? toggle[0] : toggle[1], { actor: who }), approvedBy(f, n));
  }
  switch (setting) {
    case "name":
      return sentence("audit.sentence.workspaceRenamed", {
        actor: who,
        before: strong(f.get("from") ?? ""),
        after: strong(f.get("to") ?? ""),
      });
    case "archived":
      return sentence("audit.sentence.workspaceArchived", { actor: who });
    case "form-moved-out":
      return join(
        sentence("audit.sentence.formMovedOut", {
          actor: who,
          form: form(row.formId, n),
          workspace: workspace(f.get("to"), n),
        }),
        approvedBy(f, n),
      );
    case "form-moved-in":
      return join(
        sentence("audit.sentence.formMovedIn", {
          actor: who,
          form: form(row.formId, n),
          workspace: workspace(f.get("from"), n),
        }),
        approvedBy(f, n),
      );
    case "releaseWorkflow":
      return sentence("audit.sentence.releaseWorkflow", { actor: who });
    case "webhook.endpoint": {
      const key = WEBHOOK_ACTS[f.get("act") ?? ""] ?? "audit.sentence.webhook.propose";
      return sentence(key, { actor: who, form: form(row.formId, n) });
    }
    default:
      return sentence("audit.sentence.setting", { actor: who });
  }
}

function requestWhat(
  f: ReadonlyMap<string, string>,
  row: AccessAuditLine,
  n: AuditNames,
): Sentence {
  const key = WORKSPACE_REQUESTS[f.get("kind") ?? ""];
  if (key === undefined) return plain(t("audit.sentence.request.other"));
  return sentence(key, { form: form(row.formId, n) });
}

const ACCOUNT_ACTS: Readonly<Record<string, MessageKey>> = {
  create: "audit.sentence.account.create",
  resend: "audit.sentence.account.resend",
  claim: "audit.sentence.account.claim",
  disable: "audit.sentence.account.disable",
  reactivate: "audit.sentence.account.reactivate",
};

const RESETS: Readonly<Record<string, MessageKey>> = {
  password: "audit.sentence.account.resetPassword",
  factor: "audit.sentence.account.resetFactor",
};

function accountLine(
  row: { readonly actor: string; readonly actorEmail: string | null },
  f: ReadonlyMap<string, string>,
  subject: string | undefined,
  n: AuditNames,
  where: Value,
): Sentence {
  const values = { actor: actor(row, n), person: person(subject, n) };
  const act = f.get("act") ?? "";
  let head: Sentence;
  if (act === "reset") {
    head = sentence(RESETS[f.get("reset") ?? ""] ?? "audit.sentence.account.reset", values);
  } else if (act === "grant-while-unclaimed") {
    head =
      f.get("role") === "administrator"
        ? sentence("audit.sentence.account.unclaimedAdministrator", {
            ...values,
            role: strong(roleName("forms.owner")),
            workspace: where,
          })
        : sentence("audit.sentence.account.unclaimedGrant", {
            ...values,
            group: strong(f.get("group") ?? t("audit.sentence.aGroup")),
            workspace: where,
          });
  } else {
    const key = ACCOUNT_ACTS[act];
    head =
      key === undefined ? sentence("audit.sentence.account.other", values) : sentence(key, values);
  }
  const suspended = Number(f.get("suspended") ?? "0");
  return suspended > 0
    ? join(
        head,
        sentence(
          suspended === 1 ? "audit.sentence.suspendedCount.one" : "audit.sentence.suspendedCount",
          { count: String(suspended) },
        ),
      )
    : head;
}

function responseLine(key: MessageKey, row: AccessAuditLine, n: AuditNames): Sentence {
  return join(
    sentence(key, { actor: actor(row, n), form: form(row.formId, n) }),
    row.environment === null ? [] : environments(row.environment, n),
  );
}

function revokeLine(who: Sentence, f: ReadonlyMap<string, string>, n: AuditNames): Sentence {
  const subject = person(f.get("subject"), n);
  if (f.get("member") === "removed") {
    return sentence("audit.sentence.removedFromWorkspace", { actor: who, person: subject });
  }
  return sentence("audit.sentence.revoked", {
    actor: who,
    person: subject,
    group: strong(f.get("group") ?? t("audit.sentence.aGroup")),
  });
}

function administratorLine(who: Sentence, f: ReadonlyMap<string, string>, n: AuditNames): Sentence {
  const key =
    f.get("administrator") === "appointed"
      ? "audit.sentence.appointed"
      : "audit.sentence.administratorRemoved";
  return sentence(key, {
    actor: who,
    person: person(f.get("subject"), n),
    role: strong(roleName("forms.owner")),
  });
}

function linkLine(
  who: Sentence,
  row: AccessAuditLine,
  f: ReadonlyMap<string, string>,
  n: AuditNames,
): Sentence {
  const head =
    f.get("link") === "revoked"
      ? sentence("audit.sentence.linkRevoked", { actor: who, form: form(row.formId, n) })
      : sentence(
          f.get("count") === "1" ? "audit.sentence.linkMinted.one" : "audit.sentence.linkMinted",
          {
            actor: who,
            count: f.get("count") ?? "",
            form: form(row.formId, n),
          },
        );
  return join(head, row.environment === null ? [] : environments(row.environment, n));
}

function deriveLine(who: Sentence, hosts: readonly string[], n: AuditNames): Sentence {
  const [site = "", ...rest] = hosts;
  const others = [...new Set(rest)].filter((host) => host !== site);
  return join(
    sentence("audit.sentence.derive", { actor: who, host: strong(site) }),
    others.length === 0
      ? []
      : sentence("audit.sentence.deriveHosts", { hosts: strong(formatList(others, n.locale)) }),
  );
}

/** One entry of the access audit: a row, or every row one theme derivation wrote. */
export interface AccessAuditEntry<Row extends AccessAuditLine & { readonly occurredAt: string }> {
  readonly row: Row;
  /** The hosts a derivation contacted, first contact first; empty for any other act. */
  readonly hosts: readonly string[];
}

/** The longest pause between two fetches of one derivation. */
const DERIVATION_GAP_MS = 30_000;

/**
 * Folds the rows one theme derivation writes, one per host contacted (SEC-18 W4), into one
 * entry. Rows arrive newest first, so a derivation's first contact, the address typed, is its
 * last row.
 */
export function foldDerivations<Row extends AccessAuditLine & { readonly occurredAt: string }>(
  rows: readonly Row[],
): readonly AccessAuditEntry<Row>[] {
  const entries: { row: Row; hosts: string[]; earliest: number }[] = [];
  for (const row of rows) {
    const at = Date.parse(row.occurredAt);
    const last = entries.at(-1);
    const host = readDetail(row.detail).get("host") ?? "";
    if (
      row.kind === "derive" &&
      last !== undefined &&
      last.row.kind === "derive" &&
      last.row.actor === row.actor &&
      last.earliest - at <= DERIVATION_GAP_MS
    ) {
      last.hosts.unshift(host);
      last.earliest = at;
      continue;
    }
    entries.push({ row, hosts: row.kind === "derive" ? [host] : [], earliest: at });
  }
  return entries.map(({ row, hosts }) => ({ row, hosts }));
}

/** One access audit entry as one sentence. */
export function accessAuditEntrySentence(
  entry: AccessAuditEntry<AccessAuditLine & { readonly occurredAt: string }>,
  names: AuditNames,
): Sentence {
  if (entry.row.kind !== "derive") return accessAuditSentence(entry.row, names);
  return deriveLine(actor(entry.row, names), entry.hosts, names);
}

/** A workspace audit row as one sentence. */
export function accessAuditSentence(row: AccessAuditLine, names: AuditNames): Sentence {
  const f = readDetail(row.detail);
  const who = actor(row, names);
  switch (row.kind) {
    case "read":
      return responseLine("audit.sentence.read", row, names);
    case "export":
      return responseLine("audit.sentence.export", row, names);
    case "erasure":
      return responseLine("audit.sentence.erasure", row, names);
    case "grant":
      return grantLine(row, f, names);
    case "revoke":
      return revokeLine(who, f, names);
    case "administrator":
      return administratorLine(who, f, names);
    case "group":
      return groupLine(row, f, names);
    case "setting":
      return settingLine(row, f, names);
    case "derive":
      return deriveLine(who, [f.get("host") ?? ""], names);
    case "approval": {
      const key = REQUEST_ACTS[f.get("act") ?? ""] ?? "audit.sentence.approval.request";
      return sentence(key, {
        actor: who,
        requester: person(f.get("requester"), names),
        request: requestWhat(f, row, names),
      });
    }
    case "account":
      return accountLine(row, f, f.get("subject"), names, plain(t("audit.sentence.thisWorkspace")));
    case "link":
      return linkLine(who, row, f, names);
    default:
      return sentence("audit.sentence.other", { actor: who });
  }
}

/**
 * Site acts mirrored into a workspace's audit: account acts, and the library marking and the
 * logo takedown, which land as `setting` rows.
 */
export function isMirroredSiteRow(row: {
  readonly kind: string;
  readonly detail: string | null;
}): boolean {
  if (row.kind === "account") return true;
  if (row.kind !== "setting") return false;
  const fields = readDetail(row.detail);
  return fields.has("library") || fields.get("logo") === "takedown";
}

/** One row of the site audit. */
export interface SiteAuditLine {
  readonly actor: string;
  readonly actorEmail: string | null;
  readonly subject: string | null;
  readonly workspaceId: string | null;
  readonly kind: string;
  readonly detail: string | null;
}

const SITE_REQUESTS: Readonly<Record<string, MessageKey>> = {
  promote: "audit.sentence.siteRequest.promote",
  demote: "audit.sentence.siteRequest.demote",
  disable: "audit.sentence.siteRequest.disable",
  reset: "audit.sentence.siteRequest.reset",
};

/** A site audit row as one sentence. */
export function siteAuditSentence(row: SiteAuditLine, names: AuditNames): Sentence {
  const f = readDetail(row.detail);
  const who = actor(row, names);
  const subject = row.subject ?? undefined;
  switch (row.kind) {
    case "account":
      return accountLine(row, f, subject, names, workspace(row.workspaceId ?? undefined, names));
    case "administrator":
      return sentence(
        f.get("act") === "demote" ? "audit.sentence.demoted" : "audit.sentence.promoted",
        { actor: who, person: person(subject, names), role: strong(t("audit.sentence.siteRole")) },
      );
    case "approval": {
      const key = REQUEST_ACTS[f.get("act") ?? ""] ?? "audit.sentence.approval.request";
      const what = SITE_REQUESTS[f.get("kind") ?? ""];
      return sentence(key, {
        actor: who,
        requester: person(f.get("requester"), names),
        request:
          what === undefined
            ? plain(t("audit.sentence.request.other"))
            : sentence(what, { person: person(f.get("target"), names) }),
      });
    }
    case "library":
      return sentence(
        f.get("library") === "unmarked"
          ? "audit.sentence.libraryUnmarked"
          : "audit.sentence.libraryMarked",
        { actor: who, workspace: workspace(subject, names) },
      );
    case "logo":
      return sentence(
        f.get("themes") === "1" ? "audit.sentence.logoTakedown.one" : "audit.sentence.logoTakedown",
        {
          actor: who,
          count: f.get("themes") ?? "0",
        },
      );
    case "workspace": {
      if (f.get("workspace") !== "created") break;
      const named = f.get("name");
      return sentence("audit.sentence.workspaceCreatedSite", {
        actor: who,
        workspace: named === undefined ? workspace(subject, names) : strong(named),
      });
    }
    default:
      break;
  }
  return sentence("audit.sentence.other", { actor: who });
}

function accountsOf(row: SiteAuditLine): readonly string[] {
  const ids = [row.actor];
  if ((row.kind === "account" || row.kind === "administrator") && row.subject !== null) {
    ids.push(row.subject);
  }
  if (row.kind === "approval") {
    const fields = readDetail(row.detail);
    ids.push(fields.get("target") ?? "", fields.get("requester") ?? "");
  }
  return ids;
}

/** Every account id a site audit page names, for its name lookup. */
export function siteAuditAccounts(rows: readonly SiteAuditLine[]): readonly string[] {
  const ids = new Set<string>(rows.flatMap(accountsOf));
  ids.delete(SYSTEM_ACTOR);
  ids.delete("");
  return [...ids];
}

/** Forms or questions by id, under their title, or their identifier where they have none. */
export function itemNamesById(
  items: readonly {
    readonly id: string;
    readonly slug: string;
    readonly title: Readonly<Record<string, string>> | null;
  }[],
): ReadonlyMap<string, string> {
  return new Map(
    items.map((item) => {
      const title = Object.values(item.title ?? {}).find((text) => text.trim() !== "");
      return [item.id, title ?? item.slug];
    }),
  );
}
