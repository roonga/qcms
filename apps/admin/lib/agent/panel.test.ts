import { describe, expect, it } from "vitest";

import {
  BUILDER_PREVIEW_MIN_WIDTH,
  PANEL_CONTENT_MIN_WIDTH,
  PANEL_DEFAULT_WIDTH,
  PANEL_MAX_WIDTH,
  PANEL_MIN_WIDTH,
  clampPanelWidth,
  panelWidthLimit,
  parsePanelState,
  serializePanelState,
} from "./panel";

const RAIL = 240;

describe("the assistant panel's width clamp", () => {
  it("holds a width between the minimum and the maximum", () => {
    expect(clampPanelWidth(10)).toBe(PANEL_MIN_WIDTH);
    expect(clampPanelWidth(9000)).toBe(PANEL_MAX_WIDTH);
    expect(clampPanelWidth(433.4)).toBe(433);
    expect(clampPanelWidth(Number.NaN)).toBe(PANEL_DEFAULT_WIDTH);
  });

  it("gives way to the limit this window imposes, and never below the minimum", () => {
    expect(clampPanelWidth(PANEL_DEFAULT_WIDTH, 385)).toBe(385);
    expect(clampPanelWidth(PANEL_MAX_WIDTH, 385)).toBe(385);
    expect(clampPanelWidth(PANEL_DEFAULT_WIDTH, 100)).toBe(PANEL_MIN_WIDTH);
    expect(clampPanelWidth(Number.NaN, 360)).toBe(360);
  });

  it("leaves the dock's content column its own minimum at each ruled size", () => {
    expect(panelWidthLimit(1024, PANEL_CONTENT_MIN_WIDTH)).toBe(384);
    expect(panelWidthLimit(1025, PANEL_CONTENT_MIN_WIDTH)).toBe(385);
    expect(panelWidthLimit(1280, RAIL + PANEL_CONTENT_MIN_WIDTH)).toBe(400);
    expect(panelWidthLimit(1440, RAIL + PANEL_CONTENT_MIN_WIDTH)).toBe(PANEL_MAX_WIDTH);
  });

  it("keeps the dock at its default width where the rail is held hidden", () => {
    expect(panelWidthLimit(1100, PANEL_CONTENT_MIN_WIDTH, PANEL_DEFAULT_WIDTH)).toBe(
      PANEL_DEFAULT_WIDTH,
    );
    expect(panelWidthLimit(1025, PANEL_CONTENT_MIN_WIDTH, PANEL_DEFAULT_WIDTH)).toBe(385);
    expect(panelWidthLimit(1279, PANEL_CONTENT_MIN_WIDTH, PANEL_DEFAULT_WIDTH)).toBe(
      PANEL_DEFAULT_WIDTH,
    );
  });

  it("leaves the builder preview its own minimum beside the pane", () => {
    expect(panelWidthLimit(1025, BUILDER_PREVIEW_MIN_WIDTH)).toBe(545);
    expect(panelWidthLimit(900, BUILDER_PREVIEW_MIN_WIDTH)).toBe(420);
    expect(panelWidthLimit(700, BUILDER_PREVIEW_MIN_WIDTH)).toBe(PANEL_MIN_WIDTH);
  });

  it("falls back to the ceiling when a measurement is not a number", () => {
    expect(panelWidthLimit(Number.NaN, PANEL_CONTENT_MIN_WIDTH)).toBe(PANEL_MAX_WIDTH);
    expect(panelWidthLimit(1280, Number.NaN)).toBe(PANEL_MAX_WIDTH);
    expect(panelWidthLimit(Number.NaN, PANEL_CONTENT_MIN_WIDTH, PANEL_DEFAULT_WIDTH)).toBe(
      PANEL_DEFAULT_WIDTH,
    );
  });

  it("keeps the remembered width inside the panel's own range", () => {
    expect(serializePanelState(parsePanelState("open:9000"))).toBe(
      `open:${String(PANEL_MAX_WIDTH)}`,
    );
    expect(parsePanelState("open:385").width).toBe(385);
    expect(parsePanelState(undefined).open).toBe(false);
  });
});
