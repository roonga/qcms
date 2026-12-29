import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { EnvironmentSummary, ReleaseHistory, promoteHref } from "./release-tables.tsx";
import { environmentLabel } from "../../lib/environment.ts";
import type { ReleaseRecord } from "../../lib/forms/releases.ts";
import { t } from "../../lib/i18n/index.ts";

function release(environment: string, closed: boolean): ReleaseRecord {
  return {
    formId: "frm_alpha",
    environment,
    version: 2,
    sequence: 1,
    fromEnvironment: null,
    releasedBy: "usr_alice",
    releasedByEmail: null,
    releasedAt: "2026-11-08T00:00:00.000Z",
    approvedBy: null,
    approvedByEmail: null,
    replacedVersion: null,
    rollback: false,
    closed,
  };
}

describe("what each environment is serving", () => {
  it("reads all three availabilities, including the environment with no release", () => {
    const markup = renderToStaticMarkup(
      <EnvironmentSummary
        releases={{ ok: true, data: [release("test", false), release("stage", true)] }}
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
      <EnvironmentSummary
        releases={{ ok: true, data: [release("test", false)] }}
        environments={["test", "prod"]}
      />,
    );

    expect(markup).toContain(`<th scope="row">${environmentLabel("prod")}</th>`);
    expect(markup).toContain('<th scope="row">test</th>');
    // The row is still found by the configured name, which the screen never shows.
    expect(markup).toContain('data-environment="prod"');
  });
});

describe("a release read that failed", () => {
  it("says it could not be read rather than Not live or None", () => {
    const markup = renderToStaticMarkup(
      <EnvironmentSummary releases={{ ok: false }} environments={["test", "prod"]} />,
    );
    expect(markup).toContain(t("forms.releases.unread").replaceAll("'", "&#x27;"));
    expect(markup).toContain('data-availability="unknown"');
    expect(markup).not.toContain(">Not live<");
    expect(markup).not.toContain(`>${t("forms.releases.none")}<`);
  });
});

describe("promotion from a live row", () => {
  it("offers each later environment not serving that version, with everything filled in", () => {
    const markup = renderToStaticMarkup(
      <EnvironmentSummary
        releases={{ ok: true, data: [release("dev", false), release("test", false)] }}
        environments={["dev", "test", "prod"]}
        promoteFormId="frm_alpha"
      />,
    );
    const href = promoteHref("frm_alpha", 2, "test", "prod").replaceAll("&", "&amp;");
    expect(markup).toContain(`href="${href}"`);
    expect(markup).toContain(
      t("forms.workflow.release", { version: 2, environment: environmentLabel("prod") }),
    );
    // dev and test both serve v2, so dev offers prod alone and nothing goes backwards.
    expect(markup.match(/data-testid="qcms-promote"/gu)).toHaveLength(2);
    expect(markup).not.toContain('data-to="dev"');
    expect(markup).not.toContain('data-to="test"');
    expect(promoteHref("frm_alpha", 2, "test", "prod")).toBe(
      "/forms/frm_alpha/publish?version=2&from=test&to=prod",
    );
  });

  it("offers nothing where the screen is the publish act itself", () => {
    const markup = renderToStaticMarkup(
      <EnvironmentSummary
        releases={{ ok: true, data: [release("test", false)] }}
        environments={["test", "prod"]}
      />,
    );
    expect(markup).not.toContain("qcms-promote");
  });
});

describe("the history names people and places", () => {
  it("shows the releaser's address, and never the id of an actor with no account", () => {
    const markup = renderToStaticMarkup(
      <ReleaseHistory
        releases={[
          {
            ...release("prod", false),
            releasedByEmail: "publisher@qcms.test",
            fromEnvironment: "test",
          },
          { ...release("test", false), releasedBy: "usr_e2e_seed", sequence: 2 },
        ]}
      />,
    );
    expect(markup).toContain("publisher@qcms.test");
    expect(markup).toContain(t("forms.account.notFound"));
    expect(markup).not.toContain("usr_e2e_seed");
    expect(markup).not.toContain("usr_alice");
  });
});
