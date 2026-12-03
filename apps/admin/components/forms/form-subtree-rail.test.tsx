import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { DraftStep } from "../../lib/forms/types.ts";
import type { RailCurrent } from "../../lib/forms/subtree-rail.ts";

vi.mock("next/link", () => ({
  default: ({ children, href, ...rest }: { children: ReactNode; href: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const STEPS: readonly DraftStep[] = [
  { stepId: "stp_about", title: { en: "About you" }, items: [] },
  { stepId: "stp_health", title: { en: "Health" }, items: [] },
];

async function render(
  current: RailCurrent,
  steps: readonly DraftStep[] = STEPS,
  issueCounts: ReadonlyMap<string, number> = new Map([["stp_health", 2]]),
): Promise<string> {
  const { FormSubtreeRail } = await import("./form-subtree-rail.tsx");
  return renderToStaticMarkup(
    <FormSubtreeRail
      formId="frm_life"
      slug="life"
      title=""
      steps={steps}
      issueCounts={issueCounts}
      current={current}
      offersMove
    />,
  );
}

const LINKS: RailCurrent = { kind: "section", section: "versions" };

describe("the rail's markup", () => {
  it("is an aside named for the area, holding a nav named for its sections", async () => {
    const html = await render(LINKS);
    expect(html).toContain('<aside id="qcms-rail-region" class="qcms-rail" aria-label="Forms"');
    expect(html).toContain('<nav aria-label="Forms sections">');
    expect(html).not.toContain("qcms-rail--form");
  });

  it("carries no back row, no item name, no tag and no count", async () => {
    const html = await render(LINKS);
    expect(html).not.toContain("qcms-rail__back");
    expect(html).not.toContain("All forms");
    expect(html).not.toContain("qcms-tag--form-open");
    expect(html).not.toContain("qcms-rail-summary-count");
    expect(html).toMatch(/<span class="qcms-rail__summary-text"[^>]*>Menu<\/span>/u);
  });

  it("leaves Add step to the builder's own screen", async () => {
    const html = await render(LINKS);
    expect(html).not.toContain("qcms-rail__actions");
    expect(html).not.toContain("Add step");
  });

  it("orders the tree with each step nested inside the Form row", async () => {
    const html = await render(LINKS);
    const anchors = [...html.matchAll(/<a href="([^"]+)"/gu)].map((match) => match[1]);
    expect(anchors).toStrictEqual([
      "/forms/frm_life",
      "/forms/frm_life#step-stp_about",
      "/forms/frm_life#step-stp_health",
      "/forms/frm_life/rules",
      "/forms/frm_life/preview",
      "/forms/frm_life/versions",
      "/forms/frm_life/publish",
      "/forms/frm_life/move",
    ]);
    const formRow = html.slice(html.indexOf('data-rail-item="section:builder"'));
    expect(formRow.slice(0, formRow.indexOf("</li>"))).toContain('data-rail-group="steps"');
  });

  it("draws one tree and no divider, because there are no longer two groups", async () => {
    const html = await render(LINKS);
    expect(html).not.toContain("qcms-rail__divider");
    expect([...html.matchAll(/data-rail-group="sections"/gu)]).toHaveLength(1);
    expect([...html.matchAll(/data-rail-group="steps"/gu)]).toHaveLength(1);
  });

  it("drops the divider with the group, when a form has no steps to separate", async () => {
    const html = await render(LINKS, []);
    expect(html).not.toContain("qcms-rail__divider");
    expect(html).not.toContain('data-rail-group="steps"');
    expect(html).toContain('data-rail-group="sections"');
  });

  it("marks the current row with aria-current, and only that row", async () => {
    const html = await render(LINKS);
    expect([...html.matchAll(/aria-current="page"/gu)]).toHaveLength(1);
    expect(html).toContain('href="/forms/frm_life/versions" class="qcms-rail__link" ');
    expect(html).toMatch(/href="\/forms\/frm_life\/versions"[^>]*aria-current="page"/u);
  });

  it("badges the step that has issues and leaves the others bare", async () => {
    const html = await render(LINKS);
    expect(html).toContain('data-rail-issues="2"');
    expect(html).toContain("2 issues");
    expect([...html.matchAll(/data-rail-issues=/gu)]).toHaveLength(1);
  });

  it("collapses into a native details, open, so the disclosure needs no script", async () => {
    const html = await render(LINKS);
    expect(html).toContain('<details class="qcms-rail__disclosure" open=""');
    expect(html).toContain(
      '<summary class="qcms-rail__summary qcms-rail__summary--area">',
    );
  });

  it("leaves every step bare rather than badging a zero it was never given", async () => {
    const noVerdict = await render(LINKS, STEPS, new Map());
    expect(noVerdict, "no verdict, no badge").not.toContain("data-rail-issues");

    const withVerdict = await render(LINKS, STEPS, new Map([["stp_health", 2]]));
    expect(withVerdict).toContain('data-rail-issues="2"');
  });

  it("renders no heading, so it cannot break heading order on the screen it precedes", async () => {
    const html = await render(LINKS);
    expect(html).not.toMatch(/<h[1-6][\s>]/u);
  });

  it("orders the steps as a list and the sections as an unordered one", async () => {
    const html = await render(LINKS);
    expect(html).toContain('<ol class="qcms-rail__group" aria-label="Steps"');
    expect(html).toContain('<ul class="qcms-rail__group" aria-label="Sections"');
  });
});
