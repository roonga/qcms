import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { EnvironmentSummary } from "./release-tables.tsx";
import { environmentLabel } from "../../lib/environment.ts";
import type { ReleaseRecord } from "../../lib/forms/releases.ts";

function release(environment: string, closed: boolean): ReleaseRecord {
  return {
    formId: "frm_alpha",
    environment,
    version: 2,
    sequence: 1,
    fromEnvironment: null,
    releasedBy: "usr_alice",
    releasedAt: "2026-11-08T00:00:00.000Z",
    approvedBy: null,
    replacedVersion: null,
    rollback: false,
    closed,
  };
}

describe("what each environment is serving", () => {
  it("reads all three availabilities, including the environment with no release", () => {
    const markup = renderToStaticMarkup(
      <EnvironmentSummary
        releases={[release("test", false), release("stage", true)]}
        environments={["test", "stage", "prod"]}
      />,
    );

    expect(markup).toContain('data-availability="open"');
    expect(markup).toContain('data-availability="closed"');
    expect(markup).toContain('data-availability="unreleased"');
    expect(markup).toContain(">Not live<");
  });

  it("names production by the one name the admin writes, and the others as configured", () => {
    const markup = renderToStaticMarkup(
      <EnvironmentSummary releases={[release("test", false)]} environments={["test", "prod"]} />,
    );

    expect(markup).toContain(`<th scope="row">${environmentLabel("prod")}</th>`);
    expect(markup).toContain('<th scope="row">test</th>');
    // The row is still found by the configured name, which the screen never shows.
    expect(markup).toContain('data-environment="prod"');
  });
});
