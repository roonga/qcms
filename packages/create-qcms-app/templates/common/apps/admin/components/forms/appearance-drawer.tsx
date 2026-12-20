"use client";

import type { Appearance } from "@roonga/qcms-core";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";

import { FieldHelp } from "@/components/help-tip";
import { Alert, Dialog, Menu } from "@/components/kit";
import { menuClasses } from "@/components/menu-slots";
import {
  DEFAULT_CORNERS,
  DEFAULT_DENSITY,
  DEFAULT_PROGRESS,
  appearanceFromDerived,
  appearanceFromTheme,
  currentThemeKey,
  themeSwatch,
  type DerivedTheme,
  type ThemeOption,
  type FaceChoice,
  type ThemeSeed,
} from "@/lib/forms/appearance-edit";
import { contrastFailureSentence } from "@/lib/forms/appearance-report";
import type {
  CreateThemeState,
  DeriveThemeState,
  ThemePaletteState,
  UploadLogoState,
  SaveAppearanceState,
} from "@/lib/forms/builder-state";
import {
  PREVIEW_CORNERS,
  PREVIEW_DENSITIES,
  PREVIEW_PROGRESS_MODES,
} from "@/lib/forms/preview-appearance";
import {
  DEFAULT_TEXT_SIZE,
  TEXT_SIZE_MAX,
  TEXT_SIZE_MIN,
  TEXT_SIZE_PRESETS,
  TEXT_SIZE_PRODUCT_CAP,
  canStepTextSize,
  cappedAtScale,
  presetSize,
  readTextSize,
  stepTextSize,
  textSizeMark,
  type TextSizeEntry,
} from "@/lib/forms/text-size";
import { useUntilHydrated } from "@/lib/hydrated";
import { t, type MessageKey } from "@/lib/i18n/en";

import { AppearanceDerive } from "./appearance-derive";

export type { FaceChoice } from "@/lib/forms/appearance-edit";

export const DRAWER_ID = "qcms-appearance-drawer";
const LOCK_REASON_ID = "qcms-appearance-lock-reason";
const NO_THEME_REASON_ID = "qcms-appearance-no-theme-reason";
const UNSAVED_ID = "qcms-appearance-unsaved";
const SIZE_ERROR_ID = "qcms-appearance-size-error";
const SIZE_HINT_ID = "qcms-appearance-size-hint";
const SIZE_CUSTOM_ID = "qcms-appearance-size-custom";
const SIZE_LABEL_ID = "qcms-appearance-size-label";
const THEME_FIELD_ID = "qcms-appearance-theme";
const FACE_FIELD_ID = "qcms-appearance-face";
const BRAND_FIELD_ID = "qcms-appearance-brand-name";

const DENSITY_LABELS: Readonly<Record<string, MessageKey>> = {
  compact: "appearance.density.compact",
  comfortable: "appearance.density.comfortable",
  spacious: "appearance.density.spacious",
};

const CORNER_LABELS: Readonly<Record<string, MessageKey>> = {
  sharp: "appearance.corners.sharp",
  subtle: "appearance.corners.subtle",
  rounded: "appearance.corners.rounded",
  pill: "appearance.corners.pill",
};

const PROGRESS_LABELS: Readonly<Record<string, MessageKey>> = {
  "side-rail": "appearance.progress.sideRail",
  "top-indicator": "appearance.progress.topIndicator",
  none: "appearance.progress.none",
};

const SIZE_ERRORS: Readonly<Record<Exclude<TextSizeEntry["status"], "ok">, MessageKey>> = {
  empty: "appearance.textSize.empty",
  notANumber: "appearance.textSize.notANumber",
  belowFloor: "appearance.textSize.belowFloor",
  aboveCap: "appearance.textSize.aboveCap",
};

function choiceLabel(labels: Readonly<Record<string, MessageKey>>, value: string): string {
  const key = labels[value];
  return key === undefined ? value : t(key);
}

/** Native controls, because the kit's drop `aria-describedby` and a disabled one has to say why. */
function Picker({
  id,
  label,
  value,
  options,
  isDisabled,
  describedBy,
  onPick,
}: {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly options: readonly { readonly label: string; readonly value: string }[];
  readonly isDisabled: boolean;
  readonly describedBy: string | undefined;
  readonly onPick: (value: string) => void;
}) {
  return (
    <>
      <label className="qcms-adrawer__label" htmlFor={id}>
        {label}
      </label>
      <select
        id={id}
        className="qcms-adrawer__select"
        value={value}
        disabled={isDisabled}
        {...(describedBy === undefined ? {} : { "aria-describedby": describedBy })}
        onChange={(event) => {
          onPick(event.target.value);
        }}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </>
  );
}

function Segments({
  label,
  values,
  labels,
  current,
  isDisabled,
  describedBy,
  onPick,
}: {
  readonly label: string;
  readonly values: readonly string[];
  readonly labels: Readonly<Record<string, MessageKey>>;
  readonly current: string;
  readonly isDisabled: boolean;
  readonly describedBy: string | undefined;
  readonly onPick: (value: string) => void;
}) {
  return (
    <div className="qcms-adrawer__field">
      <span className="qcms-adrawer__label">{label}</span>
      <div className="qcms-segments" role="group" aria-label={label}>
        {values.map((value) => (
          <button
            key={value}
            type="button"
            className="qcms-segment"
            aria-pressed={value === current}
            disabled={isDisabled}
            {...(describedBy === undefined ? {} : { "aria-describedby": describedBy })}
            onClick={() => {
              onPick(value);
            }}
          >
            {choiceLabel(labels, value)}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The Theme row's first choice: no look of the form's own, which is what clearing one returns to. */
const DEPLOYMENT_THEME = "deployment";

/**
 * The themes offered, led by the deployment's look. A look that is no saved theme, the form's own
 * colours or a derived one not kept yet, is named as a row of its own so the control shows it.
 */
function themeChoices(
  themes: readonly ThemeOption[],
  themeKey: string | undefined,
  noAppearance: boolean,
  unsaved: boolean,
  edited: boolean,
): readonly { readonly label: string; readonly value: string }[] {
  const own =
    !noAppearance && (themeKey === undefined || unsaved || edited)
      ? [
          {
            label: t(unsaved ? "appearance.derive.notSaved" : "appearance.theme.ownColours"),
            value: "",
          },
        ]
      : [];
  return [
    { label: t("appearance.theme.deployment"), value: DEPLOYMENT_THEME },
    ...own,
    ...themes.map((theme) => ({ label: theme.name, value: theme.key })),
  ];
}

function themeValue(
  themeKey: string | undefined,
  noAppearance: boolean,
  unsaved: boolean,
  edited: boolean,
): string {
  if (noAppearance) return DEPLOYMENT_THEME;
  return unsaved || edited ? "" : (themeKey ?? "");
}

/** A theme is the current one only while the look still carries everything the theme sets. */
function carriedTheme(
  appearance: Appearance | null,
  themes: readonly ThemeOption[],
): string | undefined {
  const key = currentThemeKey(appearance, themes);
  const theme = themes.find((candidate) => candidate.key === key);
  if (appearance === null || theme === undefined) return undefined;
  const same =
    theme.face === appearance.face &&
    theme.corners === appearance.corners &&
    theme.pageTint === appearance.pageTint;
  return same ? key : undefined;
}

function Swatch({ palettes }: { readonly palettes: Appearance["palettes"] }) {
  const [accent, page, ink] = themeSwatch(palettes);
  return (
    <span className="qcms-adrawer__chip" aria-hidden="true">
      <span style={{ backgroundColor: accent }} />
      <span style={{ backgroundColor: page }} />
      <span style={{ backgroundColor: ink }} />
    </span>
  );
}

const THEME_MENU = {
  ...menuClasses("qcms-adrawer__select qcms-adrawer__theme"),
  popover: "qcms-menu qcms-menu--match",
};
/** A menu row needs a key, and the form's own look has none. */
const CUSTOM_ROW = "custom";

/** The Theme row as a menu, so each choice shows its colours. Locked, it is the plain control that says why. */
function ThemePicker({
  id,
  label,
  value,
  options,
  isDisabled,
  describedBy,
  paletteFor,
  onPick,
}: {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly options: readonly { readonly label: string; readonly value: string }[];
  readonly isDisabled: boolean;
  readonly describedBy: string | undefined;
  readonly paletteFor: (value: string) => Appearance["palettes"] | undefined;
  readonly onPick: (value: string) => void;
}) {
  if (isDisabled) {
    return (
      <Picker
        id={id}
        label={label}
        value={value}
        options={options}
        isDisabled
        describedBy={describedBy}
        onPick={onPick}
      />
    );
  }
  const row = (option: { readonly label: string; readonly value: string }): ReactNode => {
    const palettes = paletteFor(option.value);
    return (
      <span className="qcms-adrawer__themerow">
        {palettes === undefined ? (
          <span className="qcms-adrawer__chip" aria-hidden="true" />
        ) : (
          <Swatch palettes={palettes} />
        )}
        <span>{option.label}</span>
      </span>
    );
  };
  const current = options.find((option) => option.value === value);
  return (
    <>
      <span className="sr-only">{label}</span>
      <div id={id} data-testid="qcms-appearance-theme-menu" data-value={value}>
        <Menu
          triggerLabel={`${label}: ${current?.label ?? ""}`}
          trigger={current === undefined ? label : row(current)}
          menuLabel={label}
          classNames={THEME_MENU}
          selectionMode="single"
          disallowEmptySelection
          selectedKeys={[value === "" ? CUSTOM_ROW : value]}
          onAction={(key) => {
            onPick(key === CUSTOM_ROW ? "" : key);
          }}
          items={options.map((option) => ({
            id: option.value === "" ? CUSTOM_ROW : option.value,
            label: row(option),
            textValue: option.label,
          }))}
        />
      </div>
    </>
  );
}

function textSizeHelp(capped: number | null): string {
  const bounds = t("appearance.textSize.bounds", { min: TEXT_SIZE_MIN, max: TEXT_SIZE_MAX });
  if (capped === null) return bounds;
  return `${bounds} ${t("appearance.textSize.cap", { scale: capped, cap: TEXT_SIZE_PRODUCT_CAP })}`;
}

function saveStatus(
  state: SaveAppearanceState | undefined,
  busy: boolean,
): "failed" | "saving" | "saved" | "idle" {
  if (state?.status === "error") return "failed";
  if (busy) return "saving";
  return state?.status === "saved" ? "saved" : "idle";
}

function withBrandName(base: Appearance, value: string): Appearance {
  const next = { ...base, brandName: value };
  if (value.trim() !== "") return next;
  return Object.fromEntries(
    Object.entries(next).filter(([key]) => key !== "brandName"),
  ) as Appearance;
}

function editBase(
  appearance: Appearance | null,
  defaultLook: ThemeOption | undefined,
): Appearance | null {
  if (appearance !== null) return appearance;
  return defaultLook === undefined ? null : appearanceFromTheme(defaultLook, null);
}

/** The way back to the default, which asks first. */
function DrawerFoot({
  canReset,
  onReset,
}: {
  readonly canReset: boolean;
  readonly onReset: () => void;
}) {
  const untilHydrated = useUntilHydrated();
  return (
    <div className="qcms-adrawer__foot">
      <button
        type="button"
        className="qcms-adrawer__reset"
        data-testid="qcms-appearance-reset"
        {...untilHydrated}
        disabled={!canReset}
        onClick={onReset}
      >
        {t("appearance.reset")}
      </button>
    </div>
  );
}

/**
 * A form's appearance beside the live preview: every change renders at once and is kept by Done,
 * which is the draft save. A locked workspace disables the lot, because the save would be refused.
 */
export function AppearanceDrawer({
  appearance,
  defaultLook,
  themes,
  faces,
  locked,
  deriveEnabled,
  dirty,
  autoFocus = true,
  handedOffAddress,
  handedOffThemeName,
  onAddressTaken,
  onThemeNameTaken,
  onDeriveDropped,
  onDerive,
  onPalette,
  onUploadLogo,
  onCreateTheme,
  onPreview,
  onSave,
  onClose,
  previewMode,
  onPreviewMode,
}: {
  readonly appearance: Appearance | null;
  /** The deployment's own look, which an edit made on Default starts from. */
  readonly defaultLook?: ThemeOption | undefined;
  readonly themes: readonly ThemeOption[];
  readonly faces: readonly FaceChoice[];
  readonly locked: boolean;
  /** `QCMS_FLAG_THEME_DERIVE`. With it off the derive route is a 404, so no row offers a fetch. */
  readonly deriveEnabled: boolean;
  /** Whether the preview holds a look the draft has not got. */
  readonly dirty: boolean;
  /** Off where the editor is on screen from the first paint, which must not take the focus. */
  readonly autoFocus?: boolean;
  /** The address a confirmed `theme.derive` card collected, which only the person typed. */
  readonly handedOffAddress: { readonly url: string; readonly nonce: number } | undefined;
  /** The theme name a confirmed `theme.save` card named. */
  readonly handedOffThemeName: { readonly name: string; readonly nonce: number } | undefined;
  /** Each hand-off is acted on once: the holder drops it when the drawer has taken it. */
  readonly onAddressTaken: () => void;
  readonly onThemeNameTaken: () => void;
  /** Dropping a derived look unpublishes it, so no stale colours stay on offer. */
  readonly onDeriveDropped: () => void;
  readonly onDerive: (url: string) => Promise<DeriveThemeState>;
  /** Palettes for colours the person chose, from a swatch, an adjustment or a screenshot. */
  readonly onPalette: (seed: ThemeSeed) => Promise<ThemePaletteState>;
  readonly onUploadLogo?: ((bytesBase64: string) => Promise<UploadLogoState>) | undefined;
  readonly onCreateTheme: (
    name: string,
    look: Appearance,
    sourceHost: string | null,
  ) => Promise<CreateThemeState>;
  readonly onPreview: (next: Appearance | null) => void;
  readonly onSave: (next: Appearance | null) => Promise<SaveAppearanceState>;
  readonly onClose: () => void;
  readonly previewMode?: "light" | "dark" | undefined;
  readonly onPreviewMode?: ((mode: "light" | "dark") => void) | undefined;
}): ReactNode {
  const heading = useRef<HTMLHeadingElement>(null);
  const sizeField = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<SaveAppearanceState | undefined>(undefined);
  const [typed, setTyped] = useState<string | undefined>(undefined);
  const [customSize, setCustomSize] = useState(false);
  const [unsaved, setUnsaved] = useState<{ readonly host: string | null } | undefined>(undefined);
  const [beforeDerive, setBeforeDerive] = useState<Appearance | null>(null);
  const [deriveRound, setDeriveRound] = useState(0);
  const [edited, setEdited] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [round, setRound] = useState(0);
  const save = useRef(onSave);
  const latest = useRef(appearance);
  const inFlight = useRef(false);
  const [pending, startTransition] = useTransition();
  const focusOnMount = useRef(autoFocus);

  useEffect(() => {
    if (focusOnMount.current) heading.current?.focus();
  }, []);

  const themeKey = carriedTheme(appearance, themes);
  const size = appearance?.textSize ?? DEFAULT_TEXT_SIZE;
  const entry: TextSizeEntry =
    typed === undefined ? { status: "ok", px: size } : readTextSize(typed);
  const mark = textSizeMark(size);
  const custom = customSize || mark === "custom";
  const capped = cappedAtScale(size);
  /* Every axis but the theme needs palettes to sit on, so a form on the deployment's look
     offers the theme alone until one is chosen. */
  const noAppearance = appearance === null;
  const noBase = noAppearance && defaultLook === undefined;
  const off = locked || noBase;
  const reason = reasonId(locked, noBase);

  useEffect(() => {
    if (custom && customSize) sizeField.current?.focus();
  }, [custom, customSize]);

  const change = (next: Appearance | null): void => {
    setState(undefined);
    onPreview(next);
  };

  const edit = (patch: Partial<Appearance>): void => {
    const base = editBase(appearance, defaultLook);
    if (base === null) return;
    if (appearance === null) setEdited(true);
    change({ ...base, ...patch });
  };

  const applySize = (px: number): void => {
    setTyped(undefined);
    edit({ textSize: px });
  };

  const reset = (): void => {
    setResetting(false);
    setTyped(undefined);
    setCustomSize(false);
    setUnsaved(undefined);
    setEdited(false);
    setDeriveRound((round) => round + 1);
    onDeriveDropped();
    change(null);
  };

  const ready = entry.status === "ok";
  useEffect(() => {
    save.current = onSave;
    latest.current = appearance;
  });
  /* One save at a time: a change made while one is away is sent when it comes back. */
  useEffect(() => {
    if (!dirty || locked || !ready || inFlight.current) return;
    const sent = appearance;
    const timer = window.setTimeout(() => {
      inFlight.current = true;
      startTransition(async () => {
        const settled = await save.current(sent);
        inFlight.current = false;
        setState(settled);
        if (latest.current !== sent) setRound((value) => value + 1);
      });
    }, 600);
    return () => {
      window.clearTimeout(timer);
    };
  }, [appearance, dirty, locked, ready, round]);

  const footStatus = saveStatus(state, pending || (dirty && ready));

  return (
    <aside
      id={DRAWER_ID}
      className="qcms-adrawer"
      aria-labelledby="qcms-appearance-drawer-heading"
      data-testid="qcms-appearance-drawer"
      data-locked={locked ? "" : undefined}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        onClose();
      }}
    >
      <div className="qcms-adrawer__head">
        <h3
          id="qcms-appearance-drawer-heading"
          ref={heading}
          tabIndex={-1}
          className="qcms-adrawer__heading"
        >
          {t("appearance.drawer.heading")}
        </h3>
        <p
          className="qcms-adrawer__status"
          role="status"
          data-testid="qcms-appearance-status"
          data-state={footStatus}
        >
          {footStatus === "idle" ? "" : t(`appearance.status.${footStatus}`)}
        </p>
      </div>

      <div className="qcms-adrawer__body" tabIndex={0}>
        {locked && (
          <p
            id={LOCK_REASON_ID}
            className="qcms-adrawer__locked"
            data-testid="qcms-appearance-locked"
          >
            {t("appearance.locked")}
          </p>
        )}

        {state?.status === "error" && (
          <div data-testid="qcms-appearance-save-error">
            <Alert variant="error">{state.message}</Alert>
            {state.failures.length > 0 && (
              <ul className="qcms-adrawer__failures">
                {state.failures.map((failure) => (
                  <li key={`${failure.palette}:${failure.foreground}:${failure.background}`}>
                    {contrastFailureSentence(failure)}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className="qcms-adrawer__field">
          <ThemePicker
            paletteFor={(value) => {
              if (value === DEPLOYMENT_THEME) return defaultLook?.palettes;
              if (value === "") return appearance?.palettes;
              return themes.find((candidate) => candidate.key === value)?.palettes;
            }}
            id={THEME_FIELD_ID}
            label={t("appearance.theme")}
            value={themeValue(themeKey, noAppearance, unsaved !== undefined, edited)}
            isDisabled={locked}
            describedBy={describedBy(
              unsaved === undefined ? undefined : UNSAVED_ID,
              locked ? LOCK_REASON_ID : undefined,
            )}
            options={themeChoices(themes, themeKey, noAppearance, unsaved !== undefined, edited)}
            onPick={(next) => {
              if (next === "") return;
              setEdited(false);
              if (next === DEPLOYMENT_THEME) {
                setUnsaved(undefined);
                change(null);
                return;
              }
              const theme = themes.find((candidate) => candidate.key === next);
              if (theme === undefined) return;
              setUnsaved(undefined);
              change(appearanceFromTheme(theme, appearance));
            }}
          />
          {unsaved !== undefined && (
            <p className="qcms-adrawer__hint" id={UNSAVED_ID} data-testid="qcms-appearance-unsaved">
              {t("appearance.derive.notSaved.hint")}
            </p>
          )}
          {noBase && !locked && (
            <p
              className="qcms-adrawer__hint"
              id={NO_THEME_REASON_ID}
              data-testid="qcms-appearance-no-theme"
            >
              {t("appearance.theme.deployment.hint")}
            </p>
          )}
        </div>
        {(appearance !== null || defaultLook !== undefined) && (
          <div className="qcms-adrawer__field">
            <label className="qcms-adrawer__label" htmlFor={BRAND_FIELD_ID}>
              {t("appearance.brandName")}
            </label>
            <input
              id={BRAND_FIELD_ID}
              type="text"
              className="qcms-adrawer__name"
              data-testid="qcms-appearance-brand-name"
              maxLength={60}
              disabled={off}
              placeholder={t("appearance.brandName.placeholder")}
              {...(reason === undefined ? {} : { "aria-describedby": reason })}
              value={appearance?.brandName ?? ""}
              onChange={(event) => {
                const base = editBase(appearance, defaultLook);
                if (base === null) return;
                if (appearance === null) setEdited(true);
                change(withBrandName(base, event.target.value));
              }}
            />
          </div>
        )}

        <div className="qcms-adrawer__field">
          <Picker
            id={FACE_FIELD_ID}
            label={t("appearance.face")}
            value={appearance?.face ?? defaultLook?.face ?? ""}
            isDisabled={off}
            describedBy={reason}
            options={faces.map((face) => ({ label: face.label, value: face.key }))}
            onPick={(next) => {
              edit({ face: next as Appearance["face"] });
            }}
          />
        </div>

        <div className="qcms-adrawer__field">
          <FieldHelp label={t("appearance.textSize")} help={textSizeHelp(capped)}>
            <span className="qcms-adrawer__label" id={SIZE_LABEL_ID}>
              {t("appearance.textSize")}
            </span>
          </FieldHelp>
          <div className="qcms-adrawer__sizerow">
            <div
              className="qcms-segments"
              role="group"
              aria-label={t("appearance.textSize.presets")}
            >
              {TEXT_SIZE_PRESETS.map((preset) => (
                <button
                  key={preset.key}
                  type="button"
                  className="qcms-segment"
                  aria-pressed={!custom && mark === preset.key}
                  disabled={off}
                  {...(reason === undefined ? {} : { "aria-describedby": reason })}
                  onClick={() => {
                    setCustomSize(false);
                    applySize(presetSize(preset.key));
                  }}
                >
                  {t(`appearance.textSize.${preset.key}` as MessageKey)}
                </button>
              ))}
            </div>
            <div id={SIZE_CUSTOM_ID} className="qcms-adrawer__custom">
              {
                <>
                  <div className="qcms-adrawer__number">
                    <button
                      type="button"
                      className="qcms-adrawer__step"
                      aria-label={t("appearance.textSize.decrease")}
                      disabled={off || !canStepTextSize(size, -1)}
                      {...(reason === undefined ? {} : { "aria-describedby": reason })}
                      onClick={() => {
                        applySize(stepTextSize(size, -1));
                      }}
                    >
                      <span aria-hidden="true">&minus;</span>
                    </button>
                    <input
                      ref={sizeField}
                      type="text"
                      inputMode="numeric"
                      className="qcms-adrawer__size"
                      data-testid="qcms-appearance-text-size"
                      aria-labelledby={SIZE_LABEL_ID}
                      aria-invalid={entry.status === "ok" ? undefined : true}
                      aria-describedby={describedBy(
                        entry.status === "ok" ? SIZE_HINT_ID : SIZE_ERROR_ID,
                        reason,
                      )}
                      disabled={off}
                      value={typed ?? String(size)}
                      onChange={(event) => {
                        const raw = event.target.value;
                        setTyped(raw);
                        const read = readTextSize(raw);
                        if (read.status === "ok") applySize(read.px);
                      }}
                      onBlur={() => {
                        setTyped(undefined);
                      }}
                    />
                    <span className="qcms-adrawer__unit">{t("appearance.textSize.unit")}</span>
                    <button
                      type="button"
                      className="qcms-adrawer__step"
                      aria-label={t("appearance.textSize.increase")}
                      disabled={off || !canStepTextSize(size, 1)}
                      {...(reason === undefined ? {} : { "aria-describedby": reason })}
                      onClick={() => {
                        applySize(stepTextSize(size, 1));
                      }}
                    >
                      <span aria-hidden="true">+</span>
                    </button>
                  </div>
                  {entry.status === "ok" ? (
                    <p className="sr-only" id={SIZE_HINT_ID}>
                      {t("appearance.textSize.bounds", { min: TEXT_SIZE_MIN, max: TEXT_SIZE_MAX })}
                    </p>
                  ) : (
                    <p id={SIZE_ERROR_ID} className="qcms-adrawer__error" role="alert">
                      {t(SIZE_ERRORS[entry.status])}
                    </p>
                  )}
                </>
              }
            </div>
          </div>
        </div>

        <Segments
          label={t("appearance.density")}
          values={PREVIEW_DENSITIES}
          labels={DENSITY_LABELS}
          current={appearance?.density ?? DEFAULT_DENSITY}
          isDisabled={off}
          describedBy={reason}
          onPick={(value) => {
            edit({ density: value as Appearance["density"] });
          }}
        />
        <Segments
          label={t("appearance.corners")}
          values={PREVIEW_CORNERS}
          labels={CORNER_LABELS}
          current={appearance?.corners ?? defaultLook?.corners ?? DEFAULT_CORNERS}
          isDisabled={off}
          describedBy={reason}
          onPick={(value) => {
            edit({ corners: value as Appearance["corners"] });
          }}
        />
        <Segments
          label={t("appearance.progress")}
          values={PREVIEW_PROGRESS_MODES}
          labels={PROGRESS_LABELS}
          current={appearance?.progress ?? DEFAULT_PROGRESS}
          isDisabled={off}
          describedBy={reason}
          onPick={(value) => {
            edit({ progress: value as Appearance["progress"] });
          }}
        />

        <AppearanceDerive
          key={deriveRound}
          previewMode={previewMode}
          onPreviewMode={onPreviewMode}
          locked={locked}
          enabled={deriveEnabled}
          describedBy={locked ? LOCK_REASON_ID : undefined}
          faces={faces}
          handedOff={handedOffAddress}
          handedOffName={handedOffThemeName}
          onTaken={onAddressTaken}
          onNameTaken={onThemeNameTaken}
          canSave={appearance !== null}
          current={editBase(appearance, defaultLook)}
          onDerive={onDerive}
          onPalette={onPalette}
          onUploadLogo={onUploadLogo}
          onCreateTheme={(name) =>
            appearance === null
              ? Promise.resolve<CreateThemeState>({
                  status: "error",
                  code: "INVALID_THEME",
                  message: t("themes.error.invalid"),
                })
              : onCreateTheme(name, appearance, unsaved?.host ?? null)
          }
          onApply={(derived: DerivedTheme, host) => {
            setBeforeDerive(appearance);
            setUnsaved({ host });
            change(appearanceFromDerived(derived, appearance));
          }}
          onRefine={(derived: DerivedTheme) => {
            change(appearanceFromDerived(derived, appearance));
          }}
          onDiscard={() => {
            setUnsaved(undefined);
            change(beforeDerive);
            onDeriveDropped();
          }}
          onSaved={() => {
            setUnsaved(undefined);
          }}
        />
      </div>

      <DrawerFoot
        canReset={!locked && appearance !== null}
        onReset={() => {
          setResetting(true);
        }}
      />
      {resetting && (
        <Dialog
          isOpen
          role="alertdialog"
          title={t("appearance.reset.title")}
          description={t("appearance.reset.body")}
          onOpenChange={(open) => {
            if (!open) setResetting(false);
          }}
        >
          <div className="qcms-adrawer__actions">
            <button
              type="button"
              className="qcms-adrawer__reset qcms-adrawer__done"
              data-testid="qcms-appearance-reset-confirm"
              onClick={reset}
            >
              {t("appearance.reset.confirm")}
            </button>
            <button
              type="button"
              className="qcms-adrawer__reset"
              data-testid="qcms-appearance-reset-cancel"
              onClick={() => {
                setResetting(false);
              }}
            >
              {t("appearance.reset.cancel")}
            </button>
          </div>
        </Dialog>
      )}
    </aside>
  );
}

/** What a disabled control points at: the lock, else the sentence saying a theme comes first. */
function reasonId(locked: boolean, noAppearance: boolean): string | undefined {
  if (locked) return LOCK_REASON_ID;
  return noAppearance ? NO_THEME_REASON_ID : undefined;
}

function describedBy(...ids: readonly (string | undefined)[]): string | undefined {
  const named = ids.filter((id) => id !== undefined);
  return named.length === 0 ? undefined : named.join(" ");
}
