import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let requestHeaders = new Headers();
const jar = new Map<string, string>();
const deleted: string[] = [];

vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(requestHeaders),
  cookies: () =>
    Promise.resolve({
      get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      set: (name: string, value: string) => jar.set(name, value),
      delete: (name: string) => {
        deleted.push(name);
        jar.delete(name);
      },
    }),
}));

const PALETTE = { primary: "#1d4ed8", text: "#111111", background: "#fafafa" };
const APPEARANCE = {
  palettes: {
    light: PALETTE,
    dark: PALETTE,
    lightHighContrast: PALETTE,
    darkHighContrast: PALETTE,
  },
  logo: null,
  face: "lexend",
  corners: "pill",
  density: "compact",
  textSize: 16,
  progress: "none",
  pageTint: false,
};

let requested: string[] = [];
let statusBody: () => Response;

beforeEach(() => {
  requested = [];
  jar.clear();
  deleted.length = 0;
  requestHeaders = new Headers();
  statusBody = () =>
    Response.json({
      sessionId: "ses_1",
      status: "in_progress",
      appearance: APPEARANCE,
      formTitle: "Vehicle insurance quote",
    });
  vi.stubEnv("QCMS_API_BASE_URL", "http://api.internal:4000");
  vi.stubEnv("QCMS_INTERNAL_TOKEN", "internal-token-value-for-this-test-only");
  vi.stubGlobal("fetch", (input: string) => {
    requested.push(new URL(input).pathname);
    return Promise.resolve(statusBody());
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function load() {
  const [mod, env] = await Promise.all([import("./session-appearance"), import("./environment")]);
  return { ...mod, PATH_HEADER: env.PATH_HEADER };
}

describe("sessionPortalForm", () => {
  it("reads the session status, never a step, so opening any step mints nothing", async () => {
    const { sessionPortalForm, PATH_HEADER } = await load();
    requestHeaders.set(PATH_HEADER, "/s/ses_1");
    jar.set("qcms_session_prod_AAAAAAAAAAAAAAAAAAAAAA", "ses_1.payload.signature");

    expect(await sessionPortalForm()).toMatchObject({
      appearance: { face: "lexend", corners: "pill" },
      name: "Vehicle insurance quote",
    });
    expect(requested).toEqual(["/sessions/ses_1"]);
  });

  it("names the form even where the version froze no appearance", async () => {
    const { sessionPortalForm, PATH_HEADER } = await load();
    statusBody = () =>
      Response.json({
        sessionId: "ses_1",
        status: "in_progress",
        appearance: null,
        formTitle: "Vehicle insurance quote",
      });
    requestHeaders.set(PATH_HEADER, "/s/ses_1");
    jar.set("qcms_session_prod_AAAAAAAAAAAAAAAAAAAAAA", "ses_1.payload.signature");

    expect(await sessionPortalForm()).toEqual({
      appearance: null,
      name: "Vehicle insurance quote",
    });
  });

  it("carries the language the pinned version is written in", async () => {
    const { sessionPortalForm, PATH_HEADER } = await load();
    statusBody = () =>
      Response.json({
        sessionId: "ses_1",
        status: "in_progress",
        appearance: null,
        formTitle: "Devis assurance auto",
        formLocale: "fr-CA",
      });
    requestHeaders.set(PATH_HEADER, "/s/ses_1");
    jar.set("qcms_session_prod_AAAAAAAAAAAAAAAAAAAAAA", "ses_1.payload.signature");

    expect(await sessionPortalForm()).toEqual({
      appearance: null,
      name: "Devis assurance auto",
      language: { lang: "fr-CA", dir: "ltr" },
    });
  });

  it("reads the completion page's copy, the form name with it, without calling the API", async () => {
    const { sessionPortalForm, rememberCompletionForm, PATH_HEADER } = await load();
    await rememberCompletionForm("ses_1", "token");
    requested = [];

    requestHeaders.set(PATH_HEADER, "/done");
    expect(await sessionPortalForm()).toMatchObject({
      appearance: { face: "lexend", density: "compact" },
      name: "Vehicle insurance quote",
    });
    expect(requested).toEqual([]);
  });

  it("keeps the form's language on the completion page's copy", async () => {
    const { sessionPortalForm, rememberCompletionForm, PATH_HEADER } = await load();
    statusBody = () =>
      Response.json({
        sessionId: "ses_1",
        status: "in_progress",
        appearance: null,
        formTitle: "Devis assurance auto",
        formLocale: "fr-CA",
      });
    await rememberCompletionForm("ses_1", "token");

    requestHeaders.set(PATH_HEADER, "/done");
    expect(await sessionPortalForm()).toEqual({
      appearance: null,
      name: "Devis assurance auto",
      language: { lang: "fr-CA", dir: "ltr" },
    });
  });

  it("knows no form off a session page and without a token", async () => {
    const { sessionPortalForm, PATH_HEADER } = await load();
    requestHeaders.set(PATH_HEADER, "/f/road-cover");
    expect(await sessionPortalForm()).toEqual({ appearance: null, name: undefined });
    requestHeaders.set(PATH_HEADER, "/s/ses_1");
    expect(await sessionPortalForm()).toEqual({ appearance: null, name: undefined });
    expect(requested).toEqual([]);
  });
});

describe("rememberCompletionForm", () => {
  it("clears an earlier form's copy when this one has nothing to show or cannot be read", async () => {
    const { rememberCompletionForm, COMPLETION_APPEARANCE_COOKIE } = await load();
    await rememberCompletionForm("ses_1", "token");
    expect(jar.has(COMPLETION_APPEARANCE_COOKIE)).toBe(true);

    statusBody = () =>
      Response.json({
        sessionId: "ses_2",
        status: "submitted",
        appearance: null,
        formTitle: null,
      });
    await rememberCompletionForm("ses_2", "token");
    expect(jar.has(COMPLETION_APPEARANCE_COOKIE)).toBe(false);

    statusBody = () =>
      Response.json({
        sessionId: "ses_1",
        status: "submitted",
        appearance: APPEARANCE,
        formTitle: "Vehicle insurance quote",
      });
    await rememberCompletionForm("ses_1", "token");
    expect(jar.has(COMPLETION_APPEARANCE_COOKIE)).toBe(true);
    statusBody = () => new Response("down", { status: 503 });
    await rememberCompletionForm("ses_3", "token");
    expect(jar.has(COMPLETION_APPEARANCE_COOKIE)).toBe(false);
    expect(deleted).toEqual([COMPLETION_APPEARANCE_COOKIE, COMPLETION_APPEARANCE_COOKIE]);
  });

  it("replaces an earlier form's copy when this form's title is too long for a cookie", async () => {
    const { rememberCompletionForm, sessionPortalForm, COMPLETION_APPEARANCE_COOKIE, PATH_HEADER } =
      await load();
    await rememberCompletionForm("ses_1", "token");
    const earlier = jar.get(COMPLETION_APPEARANCE_COOKIE);

    const long = "自動車保険🚗".repeat(200);
    statusBody = () =>
      Response.json({
        sessionId: "ses_2",
        status: "submitted",
        appearance: { ...APPEARANCE, face: "atkinson" },
        formTitle: long,
      });
    await rememberCompletionForm("ses_2", "token");
    const written = jar.get(COMPLETION_APPEARANCE_COOKIE);
    expect(written).not.toBe(earlier);
    expect(`${COMPLETION_APPEARANCE_COOKIE}=${written ?? ""}`.length).toBeLessThan(4096);
    requestHeaders.set(PATH_HEADER, "/done");
    expect(await sessionPortalForm()).toMatchObject({
      appearance: { face: "atkinson" },
      name: undefined,
    });

    statusBody = () =>
      Response.json({ sessionId: "ses_3", status: "submitted", appearance: null, formTitle: long });
    await rememberCompletionForm("ses_3", "token");
    expect(jar.has(COMPLETION_APPEARANCE_COOKIE)).toBe(false);
  });
});
