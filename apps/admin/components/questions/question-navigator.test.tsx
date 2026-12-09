import { render as renderClient } from "@testing-library/react";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { questionPanels } from "../../lib/questions/panels.ts";
import { QuestionNavigator } from "./question-navigator.tsx";
import type {
  QuestionDefinitionView,
  QuestionStatus,
  QuestionVersion,
} from "../../lib/questions/types.ts";

vi.mock("next/link", () => ({
  default: ({ children, href, ...rest }: { children: ReactNode; href: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const DEFINITION = {
  questionId: "q_smoking_status",
  type: "number",
  label: { en: "Cigarettes per day" },
  required: true,
  constraints: { min: 0, max: 60 },
} as unknown as QuestionDefinitionView;

function version(n: number, status: QuestionStatus, publishedAt: string | null): QuestionVersion {
  return {
    questionId: "q_smoking_status",
    version: n,
    status,
    definition: DEFINITION,
    publishedAt,
  };
}

const VERSIONS: readonly QuestionVersion[] = [
  version(1, "deprecated", "2025-06-20T09:00:00.000Z"),
  version(2, "published", "2026-05-14T09:00:00.000Z"),
  version(3, "draft", null),
];

const PANELS = questionPanels(DEFINITION);

function render(
  selected = 3,
  versions: readonly QuestionVersion[] = VERSIONS,
  panel: "content" | "constraints" | "messages" = "content",
): string {
  return renderToStaticMarkup(
    <QuestionNavigator
      questionId="q_smoking_status"
      versions={versions}
      selected={selected}
      panels={PANELS}
      panel={panel}
    />,
  );
}

function renderedText(): string {
  const original = process.env.TZ;
  process.env.TZ = "UTC";
  try {
    const { container, unmount } = renderClient(
      <QuestionNavigator
        questionId="q_smoking_status"
        versions={VERSIONS}
        selected={3}
        panels={PANELS}
        panel="content"
      />,
    );
    const text = container.textContent ?? "";
    unmount();
    return text;
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  }
}

describe("the question navigator's markup", () => {
  it("is a nav named for the versions, inside the screen rather than a rail", () => {
    const html = render();
    expect(html).toContain('<nav class="qcms-navigator" aria-label="Versions"');
    expect(html).not.toContain("qcms-rail");
    expect(html).not.toMatch(/<h[1-6]/u);
  });

  it("makes every version row an anchor that goes somewhere", () => {
    const anchors = [...render().matchAll(/<a href="(\/[^"]*)"/gu)].map((match) => match[1]);
    expect(anchors).toStrictEqual([
      "/questions/q_smoking_status?v=3",
      "/questions/q_smoking_status?v=2",
      "/questions/q_smoking_status?v=1",
    ]);
  });

  it("makes every panel row an anchor onto the panel's own section id", () => {
    const html = render();
    expect(html).not.toContain("<button");
    for (const panel of PANELS) {
      expect(html).toContain(`href="#${panel.anchorId}"`);
    }
  });

  it("puts the panel rows under the selected version and only it", () => {
    const html = render(2);
    const rows = [...html.matchAll(/data-nav-panel="([^"]+)"/gu)].map((match) => match[1]);
    expect(rows).toStrictEqual(PANELS.map((panel) => panel.id));
    const selectedRow = html.indexOf('data-nav-version="2"');
    const olderRow = html.indexOf('data-nav-version="1"');
    const panels = html.indexOf('data-nav-group="panels"');
    expect(selectedRow).toBeLessThan(panels);
    expect(panels).toBeLessThan(olderRow);
  });

  it("names each panel row and digests what is in it", () => {
    const html = render();
    for (const panel of PANELS) {
      expect(html).toContain(`>${panel.label}</span>`);
      expect(html).toContain(`>${panel.digest}</span>`);
    }
  });

  it("carries no aria-controls, because four of the five ids are not in the document", () => {
    const html = render();
    expect(html).not.toContain("aria-controls");
  });

  it("marks one version row and one panel row current, and no more", () => {
    const html = render(2, VERSIONS, "constraints");
    expect([...html.matchAll(/aria-current="page"/gu)]).toHaveLength(2);
    expect(html).toContain('data-nav-version="2" aria-current="page"');
    expect(html).toContain('aria-current="page" data-nav-panel="constraints"');
  });

  it("spells each version's status out beside it rather than colouring the row", () => {
    const html = render();
    expect(html).toContain('data-status="draft"');
    expect(html).toContain('data-status="published"');
    expect(html).toContain('data-status="deprecated"');
  });

  it("says when each version was published, locale-aware, and says so when it never was", () => {
    const text = renderedText();
    expect(text).toContain("Published 14 May 2026");
    expect(text).toContain("Never published");
  });

  it("badges no panel before a save has been refused", () => {
    expect(render()).not.toContain("data-issues");
  });
});
