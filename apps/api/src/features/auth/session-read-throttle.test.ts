import { afterAll, describe, expect, it, vi } from "vitest";

import { CLIENT_ADDRESS_HEADER } from "../../client-address.js";

import type { AdminAuth } from "./instance.js";

/**
 * better-auth reads `NODE_ENV` once on first import, so the stub precedes the dynamic import.
 * The limiter's memory store is module-global, so this file uses an address no other uses.
 */

const ADMIN_ORIGIN = "https://admin.example.test";
/** better-auth's generic allowance, which the session read must not be held to. */
const GENERIC_ALLOWANCE = 100;
/** better-auth's default sign-in rule, which stays in force. */
const SIGN_IN_ALLOWANCE = 3;

vi.stubEnv("NODE_ENV", "production");

const { createAdminAuth } = await import("./instance.js");
const { unusedDb } = await import("../../test-support.js");

const auth: AdminAuth = createAdminAuth({
  db: unusedDb(),
  adminAuth: {
    secret: "x".repeat(40),
    secrets: [{ version: 1, value: "x".repeat(40) }],
    baseUrl: ADMIN_ORIGIN,
    idleMs: 3_600_000,
    secureCookies: true,
    // Off, to keep a live HTTPS dependency out of a file about a limiter.
    breachedPasswordCheck: false,
    signInThrottle: true,
  },
});

afterAll(() => {
  vi.unstubAllEnvs();
});

function headers(): Record<string, string> {
  return { [CLIENT_ADDRESS_HEADER]: "198.51.100.23", origin: ADMIN_ORIGIN };
}

async function readSession(): Promise<number> {
  const response = await auth.handler(
    new Request(`${ADMIN_ORIGIN}/api/auth/get-session`, { headers: headers() }),
  );
  return response.status;
}

describe("the session read the admin BFF makes on every render", () => {
  it("is never refused for its rate, however long the administrator keeps working", async () => {
    const statuses: number[] = [];
    for (let n = 0; n < GENERIC_ALLOWANCE * 2 + 1; n += 1) statuses.push(await readSession());
    expect(statuses.filter((status) => status === 429)).toEqual([]);
  });

  it("buys no allowance for sign-in, which keeps its own refusal from the same address", async () => {
    const statuses: number[] = [];
    for (let n = 0; n < SIGN_IN_ALLOWANCE + 1; n += 1) {
      const response = await auth.handler(
        new Request(`${ADMIN_ORIGIN}/api/auth/sign-in/email`, {
          method: "POST",
          headers: { "content-type": "application/json", ...headers() },
          body: JSON.stringify({}),
        }),
      );
      statuses.push(response.status);
    }
    expect(statuses.at(-1)).toBe(429);
  });
});
