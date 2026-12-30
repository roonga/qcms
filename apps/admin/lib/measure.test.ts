import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  mainClassFor,
  MEASURE_BY_ROUTE,
  MEASURE_CLASS,
  measureClassFor,
  measureFor,
} from "./measure.js";

const SHELL = fileURLToPath(new URL("../app/(shell)", import.meta.url));

function routePatternsUnder(directory: string, prefix: string): string[] {
  const entries = readdirSync(directory, { withFileTypes: true });
  const patterns = entries.some((entry) => entry.isFile() && entry.name === "page.tsx")
    ? [prefix === "" ? "/" : prefix]
    : [];
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith("@")) continue;
    const segment = entry.name.startsWith("(") ? prefix : `${prefix}/${entry.name}`;
    patterns.push(...routePatternsUnder(`${directory}/${entry.name}`, segment));
  }
  return patterns;
}

describe("the route-to-cap table", () => {
  it("covers exactly the routes that exist, so a new screen has to declare its cap", () => {
    const routes = routePatternsUnder(SHELL, "").sort((a, b) => a.localeCompare(b));
    expect(Object.keys(MEASURE_BY_ROUTE).sort((a, b) => a.localeCompare(b))).toEqual(routes);
  });

  it("assigns every route a cap some POC draws, and no route the untraced default", () => {
    expect(Object.values(MEASURE_BY_ROUTE)).not.toContain("default");
  });

  it("counts the caps: thirty-two at 1600, eight at 40rem, two uncapped", () => {
    const measures = Object.values(MEASURE_BY_ROUTE);
    const count = (measure: string) => measures.filter((value) => value === measure).length;

    expect(count("wide")).toBe(32);
    expect(count("prose")).toBe(8);
    expect(count("full")).toBe(2);
    expect(measures).toHaveLength(42);
  });

  it("offers three caps and the fallback, with no width between prose and wide", () => {
    expect(Object.keys(MEASURE_CLASS).sort((a, b) => a.localeCompare(b))).toEqual([
      "default",
      "full",
      "prose",
      "wide",
    ]);
  });

  it("offers no cap that no route can take, which is what issue 668 left behind", () => {
    expect(Object.keys(MEASURE_CLASS)).not.toContain("narrow");
    const assigned = new Set<string>(Object.values(MEASURE_BY_ROUTE));
    for (const name of Object.keys(MEASURE_CLASS)) {
      if (name === "default") continue;
      expect(assigned.has(name), `${name} is a cap some route takes`).toBe(true);
    }
  });

  it("puts every screen whose POC `.main` is 1600 on that cap", () => {
    expect(MEASURE_BY_ROUTE["/forms/[formId]"]).toBe("wide");

    expect(MEASURE_BY_ROUTE["/forms/[formId]/rules"]).toBe("wide");
    expect(MEASURE_BY_ROUTE["/operations/forms/[formId]/links"]).toBe("wide");
    expect(MEASURE_BY_ROUTE["/operations/forms/[formId]/webhooks"]).toBe("wide");
    expect(MEASURE_BY_ROUTE["/operations/forms/[formId]/responses"]).toBe("wide");
    expect(MEASURE_BY_ROUTE["/operations/forms/[formId]/responses/[sessionId]"]).toBe("wide");
    expect(MEASURE_BY_ROUTE["/forms/[formId]/versions"]).toBe("wide");
  });

  it("takes a POC's OUTER cap on the three screens that draw an inner element", () => {
    expect(MEASURE_BY_ROUTE["/questions/[questionId]"]).toBe("wide");
    expect(MEASURE_BY_ROUTE["/forms/[formId]/preview"]).toBe("wide");
    expect(MEASURE_BY_ROUTE["/forms/[formId]/versions/[version]"]).toBe("wide");
  });

  it("puts every list, log and directory on the wide cap, beside its rail", () => {
    for (const route of [
      "/operations",
      "/responses",
      "/responses/erasures",
      "/site/accounts",
      "/site/accounts/[accountId]",
      "/site/administrators",
      "/site/approval-requests",
      "/site/audit",
      "/site/workspaces",
      "/workspaces",
      "/workspaces/[workspaceId]/members",
      "/workspaces/[workspaceId]/access-groups",
      "/workspaces/[workspaceId]/settings",
      "/workspaces/[workspaceId]/audit",
      "/workspaces/[workspaceId]/assistant-actions",
      "/workspaces/[workspaceId]/archive",
    ] as const) {
      expect(MEASURE_BY_ROUTE[route], `${route} is wide`).toBe("wide");
    }
  });

  it("keeps the prose cap for a screen that is one form or one act", () => {
    const prose = Object.entries(MEASURE_BY_ROUTE)
      .filter(([, measure]) => measure === "prose")
      .map(([route]) => route)
      .sort((a, b) => a.localeCompare(b));
    expect(prose).toEqual([
      "/forms/[formId]/move",
      "/me/access",
      "/operations/forms/[formId]/availability",
      "/operations/forms/[formId]/erase",
      "/settings",
      "/site/accounts/new",
      "/site/shared-library",
      "/site/workspaces/new",
    ]);
  });

  it("leaves the one route whose drawing has no token where it was, rather than guessing", () => {
    expect(MEASURE_BY_ROUTE["/webhooks"]).toBe("wide");
    expect(Object.values(MEASURE_CLASS)).not.toContain("max-w-measure-queue");
  });

  it("gives My account the 40rem `.page-main`, and New form room to centre its panel", () => {
    expect(MEASURE_BY_ROUTE["/settings"]).toBe("prose");
    expect(MEASURE_BY_ROUTE["/forms/new"]).toBe("wide");
  });

  it("widens New question for its panel jump list, as it does a question's own screen", () => {
    expect(MEASURE_BY_ROUTE["/questions/new"]).toBe(MEASURE_BY_ROUTE["/questions/[questionId]"]);
  });

  it("gives the two library lists the same cap as the screens they open", () => {
    expect(MEASURE_BY_ROUTE["/forms"]).toBe(MEASURE_BY_ROUTE["/forms/[formId]"]);
    expect(MEASURE_BY_ROUTE["/questions"]).toBe(MEASURE_BY_ROUTE["/questions/[questionId]"]);
  });
});

describe("the builder's two columns", () => {
  it("fill the viewport with no cap and no padding, on both build routes", () => {
    expect(measureFor("/forms/frm_auto_quote/build")).toBe("full");
    expect(measureFor("/forms/new/build")).toBe("full");
    expect(mainClassFor("/forms/new/build")).not.toContain("p-(--admin-section-pad)");
    expect(mainClassFor("/forms/frm_auto_quote/build")).toContain(MEASURE_CLASS.full);
  });
});

describe("resolving a live pathname to a cap", () => {
  it("fills a dynamic segment with whatever id is in the path", () => {
    expect(measureFor("/forms/frm_auto_quote")).toBe("wide");
    expect(measureFor("/forms/frm_auto_quote/versions")).toBe("wide");
    expect(measureFor("/forms/frm_auto_quote/versions/3")).toBe("wide");
    expect(measureFor("/operations/forms/frm_auto_quote/responses/ses_abc")).toBe("wide");
  });

  it("prefers a literal segment over a dynamic one, the way Next resolves them", () => {
    expect(measureFor("/questions/new")).toBe("wide");
    expect(measureFor("/questions/q_full_name")).toBe("wide");
    expect(measureFor("/responses/erasures")).toBe("wide");
    expect(measureFor("/forms/new")).toBe("wide");
  });

  it("keeps a trailing slash and a query-free path meaning the same route", () => {
    expect(measureFor("/operations/forms/frm_auto_quote/links/")).toBe("wide");
  });

  it("falls back to the readable measure for a path no route claims", () => {
    expect(measureFor("/nothing/here")).toBe("default");
    expect(measureFor("/")).toBe("default");
  });

  it("hands back the class the shell puts on its content column", () => {
    expect(measureClassFor("/settings")).toBe(MEASURE_CLASS.prose);
    expect(measureClassFor("/webhooks")).toBe(MEASURE_CLASS.wide);
    expect(measureClassFor("/forms/frm_auto_quote/preview")).toBe(MEASURE_CLASS.wide);
    expect(measureClassFor("/forms")).toBe(MEASURE_CLASS.wide);
  });

  it("left-anchors every screen, because no POC centres one", () => {
    for (const route of Object.keys(MEASURE_BY_ROUTE)) {
      const live = route
        .split("/")
        .map((segment) => (segment.startsWith("[") ? "x" : segment))
        .join("/");
      expect(mainClassFor(live), `${route} is left-anchored`).not.toContain("mx-auto");
    }
    expect(mainClassFor("/nothing/here"), "and so is an unknown path").not.toContain("mx-auto");
  });

  it("composes the cap and the alignment into one attribute per route", () => {
    expect(mainClassFor("/settings")).toBe(
      "w-full max-w-measure-prose flex-1 p-(--admin-section-pad)",
    );
    expect(mainClassFor("/webhooks")).toBe(
      "w-full max-w-measure-wide flex-1 p-(--admin-section-pad)",
    );
    for (const route of Object.keys(MEASURE_BY_ROUTE)) {
      if (route.endsWith("/build")) continue;
      const live = route
        .split("/")
        .map((segment) => (segment.startsWith("[") ? "x" : segment))
        .join("/");
      expect(mainClassFor(live), `${route} composes its row`).toBe(
        `w-full ${MEASURE_CLASS[MEASURE_BY_ROUTE[route as keyof typeof MEASURE_BY_ROUTE]]} flex-1 p-(--admin-section-pad)`,
      );
    }
  });

  it("keeps the untraced fallback on Tailwind's own readable measure", () => {
    expect(MEASURE_CLASS.default).toBe("max-w-5xl");
    expect(mainClassFor("/nothing/here")).toBe("w-full max-w-5xl flex-1 p-(--admin-section-pad)");
  });
});
