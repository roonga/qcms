"use client";

import { Fragment, type ReactNode, type RefObject } from "react";

import { MOON_PATH, SUN_RAYS } from "@/components/appearance-glyph";
import { Menu, type MenuItemEntry } from "@/components/kit";
import { menuClasses } from "@/components/menu-slots";
import type { PreviewLook } from "@/lib/forms/preview-appearance";
import {
  DEVICE_PRESETS,
  RESPONSIVE_DEVICE,
  ZOOM_CHOICES,
  canRotate,
  parseDevice,
  parseZoom,
  zoomPercent,
  type DeviceGroup,
  type FrameState,
  type Size,
} from "@/lib/forms/preview-devices";
import { t, type MessageKey } from "@/lib/i18n/en";

const CONTROL = "qcms-builder-preview__control";
const ICON_ONLY = `${CONTROL} qcms-builder-preview__control--icon`;
const DEVICE_MENU = menuClasses(`${CONTROL} qcms-builder-preview__control--device`);
const ZOOM_MENU = menuClasses(`${CONTROL} qcms-builder-preview__control--zoom`);

const GLYPH = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.75,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;

function DeviceGlyph() {
  return (
    <svg {...GLYPH}>
      <rect x="2.5" y="4.5" width="13" height="9" rx="1.5" />
      <path d="M6 17.5h6M9 13.5v4" />
      <rect x="16.5" y="8.5" width="5" height="11" rx="1.5" />
    </svg>
  );
}

function RotateGlyph() {
  return (
    <svg {...GLYPH}>
      <rect x="7.5" y="4" width="9" height="16" rx="1.75" transform="rotate(-45 12 12)" />
      <path d="M15 2.6a9.6 9.6 0 0 1 6.4 6.4" />
      <path d="M21.9 5.6l-.5 3.4-3.4-.5" />
      <path d="M9 21.4A9.6 9.6 0 0 1 2.6 15" />
      <path d="M2.1 18.4l.5-3.4 3.4.5" />
    </svg>
  );
}

function ZoomGlyph() {
  return (
    <svg {...GLYPH}>
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="M15 15l5 5M8 10.5h5M10.5 8v5" />
    </svg>
  );
}

function SunGlyph() {
  return (
    <svg {...GLYPH}>
      <circle cx="12" cy="12" r="4" />
      <path d={SUN_RAYS} />
    </svg>
  );
}

function MoonGlyph() {
  return (
    <svg {...GLYPH}>
      <path d={MOON_PATH} />
    </svg>
  );
}

function ContrastGlyph() {
  return (
    <svg {...GLYPH}>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 4a8 8 0 0 1 0 16Z" fill="currentColor" stroke="none" />
    </svg>
  );
}

function SlidersGlyph() {
  return (
    <svg {...GLYPH}>
      <path d="M4 7.5h7.5M16.5 7.5H20M4 16.5h3.5M12.5 16.5H20" />
      <circle cx="14" cy="7.5" r="2.5" />
      <circle cx="10" cy="16.5" r="2.5" />
    </svg>
  );
}

function InspectGlyph() {
  return (
    <svg {...GLYPH}>
      <path d="M4 9.5V5.5A1.5 1.5 0 0 1 5.5 4h4M14.5 4h4A1.5 1.5 0 0 1 20 5.5v4M4 14.5v4A1.5 1.5 0 0 0 5.5 20h4" />
      <path d="M12.5 11.5l7 2.9-3.1 1.1-1.1 3.1Z" />
    </svg>
  );
}

function ResetGlyph() {
  return (
    <svg {...GLYPH}>
      <path d="M3.5 12a8.5 8.5 0 1 0 2.9-6.4" />
      <path d="M3.5 3.5v5h5" />
    </svg>
  );
}

function StepGlyph({ direction }: { readonly direction: "previous" | "next" }) {
  return (
    <svg {...GLYPH}>
      <path d={direction === "previous" ? "M14.5 6l-6 6 6 6" : "M9.5 6l6 6-6 6"} />
    </svg>
  );
}

function Chevron() {
  return (
    <svg {...GLYPH} className="qcms-builder-preview__chevron">
      <path d="M6 9.5l6 6 6-6" />
    </svg>
  );
}

/** An icon that also writes its short name where the toolbar has the room for one. */
function IconControl({
  label,
  text,
  pressed,
  isDisabled = false,
  onPress,
  children,
}: {
  readonly label: string;
  readonly text?: string;
  readonly pressed?: boolean;
  readonly isDisabled?: boolean;
  readonly onPress: () => void;
  readonly children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={ICON_ONLY}
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      disabled={isDisabled}
      onClick={onPress}
    >
      {children}
      {text !== undefined && <span className="qcms-builder-preview__control-text">{text}</span>}
    </button>
  );
}

function Segment({
  label,
  pressed,
  onPress,
  children,
}: {
  readonly label: string;
  readonly pressed: boolean;
  readonly onPress: () => void;
  readonly children: ReactNode;
}) {
  return (
    <button
      type="button"
      className="qcms-builder-preview__segment"
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      onClick={onPress}
    >
      {children}
    </button>
  );
}

const WIDTH_MARK = "";
const HEIGHT_MARK = "";

/** Fixed-width number spans keep the separator from moving. */
function sizeParts(size: Size): ReactNode {
  const parts = t("builder.preview.size", { width: WIDTH_MARK, height: HEIGHT_MARK }).split(
    new RegExp(`([${WIDTH_MARK}${HEIGHT_MARK}])`, "u"),
  );
  const numbers = new Map<string, ReactNode>([
    [WIDTH_MARK, <span className="qcms-builder-preview__size-width">{size.width}</span>],
    [HEIGHT_MARK, <span className="qcms-builder-preview__size-height">{size.height}</span>],
  ]);
  return parts.map((part, at) => <Fragment key={at}>{numbers.get(part) ?? part}</Fragment>);
}

function deviceName(key: string): string {
  if (key === RESPONSIVE_DEVICE) return t("builder.preview.device.responsive");
  return t(`builder.preview.device.${key}` as MessageKey);
}

function deviceRow(key: string): string {
  const preset = DEVICE_PRESETS.find((candidate) => candidate.key === key);
  if (preset === undefined) return deviceName(key);
  return t("builder.preview.device.preset", {
    name: deviceName(key),
    width: preset.width,
    height: preset.height,
  });
}

function deviceEntries(): MenuItemEntry[] {
  const entries: MenuItemEntry[] = [{ id: RESPONSIVE_DEVICE, label: deviceRow(RESPONSIVE_DEVICE) }];
  let group: DeviceGroup | undefined;
  for (const preset of DEVICE_PRESETS) {
    if (preset.group !== group) entries.push({ kind: "separator", id: `sep-${preset.group}` });
    group = preset.group;
    entries.push({ id: preset.key, label: deviceRow(preset.key) });
  }
  return entries;
}

/** Stepping through the form belongs to the preview's own navigation, not here. */
export function PreviewToolbar({
  frame,
  onFrame,
  size,
  pane,
  look,
  onLook,
  appearanceOpen,
  appearanceControls,
  appearanceRef,
  onAppearance,
  inspecting,
  onInspect,
  stepIndex,
  stepTotal,
  onStep,
  onReset,
}: {
  readonly frame: FrameState;
  readonly onFrame: (next: FrameState) => void;
  /** The frame's own size, which the readout shows. */
  readonly size: Size;
  /** The stage the frame is drawn on, which Fit measures against. */
  readonly pane: Size;
  readonly look: PreviewLook;
  readonly onLook: (next: PreviewLook) => void;
  readonly appearanceOpen: boolean;
  /** The editor's id, which the toggle controls. */
  readonly appearanceControls: string;
  readonly appearanceRef: RefObject<HTMLButtonElement | null>;
  readonly onAppearance: () => void;
  readonly inspecting: boolean;
  readonly onInspect: () => void;
  readonly stepIndex: number;
  readonly stepTotal: number;
  /** Moves between steps without validating, as an author's navigation aid. */
  readonly onStep: (delta: -1 | 1) => void;
  readonly onReset: () => void;
}) {
  const zoomRow = (choice: string): string =>
    choice === "fit"
      ? t("builder.preview.zoom.fit", {
          percent: zoomPercent({ ...frame, zoom: "fit" }, size, pane),
        })
      : t("builder.preview.zoom.percent", { percent: choice });

  return (
    <div
      className="qcms-builder-preview__toolbar"
      role="group"
      aria-label={t("builder.preview.controls")}
    >
      {/* First in the bar, on the edge the editor opens from. Its pressed look is drawn from the
          pane's own state, so the first paint is right before this button knows the width. */}
      <div className="qcms-builder-preview__group">
        <button
          type="button"
          ref={appearanceRef}
          className={`${ICON_ONLY} qcms-builder-preview__control--appearance`}
          aria-label={t("appearance.drawer.open")}
          title={t("appearance.drawer.open")}
          aria-expanded={appearanceOpen}
          aria-controls={appearanceControls}
          data-testid="qcms-appearance-toggle"
          onClick={onAppearance}
        >
          <SlidersGlyph />
          <span className="qcms-builder-preview__control-text">{t("appearance.drawer.open")}</span>
        </button>
      </div>

      <div className="qcms-builder-preview__group qcms-builder-preview__group--divided">
        <Menu
          triggerLabel={t("builder.preview.device.named", { name: deviceName(frame.device) })}
          trigger={
            <>
              <DeviceGlyph />
              <span className="qcms-builder-preview__control-label">
                {deviceName(frame.device)}
              </span>
              <Chevron />
            </>
          }
          menuLabel={t("builder.preview.device")}
          classNames={DEVICE_MENU}
          selectionMode="single"
          disallowEmptySelection
          selectedKeys={[frame.device]}
          onAction={(key) => {
            onFrame({ ...frame, device: parseDevice(key), rotated: false });
          }}
          items={deviceEntries()}
        />
        <p className="qcms-builder-preview__size" data-testid="qcms-builder-preview-size">
          {sizeParts(size)}
        </p>
        <IconControl
          label={t("builder.preview.rotate")}
          text={t("builder.preview.rotate.short")}
          isDisabled={!canRotate(frame)}
          onPress={() => {
            onFrame({ ...frame, rotated: !frame.rotated });
          }}
        >
          <RotateGlyph />
        </IconControl>
        <Menu
          triggerLabel={t("builder.preview.zoom.named", { level: zoomRow(frame.zoom) })}
          trigger={
            <>
              <ZoomGlyph />
              <span className="qcms-builder-preview__control-label">{zoomRow(frame.zoom)}</span>
              <Chevron />
            </>
          }
          menuLabel={t("builder.preview.zoom")}
          classNames={ZOOM_MENU}
          selectionMode="single"
          disallowEmptySelection
          selectedKeys={[frame.zoom]}
          onAction={(key) => {
            onFrame({ ...frame, zoom: parseZoom(key) });
          }}
          items={ZOOM_CHOICES.map((choice) => ({ id: choice, label: zoomRow(choice) }))}
        />
      </div>

      <div className="qcms-builder-preview__group qcms-builder-preview__group--divided">
        <div
          className="qcms-builder-preview__segments"
          role="group"
          aria-label={t("builder.preview.polarity")}
        >
          <Segment
            label={t("builder.preview.light")}
            pressed={look.polarity === "light"}
            onPress={() => {
              onLook({ ...look, polarity: "light" });
            }}
          >
            <SunGlyph />
          </Segment>
          <Segment
            label={t("builder.preview.dark")}
            pressed={look.polarity === "dark"}
            onPress={() => {
              onLook({ ...look, polarity: "dark" });
            }}
          >
            <MoonGlyph />
          </Segment>
          <Segment
            label={t("builder.preview.highContrast")}
            pressed={look.highContrast}
            onPress={() => {
              onLook({ ...look, highContrast: !look.highContrast });
            }}
          >
            <ContrastGlyph />
          </Segment>
        </div>
      </div>

      <div className="qcms-builder-preview__group qcms-builder-preview__group--divided">
        <IconControl
          label={t("builder.preview.inspect")}
          text={t("builder.preview.inspect.short")}
          pressed={inspecting}
          onPress={onInspect}
        >
          <InspectGlyph />
        </IconControl>
      </div>

      <div className="qcms-builder-preview__group qcms-builder-preview__group--end">
        <IconControl
          label={t("forms.preview.previous")}
          isDisabled={stepIndex <= 1}
          onPress={() => {
            onStep(-1);
          }}
        >
          <StepGlyph direction="previous" />
        </IconControl>
        <p className="qcms-builder-preview__steps" data-testid="qcms-builder-preview-step">
          {t("builder.preview.stepOf", { index: stepIndex, total: stepTotal })}
        </p>
        <IconControl
          label={t("forms.preview.next")}
          isDisabled={stepIndex >= stepTotal}
          onPress={() => {
            onStep(1);
          }}
        >
          <StepGlyph direction="next" />
        </IconControl>
        <IconControl
          label={t("builder.preview.reset")}
          text={t("builder.preview.reset")}
          onPress={onReset}
        >
          <ResetGlyph />
        </IconControl>
      </div>
    </div>
  );
}
