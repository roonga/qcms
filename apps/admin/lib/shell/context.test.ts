import { describe, expect, it } from "vitest";

import { SHELL_WORKSPACE_COOKIE, workspaceFromCookies } from "./context.ts";

describe("the remembered workspace in document.cookie", () => {
  it("reads its own cookie among others", () => {
    expect(workspaceFromCookies(`a=1; ${SHELL_WORKSPACE_COOKIE}=org_default; b=2`)).toBe(
      "org_default",
    );
  });

  it("reads nothing where it is absent or not a workspace id", () => {
    expect(workspaceFromCookies("a=1")).toBeUndefined();
    expect(workspaceFromCookies(`${SHELL_WORKSPACE_COOKIE}=../x`)).toBeUndefined();
    expect(workspaceFromCookies(`${SHELL_WORKSPACE_COOKIE}=%E0%A4%A`)).toBeUndefined();
  });
});
