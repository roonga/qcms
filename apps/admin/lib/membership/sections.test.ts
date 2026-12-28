import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { messages } from "../i18n/index.ts";

import {
  WORKSPACE_SECTION_LABELS,
  WORKSPACE_SECTIONS,
  WORKSPACE_RAIL_SECTIONS,
  workspaceRailSection,
  workspaceHref,
  workspaceSectionHref,
} from "./sections.ts";

const APP = fileURLToPath(new URL("../../", import.meta.url));

describe("the workspace sections", () => {
  it("are the ruled screens, in the rail's order", () => {
    expect(WORKSPACE_SECTIONS).toEqual([
      "members",
      "access-groups",
      "settings",
      "audit",
      "archive",
    ]);
  });

  it("leave Archive workspace out of the rail, with Settings current on its screen", () => {
    expect(WORKSPACE_RAIL_SECTIONS).toEqual(["members", "access-groups", "settings", "audit"]);
    expect(workspaceRailSection("archive")).toBe("settings");
    expect(workspaceRailSection("audit")).toBe("audit");
  });

  it("each have a route page of their own", () => {
    for (const section of WORKSPACE_SECTIONS) {
      const page = `${APP}app/(shell)/workspaces/[workspaceId]/${section}/page.tsx`;
      expect(() => readFileSync(page, "utf8"), `${section} has a page`).not.toThrow();
    }
  });

  it("label each section from the catalog", () => {
    for (const section of WORKSPACE_SECTIONS) {
      expect(messages).toHaveProperty(WORKSPACE_SECTION_LABELS[section]);
    }
  });

  it("land a workspace's own address on its first section, encoding the id", () => {
    expect(workspaceHref("ws_1")).toBe("/workspaces/ws_1/members");
    expect(workspaceSectionHref("a/b", "audit")).toBe("/workspaces/a%2Fb/audit");
  });
});
