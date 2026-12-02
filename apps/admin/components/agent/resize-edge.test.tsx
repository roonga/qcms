import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { PANEL_DEFAULT_WIDTH, PANEL_MIN_WIDTH, PANEL_WIDTH_STEP } from "@/lib/agent/panel";
import { t } from "@/lib/i18n/en";

import { ResizeEdge, type EdgeSide } from "./resize-edge";

const LIMIT = 520;
const POINTER = 7;

beforeAll(() => {
  // jsdom implements neither call, and the drag asks for capture before it reads a move.
  HTMLElement.prototype.setPointerCapture = () => undefined;
  HTMLElement.prototype.releasePointerCapture = () => undefined;
});

function edge(
  side: EdgeSide,
  onResize: (next: number) => void,
  width = PANEL_DEFAULT_WIDTH,
): HTMLElement {
  render(
    <ResizeEdge
      side={side}
      width={width}
      limit={LIMIT}
      className="qcms-assistant__edge"
      testId="qcms-edge"
      onResize={onResize}
    />,
  );
  return screen.getByTestId("qcms-edge");
}

describe("the assistant panel's resize edge", () => {
  it("is a vertical separator that names itself and carries the range", () => {
    const handle = edge("start", () => undefined);
    expect(handle.getAttribute("role")).toBe("separator");
    expect(handle.getAttribute("aria-label")).toBe(t("agent.width.separator"));
    expect(handle.getAttribute("aria-orientation")).toBe("vertical");
    expect(handle.getAttribute("aria-valuenow")).toBe(String(PANEL_DEFAULT_WIDTH));
    expect(handle.getAttribute("aria-valuemin")).toBe(String(PANEL_MIN_WIDTH));
    expect(handle.getAttribute("aria-valuemax")).toBe(String(LIMIT));
    expect(handle.tabIndex).toBe(0);
  });

  it("steps the dock, whose edge is at the inline start, away from the content to widen", () => {
    const onResize = vi.fn();
    const handle = edge("start", onResize);

    fireEvent.keyDown(handle, { key: "ArrowLeft" });
    expect(onResize).toHaveBeenLastCalledWith(PANEL_DEFAULT_WIDTH + PANEL_WIDTH_STEP);
    fireEvent.keyDown(handle, { key: "ArrowRight" });
    expect(onResize).toHaveBeenLastCalledWith(PANEL_DEFAULT_WIDTH - PANEL_WIDTH_STEP);
    fireEvent.keyDown(handle, { key: "ArrowUp" });
    expect(onResize).toHaveBeenLastCalledWith(PANEL_DEFAULT_WIDTH + PANEL_WIDTH_STEP);
    fireEvent.keyDown(handle, { key: "ArrowDown" });
    expect(onResize).toHaveBeenLastCalledWith(PANEL_DEFAULT_WIDTH - PANEL_WIDTH_STEP);
    fireEvent.keyDown(handle, { key: "Home" });
    expect(onResize).toHaveBeenLastCalledWith(PANEL_MIN_WIDTH);
    fireEvent.keyDown(handle, { key: "End" });
    expect(onResize).toHaveBeenLastCalledWith(LIMIT);
    fireEvent.keyDown(handle, { key: "Tab" });
    expect(onResize).toHaveBeenCalledTimes(6);
  });

  it("steps the builder pane, whose edge is at the inline end, the other way", () => {
    const onResize = vi.fn();
    const handle = edge("end", onResize);

    fireEvent.keyDown(handle, { key: "ArrowRight" });
    expect(onResize).toHaveBeenLastCalledWith(PANEL_DEFAULT_WIDTH + PANEL_WIDTH_STEP);
    fireEvent.keyDown(handle, { key: "ArrowLeft" });
    expect(onResize).toHaveBeenLastCalledWith(PANEL_DEFAULT_WIDTH - PANEL_WIDTH_STEP);
  });

  it("returns to the default width on Enter and on a double-click", () => {
    const onResize = vi.fn();
    const handle = edge("start", onResize, PANEL_MIN_WIDTH);

    fireEvent.keyDown(handle, { key: "Enter" });
    expect(onResize).toHaveBeenLastCalledWith(PANEL_DEFAULT_WIDTH);
    fireEvent.doubleClick(handle);
    expect(onResize).toHaveBeenLastCalledWith(PANEL_DEFAULT_WIDTH);
  });

  it("follows a pointer drag, and reports the width the pointer ended at", async () => {
    const onResize = vi.fn();
    const handle = edge("start", onResize);

    fireEvent.pointerDown(handle, { button: 0, pointerId: POINTER, clientX: 800 });
    expect(document.documentElement.dataset.panelResize).toBe("true");
    expect(document.activeElement).toBe(handle);

    fireEvent.pointerMove(handle, { pointerId: POINTER, clientX: 760 });
    await waitFor(() => {
      expect(onResize).toHaveBeenCalledWith(PANEL_DEFAULT_WIDTH + 40);
    });

    fireEvent.pointerMove(handle, { pointerId: POINTER, clientX: 900 });
    fireEvent.pointerUp(handle, { pointerId: POINTER, clientX: 900 });
    expect(onResize).toHaveBeenLastCalledWith(PANEL_DEFAULT_WIDTH - 100);
    expect(document.documentElement.dataset.panelResize).toBeUndefined();
  });

  it("holds the first pointer's drag when a second one presses", async () => {
    const onResize = vi.fn();
    const handle = edge("start", onResize);

    fireEvent.pointerDown(handle, { button: 0, pointerId: POINTER, clientX: 800 });
    fireEvent.pointerDown(handle, { button: 0, pointerId: POINTER + 1, clientX: 500 });

    fireEvent.pointerMove(handle, { pointerId: POINTER, clientX: 760 });
    await waitFor(() => {
      expect(onResize).toHaveBeenCalledWith(PANEL_DEFAULT_WIDTH + 40);
    });

    fireEvent.pointerUp(handle, { pointerId: POINTER, clientX: 760 });
    expect(document.documentElement.dataset.panelResize).toBeUndefined();
  });

  it("ignores a move from another pointer and a press that is not the primary button", () => {
    const onResize = vi.fn();
    const handle = edge("end", onResize);

    fireEvent.pointerDown(handle, { button: 2, pointerId: POINTER, clientX: 100 });
    expect(document.documentElement.dataset.panelResize).toBeUndefined();

    fireEvent.pointerDown(handle, { button: 0, pointerId: POINTER, clientX: 100 });
    fireEvent.pointerMove(handle, { pointerId: POINTER + 1, clientX: 400 });
    fireEvent.pointerCancel(handle, { pointerId: POINTER });
    expect(onResize).not.toHaveBeenCalled();
    expect(document.documentElement.dataset.panelResize).toBeUndefined();
  });
});
