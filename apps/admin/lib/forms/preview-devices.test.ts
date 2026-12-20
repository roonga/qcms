import { describe, expect, it } from "vitest";

import {
  DEVICE_KEYS,
  DEVICE_PRESETS,
  INITIAL_FRAME,
  RESPONSIVE_DEVICE,
  canRotate,
  deviceKind,
  frameSize,
  orientationOf,
  parseDevice,
  parseZoom,
  zoomPercent,
  type FrameState,
} from "./preview-devices.ts";

const PANE = { width: 900, height: 700 };

function frame(device: string, overrides: Partial<FrameState> = {}): FrameState {
  return { ...INITIAL_FRAME, device, ...overrides };
}

describe("the device frame", () => {
  it("fills the pane when responsive, within the fact's bounds, and cannot rotate", () => {
    expect(frameSize(INITIAL_FRAME, PANE)).toEqual(PANE);
    expect(frameSize(INITIAL_FRAME, { width: 120, height: 9_000 })).toEqual({
      width: 200,
      height: 4_000,
    });
    expect(canRotate(INITIAL_FRAME)).toBe(false);
  });

  it("takes a preset's size and swaps it when rotated", () => {
    expect(frameSize(frame("iphone-16"), PANE)).toEqual({ width: 393, height: 852 });
    expect(frameSize(frame("iphone-16", { rotated: true }), PANE)).toEqual({
      width: 852,
      height: 393,
    });
    expect(canRotate(frame("iphone-16"))).toBe(true);
  });

  it("reads the orientation from the size", () => {
    expect(orientationOf({ width: 393, height: 852 })).toBe("portrait");
    expect(orientationOf({ width: 852, height: 393 })).toBe("landscape");
    expect(orientationOf({ width: 500, height: 500 })).toBe("portrait");
  });

  it("names a phone or tablet preset by its group, and anything else by its width", () => {
    const iphone = frame("iphone-se");
    expect(deviceKind(iphone, frameSize(iphone, PANE))).toBe("phone");
    const ipad = frame("ipad-pro-13", { rotated: true });
    expect(deviceKind(ipad, frameSize(ipad, PANE))).toBe("tablet");
    const narrow = frame("narrow-window");
    expect(deviceKind(narrow, frameSize(narrow, PANE))).toBe("tablet");
    const small = frame("small-window");
    expect(deviceKind(small, frameSize(small, PANE))).toBe("desktop");
    expect(deviceKind(INITIAL_FRAME, { width: 390, height: 700 })).toBe("phone");
  });

  it("fits the frame to the pane's width, never above 100, and holds a fixed zoom", () => {
    const tablet = frame("ipad-pro-13");
    expect(zoomPercent(tablet, frameSize(tablet, PANE), PANE)).toBe(87);
    const phone = frame("iphone-se");
    expect(zoomPercent(phone, frameSize(phone, PANE), PANE)).toBe(100);
    const fixed = frame("ipad-pro-13", { zoom: "150" });
    expect(zoomPercent(fixed, frameSize(fixed, PANE), PANE)).toBe(150);
    const tiny = frame("small-window");
    expect(zoomPercent(tiny, frameSize(tiny, PANE), { width: 100, height: 100 })).toBe(25);
  });

  it("falls back for an unknown device or zoom", () => {
    expect(parseDevice("nokia")).toBe(RESPONSIVE_DEVICE);
    expect(parseDevice("pixel-9")).toBe("pixel-9");
    expect(parseDevice("compact-edge")).toBe(RESPONSIVE_DEVICE);
    expect(parseDevice("iphone-xr")).toBe(RESPONSIVE_DEVICE);
    expect(parseZoom("33")).toBe("fit");
    expect(parseZoom("75")).toBe("75");
  });

  it("keys every preset uniquely", () => {
    expect(new Set(DEVICE_KEYS).size).toBe(DEVICE_PRESETS.length + 1);
  });

  it("offers presets either side of each layout switch", () => {
    const desktops = DEVICE_PRESETS.filter((p) => p.group === "desktops").map((p) => p.width);
    expect(desktops).toContain(640);
    expect(desktops.some((w) => w < 1024)).toBe(true);
    expect(desktops.some((w) => w >= 1024)).toBe(true);
    expect(DEVICE_PRESETS.some((p) => p.width < 640)).toBe(true);
  });
});
