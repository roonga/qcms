// @ts-check
/**
 * Reads back what a scripted assistant run actually left behind, so a scenario is judged on
 * the forms, versions, links and rules the API reports rather than on what the reply claimed.
 * `buildSnapshot` is pure and covered by `end-state.test.ts`; the fetch half needs a stack.
 */

import { writeFileSync } from "node:fs";
import { argv, env, exit, stderr, stdout } from "node:process";
import { pathToFileURL } from "node:url";

export const DEFAULT_API_BASE_URL = "http://127.0.0.1:7010";

/** The private BFF-to-API contract. No browser sends either of these. */
export const INTERNAL_TOKEN_HEADER = "x-qcms-internal-token";
export const ADMIN_SESSION_HEADER = "x-qcms-admin-session";
export const ENVIRONMENT_HEADER = "x-qcms-environment";

/**
 * @param {unknown} value
 * @param {string} fallback
 * @returns {string}
 */
function localized(value, fallback) {
  if (typeof value === "string") return value;
  if (value === null || typeof value !== "object") return fallback;
  const map = /** @type {Record<string, unknown>} */ (value);
  const english = map["en"];
  if (typeof english === "string") return english;
  const first = Object.values(map).find((entry) => typeof entry === "string");
  return typeof first === "string" ? first : fallback;
}

/**
 * The draft definition carries the structure; there is no endpoint that counts it.
 *
 * @param {unknown} draft
 * @returns {{ title: string; questionCount: number; ruleCount: number }}
 */
export function readDraft(draft) {
  if (draft === null || typeof draft !== "object") {
    return { title: "", questionCount: 0, ruleCount: 0 };
  }
  const definition = /** @type {Record<string, unknown>} */ (draft);
  const steps = Array.isArray(definition["steps"]) ? definition["steps"] : [];
  const rules = Array.isArray(definition["rules"]) ? definition["rules"] : [];
  const questionCount = steps.reduce((total, entry) => {
    const items = /** @type {Record<string, unknown>} */ (entry)["items"];
    return total + (Array.isArray(items) ? items.length : 0);
  }, 0);

  return {
    title: localized(definition["title"], ""),
    questionCount,
    ruleCount: rules.length,
  };
}

/**
 * The questions one draft pins, in document order and through a repeating group, as
 * `questionId` and the version the pin names.
 *
 * @param {unknown} draft
 * @returns {{ questionId: string; version: number | null }[]}
 */
export function draftPins(draft) {
  if (draft === null || typeof draft !== "object") return [];
  /** @type {{ questionId: string; version: number | null }[]} */
  const pins = [];
  /** @param {unknown[]} items */
  const walk = (items) => {
    for (const entry of items) {
      if (entry === null || typeof entry !== "object") continue;
      const item = /** @type {Record<string, unknown>} */ (entry);
      if (typeof item["questionId"] === "string") {
        const version = item["version"];
        pins.push({
          questionId: item["questionId"],
          version: typeof version === "number" ? version : null,
        });
        continue;
      }
      if (Array.isArray(item["items"])) walk(item["items"]);
    }
  };
  const steps = /** @type {Record<string, unknown>} */ (draft)["steps"];
  for (const step of Array.isArray(steps) ? steps : []) {
    const items = /** @type {Record<string, unknown>} */ (step)["items"];
    if (Array.isArray(items)) walk(items);
  }
  return pins;
}

/**
 * The settings a scenario may assert, read off one question definition. `null` says the
 * setting is absent, which is the whole point: a date with no upper bound accepts the year
 * 2100, and a scenario has to be able to see that.
 *
 * @param {unknown} definition
 * @returns {Record<string, unknown>}
 */
export function questionSettings(definition) {
  const held = definition === null || typeof definition !== "object" ? {} : definition;
  const question = /** @type {Record<string, unknown>} */ (held);
  const raw = question["constraints"];
  const constraints = /** @type {Record<string, unknown>} */ (
    raw === null || typeof raw !== "object" ? {} : raw
  );
  const options = question["options"];
  /** @param {unknown} value */
  const text = (value) => (typeof value === "string" ? value : null);
  /** @param {unknown} value */
  const number = (value) => (typeof value === "number" ? value : null);

  return {
    type: text(question["type"]),
    label: localized(question["label"], ""),
    required: question["required"] === true,
    optionCount: Array.isArray(options) ? options.length : null,
    dateMin: question["type"] === "date" ? text(constraints["min"]) : null,
    dateMax: question["type"] === "date" ? text(constraints["max"]) : null,
    pattern: text(constraints["pattern"]),
    minSelected: number(constraints["minSelected"]),
    maxSelected: number(constraints["maxSelected"]),
  };
}

/**
 * Every version of every question the library holds, keyed `questionId@version` and again
 * by `questionId` for the newest, which is what a pin naming no version resolves to.
 *
 * @param {unknown} listed the body of `GET /admin/questions?versions=all`
 * @returns {Map<string, unknown>}
 */
export function definitionsByPin(listed) {
  /** @type {Map<string, unknown>} */
  const byPin = new Map();
  const rows = /** @type {Record<string, unknown>} */ (listed ?? {})["questions"];
  for (const entry of Array.isArray(rows) ? rows : []) {
    const row = /** @type {Record<string, unknown>} */ (entry);
    const id = row["questionId"];
    if (typeof id !== "string") continue;
    const versions = Array.isArray(row["versions"]) ? row["versions"] : [];
    let newest = -1;
    for (const candidate of versions) {
      const version = /** @type {Record<string, unknown>} */ (candidate);
      const at = version["version"];
      if (typeof at !== "number") continue;
      byPin.set(`${id}@${String(at)}`, version["definition"]);
      if (at > newest) {
        newest = at;
        byPin.set(id, version["definition"]);
      }
    }
  }
  return byPin;
}

/**
 * @param {{ detail: Record<string, unknown>; links?: Record<string, unknown>;
 *   releases?: Record<string, unknown>; definitions?: Map<string, unknown> }} payloads
 * @returns {Record<string, unknown>}
 */
export function formSnapshot({ detail, links, releases, definitions }) {
  const draft = readDraft(detail["draft"]);
  const versions = Array.isArray(detail["versions"]) ? detail["versions"] : [];
  const releaseList = Array.isArray(releases?.["releases"]) ? releases["releases"] : [];
  const linkList = Array.isArray(links?.["links"]) ? links["links"] : [];

  const library = definitions ?? new Map();

  return {
    formId: detail["formId"] ?? null,
    title: draft.title,
    questionCount: draft.questionCount,
    ruleCount: draft.ruleCount,
    versionCount: versions.length,
    // The settings a scenario asserts, so a bound that was never set is visible as absent
    // rather than inferred from what the assistant said about it.
    questions: draftPins(detail["draft"]).map((pin) => ({
      questionId: pin.questionId,
      version: pin.version,
      ...questionSettings(
        library.get(
          pin.version === null ? pin.questionId : `${pin.questionId}@${String(pin.version)}`,
        ),
      ),
    })),
    releases: releaseList.map((entry) => {
      const release = /** @type {Record<string, unknown>} */ (entry);
      return { environment: release["environment"], version: release["version"] };
    }),
    // A revoked or expired link is not one the person can open, so it is not one this counts.
    links: linkList
      .filter((entry) => /** @type {Record<string, unknown>} */ (entry)["state"] === "active")
      .map((entry) => {
        const link = /** @type {Record<string, unknown>} */ (entry);
        return { environment: link["environment"], state: link["state"] };
      }),
  };
}

/**
 * @param {readonly { detail: Record<string, unknown>; links?: Record<string, unknown>;
 *   releases?: Record<string, unknown> }[]} forms
 * @param {{ library?: unknown; readAt?: string }} [context] the question library, and the
 *   date the snapshot was read, which is what a scenario's `today` resolves to
 * @returns {{ readAt: string | null; forms: Record<string, unknown>[] }}
 */
export function buildSnapshot(forms, context = {}) {
  const definitions = definitionsByPin(context.library);
  return {
    readAt: context.readAt ?? null,
    forms: forms.map((payloads) => formSnapshot({ ...payloads, definitions })),
  };
}

/**
 * @param {Readonly<Record<string, string | undefined>>} environment
 * @returns {{ baseUrl: string; internalToken: string; session: string }}
 */
export function resolveAccess(environment) {
  const internalToken = environment["QCMS_INTERNAL_TOKEN"];
  const session = environment["QCMS_AGENT_REVIEW_SESSION"];
  if (
    internalToken === undefined ||
    internalToken === "" ||
    session === undefined ||
    session === ""
  ) {
    throw new Error(
      "set QCMS_INTERNAL_TOKEN to the stack's channel token and QCMS_AGENT_REVIEW_SESSION to an " +
        "admin session token; both are headers the API requires and neither belongs in a flag",
    );
  }
  const baseUrl = environment["QCMS_API_BASE_URL"] ?? DEFAULT_API_BASE_URL;
  return { baseUrl: baseUrl.replace(/\/+$/u, ""), internalToken, session };
}

/**
 * @param {{ baseUrl: string; internalToken: string; session: string }} access
 * @param {string} path
 * @param {string} environment
 * @returns {Promise<Record<string, unknown>>}
 */
async function read(access, path, environment) {
  const response = await fetch(`${access.baseUrl}/admin${path}`, {
    headers: {
      [INTERNAL_TOKEN_HEADER]: access.internalToken,
      [ADMIN_SESSION_HEADER]: access.session,
      [ENVIRONMENT_HEADER]: environment,
      accept: "application/json",
    },
  });
  if (!response.ok) {
    throw new Error(`GET /admin${path} answered ${String(response.status)}`);
  }
  return /** @type {Record<string, unknown>} */ (await response.json());
}

/** The API's largest page, so a whole-list read costs as few requests as it can. */
const EVERY_PAGE_SIZE = 200;

/**
 * Every row of a paged admin list, read a page at a time until its `total` is reached.
 *
 * @param {{ baseUrl: string; internalToken: string; session: string }} access
 * @param {string} path the list route, with any query of its own
 * @param {string} key the member the rows arrive under
 * @param {string} environment
 * @returns {Promise<Record<string, unknown[]>>}
 */
async function readEveryPage(access, path, key, environment) {
  /** @type {unknown[]} */
  const rows = [];
  const joiner = path.includes("?") ? "&" : "?";
  for (let page = 1; ; page += 1) {
    const body = await read(
      access,
      `${path}${joiner}page=${String(page)}&pageSize=${String(EVERY_PAGE_SIZE)}`,
      environment,
    );
    const pageRows = Array.isArray(body[key]) ? body[key] : [];
    rows.push(...pageRows);
    const total = body["total"];
    if (pageRows.length === 0 || typeof total !== "number" || rows.length >= total) {
      return { [key]: rows };
    }
  }
}

/**
 * Every environment an installation has, which is what a scenario may assert about. A links
 * read answers for the environment its header names alone, so a snapshot read in one of them
 * cannot tell "no link in prod" from "not asked about prod".
 */
export const ENVIRONMENTS = ["test", "prod"];

/**
 * One form's links in every environment, and its whole publish history once: that history
 * answers for the form rather than for the header's environment, so a read per environment
 * counts every row as many times as there are environments.
 *
 * @param {{ baseUrl: string; internalToken: string; session: string }} access
 * @param {string} id
 * @param {readonly string[]} environments the environments to read links in; the first is
 *   where the publish history is read
 * @returns {Promise<{ links: Record<string, unknown>; releases: Record<string, unknown> }>}
 */
async function readOperational(access, id, environments) {
  /** @type {unknown[]} */
  const links = [];
  for (const environment of environments) {
    const linked = await read(access, `/forms/${id}/links`, environment);
    links.push(...(Array.isArray(linked["links"]) ? linked["links"] : []));
  }
  const [primary = "test"] = environments;
  const history = await read(access, `/forms/${id}/releases`, primary);
  const releases = Array.isArray(history["releases"]) ? history["releases"] : [];
  return { links: { links }, releases: { releases } };
}

/**
 * @param {{ baseUrl: string; internalToken: string; session: string }} access
 * @param {string | readonly string[]} environments the environments to read. The first is
 *   where the form list and the question library are read; a link and a release are read in
 *   every one of them.
 * @param {Date} [now] the clock, so a caller can pin the date `today` resolves to
 * @returns {Promise<{ readAt: string | null; forms: Record<string, unknown>[] }>}
 */
export async function readSnapshot(access, environments, now = new Date()) {
  const asked = typeof environments === "string" ? [environments] : [...environments];
  const [primary = "test"] = asked;
  const listed = await readEveryPage(access, "/forms", "forms", primary);
  const forms = Array.isArray(listed["forms"]) ? listed["forms"] : [];
  /** @type {{ detail: Record<string, unknown>; links: Record<string, unknown>;
   *   releases: Record<string, unknown> }[]} */
  const payloads = [];

  for (const entry of forms) {
    const id = String(/** @type {Record<string, unknown>} */ (entry)["formId"]);
    payloads.push({
      detail: await read(access, `/forms/${id}`, primary),
      ...(await readOperational(access, id, asked)),
    });
  }
  return buildSnapshot(payloads, {
    library: await readEveryPage(access, "/questions?versions=all", "questions", primary),
    readAt: (now.toISOString().split("T")[0] ?? "").trim(),
  });
}

/**
 * @param {readonly string[]} args
 * @param {Readonly<Record<string, string | undefined>>} environment
 * @returns {Promise<number>}
 */
export async function main(args, environment) {
  const out = args[args.indexOf("--out") + 1];
  const named = args.indexOf("--environment");
  // A comma list, and every environment by default: a scenario asserting "not released to
  // prod" needs prod read rather than assumed from a read of test.
  const targets =
    named === -1
      ? ENVIRONMENTS
      : (args[named + 1] ?? "test")
          .split(",")
          .map((name) => name.trim())
          .filter((name) => name !== "");

  const snapshot = await readSnapshot(resolveAccess(environment), targets);
  const text = `${JSON.stringify(snapshot, null, 2)}\n`;
  if (out === undefined || args.indexOf("--out") === -1) stdout.write(text);
  else {
    writeFileSync(out, text);
    stdout.write(`agent-review: end state of ${targets.join(", ")} in ${out}\n`);
  }
  return 0;
}

if (argv[1] !== undefined && import.meta.url === pathToFileURL(argv[1]).href) {
  try {
    exit(await main(argv.slice(2), env));
  } catch (error) {
    stderr.write(`agent-review: ${error instanceof Error ? error.message : String(error)}\n`);
    exit(2);
  }
}
