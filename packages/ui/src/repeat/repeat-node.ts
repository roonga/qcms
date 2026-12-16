/**
 * React-free and dependency-free on purpose: a server-only BFF decoder imports the
 * `__qop` vocabulary from here, and a Server Component must not pull a client
 * component into its graph through a transitive import.
 */

/** The compiler's template node, carrying its member controls once. */
export const REPEAT_GROUP_NODE_TYPE = "RepeatGroup";

/** Produced at render time and never by the compiler, so stored bytes never carry one. */
export const REPEAT_INSTANCE_NODE_TYPE = "RepeatInstance";

/**
 * Spelled here rather than imported, because this package does not depend on the
 * kernel and the import-surface test keeps it that way. It and the kernel's
 * `ANSWER_KEY_SEPARATOR` are one contract, and a test asserts they agree.
 */
export const INSTANCE_NAME_SEPARATOR = "/";

/**
 * The reserved field name a roster operation posts under. A `<button name value>`
 * contributes its pair only when it is the submitter, which is what lets one step form
 * carry several operations with no scripting (ADR-43), so a whole-step POST carries at
 * most one entry.
 */
export const ROSTER_OP_FIELD = "__qop";

export const ROSTER_OPS = ["add", "remove"] as const;
export type RosterOp = (typeof ROSTER_OPS)[number];

/** The respondent's answer to the no-JS question a filled instance's Remove asks. */
export type RemoveStage = "confirm" | "cancel";

const REMOVE_STAGE_WORDS: Readonly<Record<RemoveStage, string>> = {
  confirm: "confirmRemove",
  cancel: "cancelRemove",
};

/**
 * `token` is the one-time operation token the rendered page minted (ADR-43): the API
 * records it with the roster row, so a replayed post applies nothing. It is not a
 * credential, and refusing a replay is its only job.
 */
export interface RosterOpRequest {
  readonly op: RosterOp;
  readonly groupId: string;
  /** `remove` only. */
  readonly instanceId?: string;
  readonly token: string;
  /** `remove` only; absent on the first press. */
  readonly stage?: RemoveStage;
}

/** The `:`-joined button value, e.g. `remove:grp_x:ins_y:op_z`. */
export function rosterOpValue(request: RosterOpRequest): string {
  if (request.op === "add") return [request.op, request.groupId, request.token].join(":");
  const word = request.stage === undefined ? request.op : REMOVE_STAGE_WORDS[request.stage];
  return [word, request.groupId, request.instanceId ?? "", request.token].join(":");
}

function removeStageOf(word: string | undefined): RemoveStage | null | undefined {
  if (word === "remove") return null;
  if (word === REMOVE_STAGE_WORDS.confirm) return "confirm";
  if (word === REMOVE_STAGE_WORDS.cancel) return "cancel";
  return undefined;
}

/**
 * Total over hostile input: a respondent can type any bytes into the form, so anything
 * that is not exactly the shape {@link rosterOpValue} writes is refused. Only shape is
 * checked; whether a group or instance exists is the API's to decide.
 */
export function parseRosterOpValue(raw: string): RosterOpRequest | undefined {
  const parts = raw.split(":");
  if (parts.some((part) => part === "")) return undefined;
  if (parts[0] === "add") {
    return parts.length === 3 ? { op: "add", groupId: parts[1], token: parts[2] } : undefined;
  }
  const stage = removeStageOf(parts[0]);
  if (stage === undefined || parts.length !== 4) return undefined;
  const request = {
    op: "remove",
    groupId: parts[1],
    instanceId: parts[2],
    token: parts[3],
  } as const;
  return stage === null ? request : { ...request, stage };
}

/** Whether any field of the instance holds a value a respondent would lose by removing it. */
export function instanceHoldsAnswers(
  values: Readonly<Record<string, unknown>>,
  instanceId: string,
): boolean {
  return Object.entries(values).some(
    ([name, value]) =>
      instanceIdOfField(name) === instanceId &&
      value !== undefined &&
      value !== null &&
      value !== "" &&
      !(Array.isArray(value) && value.length === 0),
  );
}

/** The Remove button's id: the no-JS cancel's focus landing. */
export function removeButtonId(instanceId: string): string {
  return `qcms-repeat-remove-${instanceId}`;
}

/** The no-JS confirm pair's Cancel, which takes focus when the pair is shown. */
export function removeCancelId(instanceId: string): string {
  return `qcms-repeat-cancel-${instanceId}`;
}

/**
 * The field's whole identity everywhere below the API (ADR-43), so every place that
 * keys on `name` keeps keying on one opaque string and never learns instances exist.
 */
export function qualifiedFieldName(instanceId: string, questionId: string): string {
  return `${instanceId}${INSTANCE_NAME_SEPARATOR}${questionId}`;
}

/** The question a field name belongs to, with any instance qualifier removed. */
export function questionIdOfField(name: string): string {
  const at = name.lastIndexOf(INSTANCE_NAME_SEPARATOR);
  return at === -1 ? name : name.slice(at + 1);
}

/** The repeat instance a qualified field name belongs to, or undefined for an unqualified one. */
export function instanceIdOfField(name: string): string | undefined {
  const at = name.lastIndexOf(INSTANCE_NAME_SEPARATOR);
  return at === -1 ? undefined : name.slice(0, at);
}

/** The live ordinal's placeholder in an instance-label template. */
export const INSTANCE_ORDINAL_PLACEHOLDER = "{n}";

/**
 * The ordinal is recomputed after a removal, so it is presentation and never identity
 * (ADR-42): the `ins_` id is what joins. A template with no `{n}` resolves to itself.
 *
 * The replacement is a function, because a replacement string expands `$&` and `$1`.
 */
export function instanceLabelFor(template: string, ordinal: number): string {
  const text = String(ordinal);
  return template.replaceAll(INSTANCE_ORDINAL_PLACEHOLDER, () => text);
}

export const REMOVE_LABEL_PLACEHOLDER = "{label}";

/** Puts the distinguishing words first, per APG's naming practice. */
export function removeLabelFor(template: string, instanceLabel: string): string {
  return template.replaceAll(REMOVE_LABEL_PLACEHOLDER, () => instanceLabel);
}

/**
 * The focus destination after a removal empties a group. It lives here rather than
 * beside the component because a `"use server"` module needs it, and reaching for the
 * component barrel would pull the React renderer into the server graph.
 */
export function addButtonId(groupId: string): string {
  return `qcms-repeat-add-${groupId}`;
}
