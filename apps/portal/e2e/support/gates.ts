import { readFileSync, statSync } from "node:fs";
import { basename } from "node:path";

import AxeBuilder from "@axe-core/playwright";
import { test as base, expect } from "@playwright/test";
import type {
  Browser,
  BrowserContext,
  ConsoleMessage,
  Page,
  Request,
  TestInfo,
} from "@playwright/test";

import { SERVER_LOG_FILES } from "./harness-config.js";

export { expect };

const BROWSER_ALLOW: readonly RegExp[] = [/eval\(\) is not supported in this environment/];

// Typing the gated set against the upstream union makes a renamed level a typecheck failure at upgrade time.
type BrowserConsoleType = ReturnType<ConsoleMessage["type"]>;

const GATED_CONSOLE_TYPES: ReadonlySet<BrowserConsoleType> = new Set(["error", "warning"]);

export function browserConsoleFault(type: BrowserConsoleType, text: string): string | null {
  if (!GATED_CONSOLE_TYPES.has(type)) return null;
  if (BROWSER_ALLOW.some((allow) => allow.test(text))) return null;
  return `console.${type}: ${text}`;
}

export interface ExpectedRequestFailure {
  /** The status the browser is expected to report, e.g. `422`. */
  readonly status: number;
  /**
   * Chromium puts the failing URL in `ConsoleMessage.location().url` and not in the
   * message text, which is why the status and the request are two fields rather than one
   * pattern over one string.
   */
  readonly url: RegExp;
}

/**
 * Anchored at the start of the message, so a page that merely quotes this sentence
 * inside a longer error stays a fault: no text can be smuggled in front of the marker.
 */
const RESOURCE_LOAD_FAILURE =
  /^Failed to load resource: the server responded with a status of (\d{3})\b/;

/**
 * Returning the declaration rather than a boolean is what lets the guard mark it used,
 * so a declaration nothing matched can fail the test, and it is generic so the caller's
 * own record comes back rather than being matched up by index.
 */
export function matchExpectedFailure<T extends ExpectedRequestFailure>(
  declared: readonly T[],
  text: string,
  url: string,
): T | undefined {
  const match = RESOURCE_LOAD_FAILURE.exec(text);
  if (match === null) return undefined;
  const status = Number(match[1]);
  return declared.find((expected) => expected.status === status && expected.url.test(url));
}

/**
 * Server-log lines that are benign for a clean run, each justified. Applied to
 * SGR-stripped text, so a colour escape landing inside a token cannot defeat the
 * allowlist and false-positive the gate.
 */
const SERVER_ALLOW: readonly { readonly source: LogSource; readonly pattern: RegExp }[] = [
  // The API reporting a typed client-safe 4xx, which the failure-path specs exercise on
  // purpose. Removed if the API stops logging a handled error at warn.
  { source: "api", pattern: /"msg":"handled error"/ },
  { source: "api", pattern: /"msg":"http exception"/ },
  // A client abort, not a server fault: under a simulated slow connection a request can
  // still be in flight when the page navigates on, and the flow completes with the
  // answers verified in the database. Removed when no spec throttles a connection.
  { source: "portal", pattern: /\bError: aborted\b/ },
  // The security control working: a model asked for a verb outside the assistant's four
  // and the server refused it before dispatch, which the admin agent spec provokes with
  // a scripted hostile model. Removed with that spec.
  { source: "api", pattern: /"msg":"draft assistant tool call rejected"/ },
];

export const SPEC_ALLOW: readonly {
  readonly file: string;
  readonly title: string;
  readonly source: LogSource;
  readonly pattern: RegExp;
}[] = [
  {
    // The draft binding working: this spec edits the saved draft under a proposed publish
    // card on purpose, so the API logs the refusal it then owes the card, at warn.
    file: "agent-blank-to-published.pw.ts",
    title: "refuses the publish card after the editor changes the saved draft",
    source: "api",
    pattern: /"code":"AGENT_PROPOSAL_DRAFT"/,
  },
  {
    // Under host load the abort lands mid-body often enough to be sampled, and the dev
    // server logs the truncated body's parse failure beside the socket's own abort. The
    // journey completes and every functional assertion passes.
    file: "anonymous-flow.pw.ts",
    title: "anonymous at-fault-accident branch completes on a throttled mobile connection",
    source: "portal",
    pattern: /^SyntaxError: Unexpected end of JSON input$/,
  },
];

function specAllowancesFor(
  testInfo: TestInfo,
): readonly { readonly source: LogSource; readonly pattern: RegExp }[] {
  const file = basename(testInfo.file);
  return SPEC_ALLOW.filter((allow) => allow.file === file && allow.title === testInfo.title);
}

type LogSource = "api" | "postgres" | "portal";

/**
 * Receives SGR-stripped text: the API writes uncoloured JSON, but a stray escape would
 * make `JSON.parse` throw and silently downgrade a real fault line.
 */
function apiLineIsError(line: string): boolean {
  try {
    const parsed = JSON.parse(line) as { level?: string };
    return parsed.level === "warn" || parsed.level === "error";
  } catch {
    return false;
  }
}

/** `LOG`, `DETAIL` and `STATEMENT` are benign. */
const PG_ERROR = /(ERROR|FATAL|PANIC|WARNING):/;
const PORTAL_ERROR =
  /(⨯|unhandledRejection|UnhandledPromiseRejection|Unhandled Rejection:|Uncaught Exception:|\b\w*Error:| 5\d\d )/;

const BROWSER_FORWARD_PREFIX = "[browser]";

function isErrorLine(source: LogSource, line: string): boolean {
  if (source === "api") return apiLineIsError(line);
  if (source === "postgres") return PG_ERROR.test(line);
  if (line.startsWith(BROWSER_FORWARD_PREFIX)) return false;
  return PORTAL_ERROR.test(line);
}

// eslint-disable-next-line no-control-regex -- the SGR escapes are the subject of this pattern
const SGR_ESCAPE = /\u001B\[[0-9;]*m/g;

function stripSgr(line: string): string {
  return line.replace(SGR_ESCAPE, "");
}

function byteLength(path: string): number {
  try {
    return statSync(path).size;
  } catch {
    return 0;
  }
}

function appendedSince(path: string, offset: number): string {
  try {
    return readFileSync(path).subarray(offset).toString("utf8");
  } catch {
    return "";
  }
}

export function scanAppended(
  source: LogSource,
  path: string,
  offset: number,
  extraAllow: readonly { readonly source: LogSource; readonly pattern: RegExp }[] = [],
): string[] {
  const allowed = [...SERVER_ALLOW, ...extraAllow];
  const text = appendedSince(path, offset);
  return text
    .split(/\r?\n/)
    .map((line) => stripSgr(line).trim())
    .filter((line) => line.length > 0)
    .filter((line) => isErrorLine(source, line))
    .filter(
      (line) => !allowed.some((allow) => allow.source === source && allow.pattern.test(line)),
    );
}

interface Offsets {
  readonly api: number;
  readonly postgres: number;
  readonly portal: number;
}

const REQUEST_SETTLE_BUDGET_MS = 3000;

const REQUEST_SETTLE_POLL_MS = 25;

/** A pending-set re-check tick, as a promise (no page round trip involved). */
function tick(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function settleBrowserEvents(page: Page, inflight: ReadonlySet<Request>): Promise<void> {
  if (page.isClosed()) return;
  const roundTrip = async (): Promise<void> => {
    try {
      await page.evaluate(() => undefined);
    } catch {
      /* page or context gone */
    }
  };
  await roundTrip();
  const pending = new Set(inflight);
  const deadline = Date.now() + REQUEST_SETTLE_BUDGET_MS;
  while (pending.size > 0 && Date.now() < deadline) {
    await tick(REQUEST_SETTLE_POLL_MS);
    for (const request of pending) {
      if (!inflight.has(request)) pending.delete(request);
    }
  }
  await roundTrip();
}

export interface BrowserFaultGate {
  readonly expectRequestFailure: (expected: ExpectedRequestFailure) => void;
}

/** One declaration and how many messages it exempted (0 means it never happened). */
interface DeclaredFailure extends ExpectedRequestFailure {
  used: number;
}

/** How a never-matched declaration is reported, so the failure names the shape. */
function describeExpectation(expected: ExpectedRequestFailure): string {
  return `status ${expected.status} on a request matching ${String(expected.url)}`;
}

const STYLE_DIRECTIVES: ReadonlySet<string> = new Set([
  "style-src",
  "style-src-elem",
  "style-src-attr",
]);

/** What a page reports through `securitypolicyviolation`, enforced or report-only. */
export interface CspViolation {
  readonly effectiveDirective: string;
  readonly disposition: string;
  readonly blockedURI: string;
  readonly documentURI: string;
  readonly sourceFile: string;
  readonly lineNumber: number;
  readonly sample: string;
  /**
   * The event's target as the document sees it: a shadow tree's host stands in for the element inside it,
   * and `#document` for an element that left the page before the report was dispatched.
   */
  readonly target: string;
}

/**
 * Next.js's compiled dev tools as `next dev` serves them, which insert `<style>` elements no app code can
 * nonce (SEC-9). A renamed bundle or shadow host stops matching, so
 * its styles fail the test rather than pass unseen.
 */
const NEXT_DEVTOOLS_CHUNK =
  /^https?:\/\/[^/]+\/_next\/static\/chunks\/[^/]*next_dist_compiled_next-devtools_index_[^/]*\.js$/;

/**
 * A dev tools style re-checked when its shadow tree is re-attached comes with no source file, which a
 * parser-inserted `<style>` (the document's address) or a script's (the script's address) never does. Its
 * target is the dev tools' shadow host.
 */
const NEXT_DEVTOOLS_HOST = "nextjs-portal";

export function isNextDevtoolsStyle(violation: CspViolation, productionBuild: boolean): boolean {
  if (productionBuild) return false;
  if (violation.effectiveDirective !== "style-src-elem") return false;
  if (NEXT_DEVTOOLS_CHUNK.test(violation.sourceFile)) return true;
  return violation.sourceFile === "" && violation.target === NEXT_DEVTOOLS_HOST;
}

/**
 * A style violation fails the test whatever its disposition: the style policy is report-only until it is
 * enforced (SEC-9), so a report is the only sign of a `<style>` the enforced policy would block.
 */
export function styleViolationFault(
  violation: CspViolation,
  productionBuild: boolean,
): string | null {
  if (!STYLE_DIRECTIVES.has(violation.effectiveDirective)) return null;
  if (isNextDevtoolsStyle(violation, productionBuild)) return null;
  const where =
    violation.sourceFile === ""
      ? violation.documentURI
      : `${violation.sourceFile}:${String(violation.lineNumber)}`;
  const sample = violation.sample === "" ? "" : ` (${violation.sample})`;
  return `CSP ${violation.disposition} ${violation.effectiveDirective} violation on <${violation.target}>: ${violation.blockedURI || "(no URI)"} at ${where}${sample}`;
}

/**
 * Chromium's console line for a style violation, logged at `info` when report-only. It is read only where
 * JavaScript is off, since no `securitypolicyviolation` listener can run there. Older Chromium wrote
 * "Refused to ...".
 */
const STYLE_REFUSAL =
  /(?:Refused to (?:apply inline style|load the stylesheet)|Applying inline style|Loading the stylesheet)\b[\s\S]*?directive:? ["'](style-src(?:-elem|-attr)?)\b/;

export function styleRefusalFault(text: string): string | null {
  const match = STYLE_REFUSAL.exec(text);
  if (match === null) return null;
  return `CSP ${match[1] ?? "style-src"} refusal: ${text.split("\n")[0] ?? text}`;
}

export function countDistinct(lines: readonly string[]): string[] {
  const counts = new Map<string, number>();
  for (const line of lines) counts.set(line, (counts.get(line) ?? 0) + 1);
  return [...counts].map(([line, count]) => (count === 1 ? line : `${line} (x${String(count)})`));
}

const VIOLATION_BINDING = "__qcmsCspViolation";

const PRODUCTION_BUILD = process.env["QCMS_HARNESS_BUILD"] === "1";

async function watchStylePolicy(
  context: BrowserContext,
  scripted: boolean,
  problems: string[],
): Promise<void> {
  if (!scripted) {
    context.on("console", (msg) => {
      const fault = styleRefusalFault(msg.text());
      if (fault !== null) problems.push(fault);
    });
    return;
  }
  await context.exposeBinding(VIOLATION_BINDING, (_source, violation: CspViolation) => {
    const fault = styleViolationFault(violation, PRODUCTION_BUILD);
    if (fault !== null) problems.push(fault);
  });
  await context.addInitScript((binding: string) => {
    document.addEventListener(
      "securitypolicyviolation",
      (event) => {
        const report = (window as unknown as Record<string, (violation: unknown) => void>)[binding];
        let target = "";
        if (event.target instanceof Element) target = event.target.localName;
        else if (event.target instanceof Document) target = "#document";
        report?.({
          effectiveDirective: event.effectiveDirective,
          disposition: event.disposition,
          blockedURI: event.blockedURI,
          documentURI: event.documentURI,
          sourceFile: event.sourceFile,
          lineNumber: event.lineNumber,
          sample: event.sample,
          target,
        });
      },
      true,
    );
  }, VIOLATION_BINDING);
}

/**
 * A spec's `page.addStyleTag({ content })` gets the document's nonce, as an application `<style>` must,
 * so the guard judges the application's styles and not a spec's test-only ones.
 */
function nonceStyleTags(page: Page): void {
  const addStyleTag = page.addStyleTag.bind(page);
  page.addStyleTag = async (options) => {
    const content: unknown = options?.content;
    if (typeof content !== "string") return addStyleTag(options);
    const handle = await page.evaluateHandle((css: string) => {
      const meta = document.querySelector('meta[property="csp-nonce"]');
      const style = document.createElement("style");
      style.nonce = meta instanceof HTMLMetaElement ? meta.nonce : "";
      style.textContent = css;
      document.head.append(style);
      return style;
    }, content);
    return handle.asElement();
  };
}

/**
 * axe-core copies every shadow root's styles into detached `<style>` elements, whatever a scan includes or
 * excludes, and the guard reports each copy. Next's dev tools host is taken out of the page for the scan,
 * so axe never reads that shadow root (SEC-9). The host exists only under `next dev`. It is put back even
 * when the scan throws.
 */
export async function withoutDevtoolsHost<T>(
  page: Pick<Page, "evaluate">,
  scan: () => Promise<T>,
): Promise<T> {
  const detached = await page.evaluate(() => {
    const host = document.querySelector("nextjs-portal");
    if (host === null) return false;
    (window as unknown as { __qcmsDevtools?: Element }).__qcmsDevtools = host;
    host.remove();
    return true;
  });
  try {
    return await scan();
  } finally {
    if (detached) {
      await page.evaluate(() => {
        const store = window as unknown as { __qcmsDevtools?: Element };
        if (store.__qcmsDevtools !== undefined) document.body.append(store.__qcmsDevtools);
        delete store.__qcmsDevtools;
      });
    }
  }
}

const analyze = Object.getOwnPropertyDescriptor(AxeBuilder.prototype, "analyze")
  ?.value as AxeBuilder["analyze"];
AxeBuilder.prototype.analyze = function analyzeWithoutDevtools(this: AxeBuilder) {
  const page = (this as unknown as { page: Page }).page;
  return withoutDevtoolsHost(page, () => analyze.call(this));
};

type ContextOptions = Parameters<Browser["newContext"]>[0];

function isScripted(options: ContextOptions): boolean {
  return options?.javaScriptEnabled !== false;
}

/**
 * Every context the test opens is watched, including one a spec makes with `browser.newContext()` or
 * `browser.newPage()`, so no spec has to opt in.
 */
async function watchEveryContext(
  browser: Browser,
  context: BrowserContext,
  scripted: boolean,
  problems: string[],
): Promise<() => void> {
  const watched = new WeakSet<BrowserContext>();
  const watch = async (target: BrowserContext, targetScripted: boolean): Promise<void> => {
    if (watched.has(target)) return;
    watched.add(target);
    await watchStylePolicy(target, targetScripted, problems);
    target.pages().forEach(nonceStyleTags);
    target.on("page", nonceStyleTags);
  };
  await watch(context, scripted);
  const newContext = browser.newContext.bind(browser);
  const newPage = browser.newPage.bind(browser);
  browser.newContext = async (options) => {
    const created = await newContext(options);
    await watch(created, isScripted(options));
    return created;
  };
  browser.newPage = async (options) => {
    const page = await newPage(options);
    await watch(page.context(), isScripted(options));
    return page;
  };
  return () => {
    browser.newContext = newContext;
    browser.newPage = newPage;
  };
}

export const test = base.extend<{
  browserGuard: BrowserFaultGate;
  serverGuard: void;
  styleCspGuard: void;
}>({
  styleCspGuard: [
    async ({ browser, context, page, javaScriptEnabled }, use) => {
      const problems: string[] = [];
      const restore = await watchEveryContext(browser, context, javaScriptEnabled, problems);
      try {
        await use();
        await settleBrowserEvents(page, new Set());
      } finally {
        restore();
      }
      const distinct = countDistinct(problems);
      expect(distinct, `style CSP violations during the test:\n${distinct.join("\n")}`).toEqual([]);
    },
    { auto: true },
  ],
  browserGuard: [
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- `serverGuard` is declared to order the two auto fixtures, which Playwright has no other way to do
    async ({ page, serverGuard }, use) => {
      const problems: string[] = [];
      const declared: DeclaredFailure[] = [];
      const inflight = new Set<Request>();
      page.on("request", (request) => inflight.add(request));
      const settled = (request: Request): void => {
        inflight.delete(request);
      };
      page.on("requestfinished", settled);
      page.on("requestfailed", settled);
      page.on("console", (msg) => {
        const fault = browserConsoleFault(msg.type(), msg.text());
        if (fault === null) return;
        const matched = matchExpectedFailure(declared, msg.text(), msg.location().url);
        if (matched !== undefined) {
          matched.used += 1;
          return;
        }
        problems.push(fault);
      });
      page.on("pageerror", (error) => {
        const text = error.message;
        if (BROWSER_ALLOW.some((allow) => allow.test(text))) return;
        problems.push(`pageerror: ${text}`);
      });
      await use({
        expectRequestFailure: (expected) => {
          declared.push({ ...expected, used: 0 });
        },
      });
      await settleBrowserEvents(page, inflight);
      expect(
        problems,
        `browser console/page faults during the test:\n${problems.join("\n")}`,
      ).toEqual([]);
      const unmet = declared.filter((entry) => entry.used === 0).map(describeExpectation);
      expect(unmet, "expected request failures that this test declared but never provoked").toEqual(
        [],
      );
    },
    { auto: true },
  ],
  serverGuard: [
    // eslint-disable-next-line no-empty-pattern -- Playwright requires a destructuring pattern, so a fixture needing no other fixture destructures nothing
    async ({}, use, testInfo) => {
      const before: Offsets = {
        api: byteLength(SERVER_LOG_FILES.api),
        postgres: byteLength(SERVER_LOG_FILES.postgres),
        portal: byteLength(SERVER_LOG_FILES.portal),
      };
      await use();
      const spec = specAllowancesFor(testInfo);
      const bad = [
        ...scanAppended("api", SERVER_LOG_FILES.api, before.api, spec).map((l) => `[api] ${l}`),
        ...scanAppended("postgres", SERVER_LOG_FILES.postgres, before.postgres, spec).map(
          (l) => `[postgres] ${l}`,
        ),
        ...scanAppended("portal", SERVER_LOG_FILES.portal, before.portal, spec).map(
          (l) => `[portal] ${l}`,
        ),
      ];
      expect(bad, `server error/warn log lines during the test:\n${bad.join("\n")}`).toEqual([]);
    },
    { auto: true },
  ],
});
