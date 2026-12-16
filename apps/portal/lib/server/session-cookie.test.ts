import { beforeEach, describe, expect, it, vi } from "vitest";

interface Written {
  readonly value: string;
  readonly path: string;
}

let requestHeaders = new Headers();
const jar = new Map<string, Written>();

vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(requestHeaders),
  cookies: () =>
    Promise.resolve({
      get: (name: string) => {
        const held = jar.get(name);
        return held === undefined ? undefined : { name, value: held.value };
      },
      getAll: () => [...jar].map(([name, held]) => ({ name, value: held.value })),
      set: (name: string, value: string, options: { path: string }) =>
        jar.set(name, { value, path: options.path }),
      delete: (options: { name: string; path: string }) => {
        if (jar.get(options.name)?.path === options.path) jar.delete(options.name);
      },
    }),
}));

const { ENVIRONMENT_HEADER } = await import("./environment");
const { formKey, linkKey, sessionCookieName } = await import("./cookie-options");
const cookie = await import("./session-cookie");

const PROD = { formSlug: "survey", sessionId: "ses_prod1", sessionToken: "cHJvZA.c2ln" };
const TEST = { formSlug: "survey", sessionId: "ses_test1", sessionToken: "dGVzdA.c2ln" };

function inEnvironment(environment: string): void {
  requestHeaders = new Headers({ [ENVIRONMENT_HEADER]: environment });
}

beforeEach(() => {
  jar.clear();
  inEnvironment("prod");
});

describe("one session cookie per environment and form (SEC-2)", () => {
  it("leaves the prod session intact when a test link starts one on the same form", async () => {
    await cookie.writeSessionCookie(PROD, 3600);
    inEnvironment("test");
    await cookie.writeSessionCookie(TEST, 3600);

    expect(jar.size).toBe(2);
    const paths = [...jar.values()].map((held) => held.path).sort();
    expect(paths).toEqual(["/", "/test"]);

    expect(await cookie.readSessionToken(TEST.sessionId)).toBe(TEST.sessionToken);
    expect(await cookie.readSessionToken(PROD.sessionId)).toBeUndefined();
    inEnvironment("prod");
    expect(await cookie.readSessionToken(PROD.sessionId)).toBe(PROD.sessionToken);
    expect(await cookie.readSessionToken(TEST.sessionId)).toBeUndefined();
  });

  it("keeps two forms' sessions apart and replaces only a form's own on a new start", async () => {
    await cookie.writeSessionCookie(PROD, 3600);
    await cookie.writeSessionCookie({ ...PROD, formSlug: "other", sessionId: "ses_other" }, 3600);
    await cookie.writeSessionCookie({ ...PROD, sessionId: "ses_prod2" }, 3600);

    expect(jar.size).toBe(2);
    expect(await cookie.readSessionToken("ses_prod1")).toBeUndefined();
    expect(await cookie.readSessionToken("ses_prod2")).toBe(PROD.sessionToken);
    expect(await cookie.readSessionToken("ses_other")).toBe(PROD.sessionToken);
    expect(await cookie.readFormSession("survey")).toEqual({
      sessionId: "ses_prod2",
      token: PROD.sessionToken,
    });
    expect(await cookie.readFormSession("never-started")).toBeUndefined();
  });

  it("offers only this environment's tokens to a used link, at most 16", async () => {
    for (let index = 0; index < 20; index += 1) {
      await cookie.writeSessionCookie(
        { ...PROD, formSlug: `form-${String(index)}`, sessionId: `ses_p${String(index)}` },
        3600,
      );
    }
    inEnvironment("test");
    await cookie.writeSessionCookie(TEST, 3600);

    expect(await cookie.heldSessionTokens()).toEqual([TEST.sessionToken]);
    inEnvironment("prod");
    expect(await cookie.heldSessionTokens()).toHaveLength(16);
  });

  it("offers the link's own sessions first when more than 16 are held", async () => {
    for (let index = 0; index < 20; index += 1) {
      await cookie.writeSessionCookie(
        { ...PROD, formSlug: `form-${String(index)}`, sessionId: `ses_p${String(index)}` },
        3600,
      );
    }
    const own = await linkKey("the-link");
    await cookie.writeSessionCookie(
      {
        ...PROD,
        formSlug: "linked",
        sessionId: "ses_linked",
        sessionToken: "b3du.c2ln",
        linkKey: own,
      },
      3600,
    );
    await cookie.writeSessionCookie(
      { ...PROD, formSlug: "elsewhere", sessionId: "ses_else", linkKey: await linkKey("other") },
      3600,
    );

    const offered = await cookie.heldSessionTokens(own);
    expect(offered).toHaveLength(16);
    expect(offered[0]).toBe("b3du.c2ln");
    expect(await cookie.heldSessionTokens()).not.toContain("b3du.c2ln");
  });

  it.each([33, 48])(
    "holds a session in a %i-character environment at that environment's own path",
    async (length) => {
      const environment = `e${"2".repeat(length - 1)}`;
      inEnvironment(environment);
      expect(await cookie.writeSessionCookie(TEST, 3600)).toBe(true);
      expect([...jar.values()].map((held) => held.path)).toEqual([`/${environment}`]);
      expect(await cookie.readSessionToken(TEST.sessionId)).toBe(TEST.sessionToken);
    },
  );

  it("expires the single pre-SEC-2 cookie when it writes a session", async () => {
    jar.set("qcms_session", { value: "old-token", path: "/" });
    await cookie.writeSessionCookie(PROD, 3600);
    expect(jar.has("qcms_session")).toBe(false);
    expect(await cookie.readSessionToken(PROD.sessionId)).toBe(PROD.sessionToken);
  });

  it("clears the submitted session's cookie at its own path and nothing else", async () => {
    await cookie.writeSessionCookie(PROD, 3600);
    inEnvironment("test");
    await cookie.writeSessionCookie(TEST, 3600);

    await cookie.clearSessionToken(TEST.sessionId);
    expect(await cookie.readSessionToken(TEST.sessionId)).toBeUndefined();
    inEnvironment("prod");
    expect(await cookie.readSessionToken(PROD.sessionId)).toBe(PROD.sessionToken);
  });

  it("ignores a cookie whose value is not a session it wrote", async () => {
    jar.set(sessionCookieName("prod", await formKey("survey")) ?? "", {
      value: "garbage",
      path: "/",
    });
    expect(await cookie.readFormSession("survey")).toBeUndefined();
    expect(await cookie.heldSessionTokens()).toEqual([]);
  });

  it("writes nothing, without throwing, for a session it cannot hold", async () => {
    expect(await cookie.writeSessionCookie({ ...PROD, sessionToken: "no-dot" }, 3600)).toBe(false);
    inEnvironment("a".repeat(49));
    expect(await cookie.writeSessionCookie(PROD, 3600)).toBe(false);
    expect(jar.size).toBe(0);
  });
});
