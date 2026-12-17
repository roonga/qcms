import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { maxEnvironmentNameLength } from "./command.js";

const PORTAL_COOKIE_OPTIONS = fileURLToPath(
  new URL("../../../../apps/portal/lib/server/cookie-options.ts", import.meta.url),
);

describe("the portal's session cookie bound", () => {
  it("names every environment this package can create", () => {
    const source = readFileSync(PORTAL_COOKIE_OPTIONS, "utf8");
    const declared = /export const ENVIRONMENT_NAME_MAX_LENGTH = (\d+);/.exec(source)?.[1];
    expect(declared, "ENVIRONMENT_NAME_MAX_LENGTH in the portal's cookie-options.ts").toBeDefined();
    expect(Number(declared)).toBe(maxEnvironmentNameLength());
  });
});
