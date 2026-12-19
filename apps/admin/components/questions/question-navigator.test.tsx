import { render as renderClient } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { resetQuestionPanel } from "../../lib/questions/editor-bridge.ts";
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
  it("is two headed groups of rail rows, leaving the landmark to the rail that holds it", () => {
    const html = render();
    expect(html).toContain('<div class="qcms-item-rail" data-testid="qcms-question-navigator">');
    expect(html).toContain('<p class="qcms-rail__heading">Question</p>');
    expect(html).toContain(
      '<p class="qcms-rail__heading" id="qcms-question-rail-versions">Versions</p>',
    );
    expect(html).toContain('aria-labelledby="qcms-question-rail-versions"');
    expect(html).not.toContain("<nav");
    expect(html).not.toMatch(/<h[1-6]/u);
  });

  it("draws no Question heading when the version has no panels to list", () => {
    const html = renderToStaticMarkup(
      <QuestionNavigator
        questionId="q_smoking_status"
        versions={VERSIONS}
        selected={3}
        panels={[]}
        panel="content"
      />,
    );
    expect(html).not.toContain(">Question</p>");
    expect(html).not.toContain('data-nav-group="panels"');
    expect(html).toContain(">Versions</p>");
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

  it("lists the selected version's panel rows once, above every version row", () => {
    const html = render(2);
    const rows = [...html.matchAll(/data-nav-panel="([^"]+)"/gu)].map((match) => match[1]);
    expect(rows).toStrictEqual(PANELS.map((panel) => panel.id));
    const panels = html.indexOf('data-nav-group="panels"');
    const versions = html.indexOf('data-nav-group="versions"');
    expect(panels).toBeGreaterThan(-1);
    expect(html.lastIndexOf("data-nav-panel=")).toBeLessThan(versions);
    expect(versions).toBeLessThan(html.indexOf("data-nav-version="));
  });

  it("gives every panel row an icon that says nothing to a screen reader", () => {
    const html = render();
    const rows = html.split('data-nav-item="panel:').slice(1);
    expect(rows).toHaveLength(PANELS.length);
    for (const row of rows) expect(row).toMatch(/<svg[^>]*aria-hidden="true"/u);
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

  it("marks the open panel as the page and the selected version as current, and no more", () => {
    const html = render(2, VERSIONS, "constraints");
    expect([...html.matchAll(/aria-current="/gu)]).toHaveLength(2);
    expect(html).toContain('data-nav-version="2" aria-current="true"');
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

/* A replaceState that changes the hash alone is a history traversal: the router answers it from the tree
   the entry recorded, which is older than the last save, and the preview reverts to the version before it. */
describe("opening a panel from its row", () => {
  async function clickRow(
    at: "content" | "constraints",
    selected: "content" | "constraints",
  ): Promise<{ calls: number; close: () => void }> {
    const write = vi.spyOn(window.history, "replaceState");
    const user = userEvent.setup();
    const { container, unmount } = renderClient(
      <QuestionNavigator
        questionId="q_smoking_status"
        versions={VERSIONS}
        selected={3}
        panels={PANELS}
        panel={selected}
      />,
    );
    const row = container.querySelector<HTMLElement>(`[data-nav-panel="${at}"]`);
    expect(row).toBeTruthy();
    await user.click(row as HTMLElement);
    const calls = write.mock.calls.length;
    return {
      calls,
      close: () => {
        write.mockRestore();
        unmount();
        resetQuestionPanel();
      },
    };
  }

  it("names the panel and its section in one write", async () => {
    window.history.replaceState(null, "", "/questions/q_smoking_status?v=3&panel=content");

    const { calls, close } = await clickRow("constraints", "content");

    expect(calls).toBe(1);
    expect(window.location.search).toBe("?v=3&panel=constraints");
    expect(window.location.hash).toBe("#panel-constraints");
    close();
  });

  it("writes nothing when the open panel's own row is clicked", async () => {
    window.history.replaceState(
      null,
      "",
      "/questions/q_smoking_status?v=3&panel=constraints#panel-constraints",
    );

    const { calls, close } = await clickRow("constraints", "constraints");

    expect(calls).toBe(0);
    close();
  });
});
