import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { OperationsFormsRail, type OperationsRailForm } from "./operations-forms-rail.tsx";
import type { OperationsFormRow, OperationsListState } from "../../lib/ops/operations-forms.ts";

const STATE: OperationsListState = {
  environment: "prod",
  search: "",
  intake: undefined,
  sort: "slug-asc",
  cursor: undefined,
  isFiltered: false,
  activeCount: 0,
};

/** The list carries a title beside the slug, so a row naming the title would name the wrong thing. */
function row(formId: string, slug: string): OperationsFormRow {
  return {
    formId,
    slug,
    defaultLocale: "en",
    displayName: `The ${slug} form`,
    workspace: { workspaceId: "org_a", slug: "alpha", name: "Alpha" },
    hasRelease: true,
    release: { version: 1, releasedAt: "2026-02-01T00:00:00.000Z", closed: false },
    lastReleaseAt: "2026-02-01T00:00:00.000Z",
    counts: { submitted: 0, inProgress: 0 },
    capabilities: ["response:read"],
  };
}

function render(currentForm?: OperationsRailForm): string {
  return renderToStaticMarkup(
    <OperationsFormsRail
      state={STATE}
      forms={[row("frm_intake", "intake"), row("frm_quote", "quote")]}
      showQueues
      {...(currentForm === undefined ? {} : { currentForm })}
    />,
  );
}

const SERVED: OperationsRailForm = { formId: "frm_quote", name: "quote", inWorkspace: true };

describe("the Operations rail", () => {
  it("lists the queues and the workspace's forms, and no screen of a form", () => {
    const html = render();

    expect(html).toContain('data-rail-item="queue:delivery-failures"');
    expect(html).toContain('data-rail-item="queue:erasure-log"');
    expect(html).toContain('data-rail-item="form:frm_intake"');
    expect(html).toContain('data-rail-item="form:frm_quote"');
    for (const context of ["responses", "links", "webhooks", "availability", "erase"]) {
      expect(html).not.toContain(`data-rail-item="section:${context}"`);
    }
  });

  it("names a form the way its trail and its browser tab do, by its slug", () => {
    const html = render();

    expect(html).toContain(">intake<");
    expect(html).not.toContain("The intake form");
  });

  it("offers no way back to the list it already is, inside one form or beside it", () => {
    expect(render()).not.toContain("qcms-rail__back");
    expect(render(SERVED)).not.toContain("qcms-rail__back");
  });

  it("marks the form whose screens are being served, and only that row", () => {
    const html = render(SERVED);

    expect(html).toMatch(/data-rail-item="form:frm_quote"[^>]*aria-current="page"/u);
    expect(html.match(/aria-current="page"/gu)).toHaveLength(1);
  });

  it("adds a row for a form of this workspace the list left out, named the same way", () => {
    const html = render({ formId: "frm_hidden", name: "hidden", inWorkspace: true });

    expect(html).toMatch(/data-rail-item="form:frm_hidden"[^>]*aria-current="page"/u);
    expect(html).toContain(">hidden<");
  });

  it("adds none for a form of another workspace, so no row claims to be the one serving", () => {
    const html = render({ formId: "frm_elsewhere", name: "elsewhere", inWorkspace: false });

    expect(html).not.toContain('data-rail-item="form:frm_elsewhere"');
    expect(html).not.toContain('aria-current="page"');
  });

  it("sends its filters to the list, whichever Operations screen it is drawn beside", () => {
    expect(render(SERVED)).toContain('action="/operations"');
  });
});
