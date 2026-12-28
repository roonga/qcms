"use client";

import {
  Fragment,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";

import type { Appearance } from "@roonga/qcms-core";

import { FieldHelp } from "@/components/help-tip";
import { useAppLocale } from "@/components/locale-context";
import { base64Of, uploadableLogo } from "@/lib/forms/logo-svg";
import { Alert, Dialog } from "@/components/kit";
import {
  themeSwatch,
  type DerivedTheme,
  type FaceChoice,
  type ThemeCorrection,
  type ThemeSeed,
} from "@/lib/forms/appearance-edit";
import type {
  CreateThemeState,
  DeriveThemeState,
  ThemePaletteState,
  UploadLogoState,
} from "@/lib/forms/builder-state";
import type { ImagePalette } from "@/lib/forms/image-palette";
import { LOGO_ACCEPT, LOGO_MAX_LABEL, LOGO_MAX_SIDE, logoSizeRefusal } from "@/lib/forms/logo";
import { useUntilHydrated } from "@/lib/hydrated";
import { t, tPlural, type MessageKey } from "@/lib/i18n/en";

import { AppearanceImage } from "./appearance-image";

const HEADING_ID = "qcms-appearance-derive-heading";
const URL_FIELD_ID = "qcms-appearance-derive-url";
const URL_HINT_ID = "qcms-appearance-derive-hint";
const NAME_FIELD_ID = "qcms-appearance-theme-name";

const MODE_LABELS: Readonly<Record<string, MessageKey>> = {
  light: "appearance.mode.light",
  dark: "appearance.mode.dark",
  lightHighContrast: "appearance.mode.lightHighContrast",
  darkHighContrast: "appearance.mode.darkHighContrast",
};

const ROLE_LABELS: Readonly<Record<string, MessageKey>> = {
  primary: "appearance.derive.role.primary",
  secondary: "appearance.derive.role.secondary",
  danger: "appearance.derive.role.danger",
  background: "appearance.derive.role.background",
  text: "appearance.derive.role.text",
  "text-muted": "appearance.derive.role.text-muted",
  "border-strong": "appearance.derive.role.border-strong",
  "focus-ring": "appearance.derive.role.focus-ring",
  "danger-fg": "appearance.derive.role.danger-fg",
  "info-fg": "appearance.derive.role.info-fg",
  "success-fg": "appearance.derive.role.success-fg",
  "warning-fg": "appearance.derive.role.warning-fg",
};

const HEX = /^#[0-9a-f]{6}$/iu;

const SYSTEM_FACE = "system";

/** Only an https address is offered to the route, which refuses anything else anyway. */
export function isDerivableAddress(value: string): boolean {
  const typed = value.trim();
  if (!typed.toLowerCase().startsWith("https://")) return false;
  try {
    return new URL(typed).hostname !== "";
  } catch {
    return false;
  }
}

const FROM_MARK = "[[from]]";
const TO_MARK = "[[to]]";

/** The hex text carries the value; the chip beside it is decoration for sighted readers. */
function ColorSwatch({ color }: { readonly color: string }): ReactNode {
  return (
    <span
      className="qcms-aderive__swatch"
      aria-hidden="true"
      data-testid="qcms-appearance-derive-swatch"
      style={{ backgroundColor: color }}
    />
  );
}

function ColorValue({ color }: { readonly color: string }): ReactNode {
  return (
    <>
      <ColorSwatch color={color} />
      {color}
    </>
  );
}

function CorrectionSentence({ correction }: { readonly correction: ThemeCorrection }): ReactNode {
  const key = MODE_LABELS[correction.palette];
  const role = ROLE_LABELS[correction.token];
  const sentence = t("appearance.derive.correction", {
    role: role === undefined ? correction.token : t(role),
    from: FROM_MARK,
    to: TO_MARK,
    mode: key === undefined ? correction.palette : t(key),
  });
  return sentence.split(/(\[\[from\]\]|\[\[to\]\])/).map((part, index) => {
    if (part === FROM_MARK) return <ColorValue key={index} color={correction.from} />;
    if (part === TO_MARK) return <ColorValue key={index} color={correction.to} />;
    return <Fragment key={index}>{part}</Fragment>;
  });
}

function faceLabel(faces: readonly FaceChoice[], key: string): string {
  return faces.find((face) => face.key === key)?.label ?? key;
}

/** System is the device's own face, so it is the one row that names no family. */
function faceStyle(
  faces: readonly FaceChoice[],
  key: string,
): { readonly fontFamily: string } | undefined {
  if (key === SYSTEM_FACE) return undefined;
  return { fontFamily: `"${faceLabel(faces, key)}", sans-serif` };
}

function Corrections({
  derived,
  mode,
}: {
  readonly derived: DerivedTheme;
  readonly mode: "light" | "dark";
}): ReactNode {
  const moved = derived.corrections.filter((correction) => correction.palette.startsWith(mode));
  if (moved.length === 0 && derived.tintDropped.length === 0) return null;
  return (
    <div className="qcms-aderive__corrections" data-testid="qcms-appearance-derive-corrections">
      {moved.length > 0 && (
        <details>
          <summary>
            {tPlural(
              "appearance.derive.corrections.one",
              "appearance.derive.corrections.other",
              moved.length,
            )}
          </summary>
          <ul>
            {moved.map((correction) => (
              <li key={`${correction.palette}:${correction.token}:${correction.to}`}>
                <CorrectionSentence correction={correction} />
              </li>
            ))}
          </ul>
        </details>
      )}
      {derived.tintDropped.length > 0 && <p>{t("appearance.derive.tintDropped")}</p>}
    </div>
  );
}

/** The accents on offer, as swatches, with the one in the preview checked. */
function AccentChoices({
  name,
  candidates,
  chosen,
  disabled,
  onPick,
}: {
  readonly name: string;
  readonly candidates: readonly string[];
  readonly chosen: string;
  readonly disabled: boolean;
  readonly onPick: (color: string) => void;
}): ReactNode {
  if (candidates.length < 2) return null;
  return (
    <fieldset className="qcms-aderive__choices" data-testid="qcms-appearance-derive-candidates">
      <legend className="qcms-adrawer__label">{t("appearance.derive.candidates")}</legend>
      {candidates.map((color) => (
        <label key={color} className="qcms-aderive__choice">
          <input
            type="radio"
            name={name}
            value={color}
            checked={color.toLowerCase() === chosen.toLowerCase()}
            disabled={disabled}
            onChange={() => {
              onPick(color);
            }}
          />
          <ColorSwatch color={color} />
          <span>{color}</span>
        </label>
      ))}
    </fieldset>
  );
}

/** The faces nearest the one the site named, each row set in its own face. */
function FaceChoices({
  name,
  faces,
  candidates,
  chosen,
  disabled,
  onPick,
}: {
  readonly name: string;
  readonly faces: readonly FaceChoice[];
  readonly candidates: readonly string[];
  readonly chosen: string;
  readonly disabled: boolean;
  readonly onPick: (face: string) => void;
}): ReactNode {
  if (candidates.length < 2) return null;
  return (
    <fieldset className="qcms-aderive__choices" data-testid="qcms-appearance-derive-faces">
      <legend className="qcms-adrawer__label">{t("appearance.derive.faceCandidates")}</legend>
      {candidates.map((key) => (
        <label key={key} className="qcms-aderive__choice">
          <input
            type="radio"
            name={name}
            value={key}
            checked={key === chosen}
            disabled={disabled}
            onChange={() => {
              onPick(key);
            }}
          />
          {/* The family itself, not the portal's scoped font class: the theme scope
              attribute belongs to the preview island alone. */}
          <span className="qcms-aderive__facesample" style={faceStyle(faces, key)}>
            {faceLabel(faces, key)}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

/** One colour, on a picker and as hex, both carrying the same value. */
function ColorField({
  label,
  value,
  disabled,
  testId,
  onChange,
}: {
  readonly label: string;
  readonly value: string;
  readonly disabled: boolean;
  readonly testId: string;
  readonly onChange: (color: string) => void;
}): ReactNode {
  const id = useId();
  const [typed, setTyped] = useState<string | undefined>(undefined);
  const shown = typed ?? value;
  return (
    <div className="qcms-aderive__colour">
      <label className="qcms-adrawer__label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        type="color"
        className="qcms-aderive__picker"
        data-testid={`${testId}-picker`}
        value={value.toLowerCase()}
        disabled={disabled}
        onChange={(event) => {
          setTyped(undefined);
          onChange(event.target.value.toLowerCase());
        }}
      />
      <input
        type="text"
        inputMode="text"
        className="qcms-aderive__hex"
        data-testid={`${testId}-hex`}
        aria-label={t("appearance.derive.hexOf", { role: label })}
        aria-invalid={HEX.test(shown) ? undefined : true}
        value={shown}
        disabled={disabled}
        onChange={(event) => {
          const raw = event.target.value.trim();
          setTyped(raw);
          if (HEX.test(raw)) onChange(raw.toLowerCase());
        }}
        onBlur={() => {
          setTyped(undefined);
        }}
      />
    </div>
  );
}

/** What the drawer is showing and what was chosen to get there, before anything is saved. */
interface Offered {
  readonly candidates: readonly string[];
  readonly faceCandidates: readonly string[];
  readonly siteFont: string | null;
  readonly faceMatch: string;
  /** The face the site itself led to, so a face chosen since is not reported as the site's. */
  readonly face: string;
  /** A screenshot the browser read, rather than a page the API fetched. */
  readonly fromImage: boolean;
}

interface Chosen {
  readonly primary: string;
  readonly background: string;
  readonly text: string;
  readonly face: string;
}

/** Colours the Dark tab holds over what Light settles; an absent one follows the kernel. */
interface DarkOverride {
  readonly primary?: string | undefined;
  readonly background?: string | undefined;
  readonly text?: string | undefined;
}

type SeedColor = "primary" | "background" | "text";

/** Whose logo the look carries: the one the derive stored, one the author uploaded, or none. */
type LogoChoice = "site" | "own" | "none";

/** Light's two palettes from one answer and Dark's two from another, each with its own report. */
function mergeModes(light: DerivedTheme, dark: DerivedTheme): DerivedTheme {
  const isDark = (kind: string): boolean => kind.startsWith("dark");
  return {
    ...light,
    palettes: {
      ...light.palettes,
      dark: dark.palettes.dark,
      darkHighContrast: dark.palettes.darkHighContrast,
    },
    corrections: [
      ...light.corrections.filter((moved) => !isDark(moved.palette)),
      ...dark.corrections.filter((moved) => isDark(moved.palette)),
    ],
    tintDropped: [
      ...light.tintDropped.filter((kind) => !isDark(kind)),
      ...dark.tintDropped.filter(isDark),
    ],
  };
}

/* The kernel mixes the accent into the page by these amounts, so a tinted look gives its
   plain page back by the reverse; sending the tinted page again would tint it twice. */
const TINT_AMOUNT = { light: 0.08, dark: 0.12 } as const;

function untinted(page: string, accent: string, amount: number): string {
  const channel = (hex: string, at: number): number => Number.parseInt(hex.slice(at, at + 2), 16);
  return `#${[1, 3, 5]
    .map((at) => {
      const plain = Math.round((channel(page, at) - channel(accent, at) * amount) / (1 - amount));
      return Math.min(255, Math.max(0, plain)).toString(16).padStart(2, "0");
    })
    .join("")}`;
}

function chosenFrom(derived: DerivedTheme, primary?: string): Chosen {
  const [accent, page, ink] = themeSwatch(derived.palettes);
  return {
    primary: (primary ?? derived.candidates[0] ?? accent).toLowerCase(),
    background: page.toLowerCase(),
    text: ink.toLowerCase(),
    face: derived.face,
  };
}

function offeredFrom(derived: DerivedTheme, candidates?: readonly string[]): Offered {
  return {
    candidates: candidates ?? derived.candidates,
    faceCandidates: derived.faceCandidates,
    siteFont: derived.siteFont,
    faceMatch: derived.faceMatch,
    face: derived.face,
    fromImage: candidates !== undefined,
  };
}

export interface AppearanceDeriveProps {
  /** Which side of the look the preview is showing, and the way to see the other. */
  readonly previewMode?: "light" | "dark" | undefined;
  readonly onPreviewMode?: ((mode: "light" | "dark") => void) | undefined;
  readonly locked: boolean;
  /** `QCMS_FLAG_THEME_DERIVE`: off leaves the address row out and keeps the screenshot. */
  readonly enabled: boolean;
  /** The lock sentence's id, which every disabled control here points at. */
  readonly describedBy: string | undefined;
  readonly faces: readonly FaceChoice[];
  /** An address the assistant's card collected and the person confirmed, derived on arrival. */
  readonly handedOff: { readonly url: string; readonly nonce: number } | undefined;
  /** A theme name a confirmed `theme.save` card collected, which opens the save with it. */
  readonly handedOffName: { readonly name: string; readonly nonce: number } | undefined;
  /** Each hand-off is acted on once; the holder drops it when this says it was taken. */
  readonly onTaken: () => void;
  readonly onNameTaken: () => void;
  /** No look to keep: a form on the deployment default offers the derive alone. */
  readonly canSave: boolean;
  readonly onDerive: (url: string) => Promise<DeriveThemeState>;
  /** Palettes for colours chosen here: a candidate, an adjustment, or a screenshot's own. */
  readonly onPalette: (seed: ThemeSeed) => Promise<ThemePaletteState>;
  /** The look the drawer shows now, which the editor opens on outside an import. */
  readonly current?: Appearance | null | undefined;
  /** Stores an image the person picked, and answers the key the look then names. */
  readonly onUploadLogo?: ((bytesBase64: string) => Promise<UploadLogoState>) | undefined;
  readonly onCreateTheme: (name: string) => Promise<CreateThemeState>;
  /** Applies a look to the drawer, live, and marks it unsaved. */
  readonly onApply: (derived: DerivedTheme, host: string | null) => void;
  /** Applies a changed look over the one already on offer, keeping where it came from. */
  readonly onRefine: (derived: DerivedTheme) => void;
  /** Drops the derived look and restores what the drawer was showing before it. */
  readonly onDiscard: () => void;
  /** The look is a workspace theme now, so the Theme row stops saying Not saved. */
  readonly onSaved: (name: string) => void;
}

/** The look the drawer is showing, kept under a name. Also where a confirmed save card lands. */
function KeepAsTheme({
  locked,
  describedBy,
  pending,
  naming,
  name,
  saving,
  onName,
  onOpen,
  onCancel,
  onSave,
}: {
  readonly locked: boolean;
  readonly describedBy: string | undefined;
  readonly pending: boolean;
  readonly naming: boolean;
  readonly name: string;
  readonly saving: CreateThemeState | undefined;
  readonly onName: (value: string) => void;
  readonly onOpen: () => void;
  readonly onCancel: () => void;
  readonly onSave: () => void;
}): ReactNode {
  const untilHydrated = useUntilHydrated();
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (naming) field.current?.focus();
  }, [naming]);

  if (saving?.status === "created") {
    return (
      <Alert variant="success">{t("appearance.themeSave.saved", { name: saving.name })}</Alert>
    );
  }
  return (
    <div className="qcms-aderive__keep">
      {saving?.status === "error" && (
        <div data-testid="qcms-appearance-theme-save-error">
          <Alert variant="error">
            {t("appearance.themeSave.failed", { message: saving.message })}
          </Alert>
        </div>
      )}
      {naming && (
        <>
          <label className="qcms-adrawer__label" htmlFor={NAME_FIELD_ID}>
            {t("appearance.themeSave.label")}
          </label>
          <input
            ref={field}
            id={NAME_FIELD_ID}
            type="text"
            className="qcms-adrawer__name"
            data-testid="qcms-appearance-theme-name"
            disabled={locked}
            {...(describedBy === undefined ? {} : { "aria-describedby": describedBy })}
            value={name}
            onChange={(event) => {
              onName(event.target.value);
            }}
          />
        </>
      )}
      <div className="qcms-aderive__actions">
        <button
          type="button"
          className="qcms-adrawer__done"
          data-testid="qcms-appearance-theme-save"
          {...untilHydrated}
          disabled={locked || pending || (naming && name.trim() === "")}
          {...(describedBy === undefined ? {} : { "aria-describedby": describedBy })}
          onClick={naming ? onSave : onOpen}
        >
          {t(saveLabel(pending, naming))}
        </button>
        {naming && (
          <button
            type="button"
            className="qcms-adrawer__reset"
            data-testid="qcms-appearance-theme-cancel"
            onClick={onCancel}
          >
            {t("appearance.themeSave.cancel")}
          </button>
        )}
      </div>
    </div>
  );
}

function saveLabel(pending: boolean, naming: boolean): MessageKey {
  if (!naming) return "appearance.themeSave";
  return pending ? "appearance.themeSave.saving" : "appearance.themeSave.save";
}

/** The sentence beside the face: what the site asked for and what it was matched to. */
function faceSentence(offered: Offered, face: string, faces: readonly FaceChoice[]): string {
  const matched = faceLabel(faces, face);
  if (offered.siteFont === null || face !== offered.face) {
    return t("appearance.derive.face.chosen", { face: matched });
  }
  if (offered.faceMatch === "exact") {
    return t("appearance.derive.face.exact", { site: offered.siteFont, face: matched });
  }
  return t("appearance.derive.face.nearest", { site: offered.siteFont, face: matched });
}

function logoKeyFor(choice: LogoChoice, site: string | null, own: string | null): string | null {
  if (choice === "site") return site;
  return choice === "own" ? own : null;
}

function dialogTitleKey(editing: boolean, reviewing: boolean): MessageKey {
  if (editing) return "appearance.edit.title";
  return reviewing ? "appearance.import.review" : "appearance.import.title";
}

function logoStateKey(choice: LogoChoice, editing: boolean): MessageKey {
  if (choice === "none") return "appearance.import.logo.none";
  if (choice === "own") return "appearance.import.logo.own";
  return editing ? "appearance.import.logo.current" : "appearance.import.logo.site";
}

function logoUploadKey(uploading: boolean, choice: LogoChoice): MessageKey {
  if (uploading) return "appearance.import.logo.uploading";
  return choice === "none" ? "appearance.import.logo.upload" : "appearance.import.logo.replace";
}

/**
 * The drawer's "From your website": an address, or a screenshot the browser reads, the look it
 * gave with the accents and faces it offered, and the choice to keep that look as a workspace
 * theme. Every fetch is the API's, behind SEC-18; the screenshot never leaves the page.
 */
export function AppearanceDerive(props: AppearanceDeriveProps): ReactNode {
  const { locked, enabled, describedBy, faces, handedOff, handedOffName } = props;
  const { onDerive, onPalette, onApply, onRefine, onTaken, onNameTaken } = props;
  const names = useId();
  const locale = useAppLocale();
  const untilHydrated = useUntilHydrated();
  const [typed, setTyped] = useState("");
  const [state, setState] = useState<DeriveThemeState | undefined>(undefined);
  const [shown, setShown] = useState<DerivedTheme | undefined>(undefined);
  const [offered, setOffered] = useState<Offered | undefined>(undefined);
  const [chosen, setChosen] = useState<Chosen | undefined>(undefined);
  const [darkOver, setDarkOver] = useState<DarkOverride>({});
  /* Editing the look the form has, as opposed to reviewing one just imported. */
  const [editing, setEditing] = useState(false);
  const before = useRef<DerivedTheme | undefined>(undefined);
  const tint = useRef(false);
  /* The palette route answers no logo, so the one a derive stored is held here and put
     back on every refined look unless the author left it out. */
  const [siteLogo, setSiteLogo] = useState<string | null>(null);
  const [ownLogo, setOwnLogo] = useState<string | null>(null);
  const [logoChoice, setLogoChoice] = useState<LogoChoice>("none");
  const [logoError, setLogoError] = useState<string | undefined>(undefined);
  const [uploading, startUpload] = useTransition();
  const logoPicker = useRef<HTMLInputElement>(null);
  const logoKey = logoKeyFor(logoChoice, siteLogo, ownLogo);
  const [saving, setSaving] = useState<CreateThemeState | undefined>(undefined);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [importing, setImporting] = useState(false);
  const [pending, startTransition] = useTransition();
  // A held hand-off is taken once, by nonce, however often its props arrive again.
  const taken = useRef<{ derive?: number; save?: number }>({});
  /* Adjusting a colour asks for palettes on every change, so the controls stay live and a
     late answer to an earlier value is dropped rather than shown. */
  const asked = useRef(0);

  const clear = useCallback((): void => {
    setState(undefined);
    setShown(undefined);
    setOffered(undefined);
    setChosen(undefined);
    tint.current = false;
    setEditing(false);
    setDarkOver({});
    setSiteLogo(null);
    setOwnLogo(null);
    setLogoChoice("none");
    setLogoError(undefined);
  }, []);

  const derive = useCallback(
    (url: string): void => {
      setSaving(undefined);
      setNaming(false);
      startTransition(async () => {
        const next = await onDerive(url);
        setState(next);
        if (next.status !== "derived") return;
        setShown(next.derived);
        setOffered(offeredFrom(next.derived));
        setChosen(chosenFrom(next.derived));
        setDarkOver({});
        tint.current = next.derived.pageTint;
        setSiteLogo(next.derived.logoKey);
        setOwnLogo(null);
        setLogoChoice(next.derived.logoKey === null ? "none" : "site");
        onApply(next.derived, next.host);
      });
    },
    [onApply, onDerive],
  );

  /** Changed seeds, previewed through the kernel; the offer they came from stays as it was. */
  const refine = useCallback(
    (next: Chosen, over: DarkOverride): void => {
      setChosen(next);
      setDarkOver(over);
      asked.current += 1;
      const ticket = asked.current;
      const split =
        over.primary !== undefined || over.background !== undefined || over.text !== undefined;
      void (async () => {
        const [light, dark] = await Promise.all([
          onPalette({
            primary: next.primary,
            text: next.text,
            background: next.background,
            face: next.face,
            pageTint: tint.current,
          }),
          split
            ? onPalette({
                primary: over.primary ?? next.primary,
                ...(over.text === undefined ? {} : { text: over.text }),
                ...(over.background === undefined ? {} : { background: over.background }),
                face: next.face,
                pageTint: tint.current,
              })
            : undefined,
        ]);
        if (ticket !== asked.current) return;
        if (light.status !== "derived") {
          setState({ status: "error", code: light.code, message: light.message });
          return;
        }
        if (dark !== undefined && dark.status !== "derived") {
          setState({ status: "error", code: dark.code, message: dark.message });
          return;
        }
        const colours =
          dark === undefined ? light.derived : mergeModes(light.derived, dark.derived);
        /* A light background on the Dark tab, or a dark one on Light, is left out by the
           kernel without a report, so the field goes back to what the mode shows. */
        const unused = (
          kind: "light" | "dark",
          token: SeedColor,
          sent: string | undefined,
        ): boolean =>
          sent !== undefined &&
          !(tint.current && token === "background") &&
          colours.palettes[kind][token].toLowerCase() !== sent.toLowerCase() &&
          !colours.corrections.some((moved) => moved.palette === kind && moved.token === token);
        setChosen({
          ...next,
          background: unused("light", "background", next.background)
            ? colours.palettes.light.background
            : next.background,
          text: unused("light", "text", next.text) ? colours.palettes.light.text : next.text,
        });
        setDarkOver({
          primary: over.primary,
          background: unused("dark", "background", over.background) ? undefined : over.background,
          text: unused("dark", "text", over.text) ? undefined : over.text,
        });
        const merged = { ...colours, logoKey };
        setShown(merged);
        onRefine(merged);
      })();
    },
    [logoKey, onPalette, onRefine],
  );

  /** The colours the browser read from a screenshot, which start a look of their own. */
  const fromImage = useCallback(
    (palette: ImagePalette): void => {
      const primary = palette.candidates[0];
      if (primary === undefined) return;
      setSaving(undefined);
      setNaming(false);
      asked.current += 1;
      startTransition(async () => {
        const answered = await onPalette({
          primary,
          ...(palette.text === undefined ? {} : { text: palette.text }),
          ...(palette.background === undefined ? {} : { background: palette.background }),
        });
        if (answered.status !== "derived") {
          setState({ status: "error", code: answered.code, message: answered.message });
          return;
        }
        setState(undefined);
        setShown(answered.derived);
        setOffered(offeredFrom(answered.derived, palette.candidates));
        setChosen(chosenFrom(answered.derived, primary));
        setDarkOver({});
        setSiteLogo(null);
        setOwnLogo(null);
        setLogoChoice("none");
        onApply(answered.derived, null);
      });
    },
    [onApply, onPalette],
  );

  useEffect(() => {
    if (handedOff === undefined || taken.current.derive === handedOff.nonce) return;
    taken.current.derive = handedOff.nonce;
    onTaken();
    if (locked || !enabled) return;
    setTyped(handedOff.url);
    setImporting(true);
    if (isDerivableAddress(handedOff.url)) derive(handedOff.url);
  }, [derive, enabled, handedOff, locked, onTaken]);

  useEffect(() => {
    if (handedOffName === undefined || taken.current.save === handedOffName.nonce) return;
    taken.current.save = handedOffName.nonce;
    onNameTaken();
    if (locked) return;
    setSaving(undefined);
    setName(handedOffName.name);
    setNaming(true);
  }, [handedOffName, locked, onNameTaken]);

  const ready = isDerivableAddress(typed);
  const reviewing = shown !== undefined && offered !== undefined && chosen !== undefined;
  const mode = props.previewMode ?? "light";
  const editCurrent = (): void => {
    const look = props.current;
    if (look === null || look === undefined) return;
    const { light, dark } = look.palettes;
    const derived: DerivedTheme = {
      palettes: look.palettes,
      face: look.face,
      faceCandidates: [look.face],
      faceMatch: "exact",
      candidates: [],
      pageTint: look.pageTint,
      logoKey: look.logo,
      corrections: [],
      tintDropped: [],
      siteFont: null,
    };
    before.current = derived;
    setState(undefined);
    setSaving(undefined);
    setNaming(false);
    tint.current = look.pageTint;
    const page = (kind: "light" | "dark"): string =>
      look.pageTint
        ? untinted(look.palettes[kind].background, look.palettes[kind].primary, TINT_AMOUNT[kind])
        : look.palettes[kind].background;
    setShown(derived);
    setOffered(offeredFrom(derived));
    setChosen({ ...chosenFrom(derived), background: page("light").toLowerCase() });
    setDarkOver({
      primary:
        dark.primary.toLowerCase() === light.primary.toLowerCase() ? undefined : dark.primary,
      background: page("dark"),
      text: dark.text,
    });
    setSiteLogo(look.logo);
    setOwnLogo(null);
    setLogoChoice(look.logo === null ? "none" : "site");
    setLogoError(undefined);
    setEditing(true);
    setImporting(true);
  };
  const applyLogo = (choice: LogoChoice, own: string | null): void => {
    setLogoChoice(choice);
    if (shown === undefined) return;
    const key = logoKeyFor(choice, siteLogo, own);
    const next = { ...shown, logoKey: key };
    setShown(next);
    onRefine(next);
  };
  const uploadLogo = (file: File): void => {
    const store = props.onUploadLogo;
    if (store === undefined) return;
    setLogoError(undefined);
    const refusal = logoSizeRefusal(file.size);
    if (refusal !== undefined) {
      setLogoError(t(`themes.logo.error.${refusal}`, { limit: LOGO_MAX_LABEL }));
      return;
    }
    startUpload(async () => {
      const image = await uploadableLogo(file);
      if (image === undefined) {
        setLogoError(t("themes.logo.error.svg"));
        return;
      }
      const grown = logoSizeRefusal(image.size);
      if (grown !== undefined) {
        setLogoError(t(`themes.logo.error.${grown}`, { limit: LOGO_MAX_LABEL }));
        return;
      }
      const stored = await store(await base64Of(image));
      if (stored.status !== "stored") {
        setLogoError(stored.message);
        return;
      }
      setOwnLogo(stored.logoKey);
      applyLogo("own", stored.logoKey);
    });
  };
  /** One colour changed on the tab in view: Light's own seed, or Dark's hold over it. */
  const adjust = (base: Chosen, token: SeedColor, color: string): void => {
    if (mode === "dark") refine(base, { ...darkOver, [token]: color });
    else refine({ ...base, [token]: color }, darkOver);
  };

  return (
    <section
      className="qcms-adrawer__field qcms-aderive"
      aria-labelledby={HEADING_ID}
      data-testid="qcms-appearance-derive"
    >
      <h4 className="sr-only" id={HEADING_ID}>
        {t(enabled ? "appearance.derive.heading" : "appearance.image.headingAlone")}
      </h4>

      <hr className="qcms-adrawer__rule" />
      {props.current !== null && props.current !== undefined && (
        <button
          type="button"
          className="qcms-adrawer__derive qcms-adrawer__import"
          data-testid="qcms-appearance-edit-open"
          {...untilHydrated}
          disabled={locked}
          {...(describedBy === undefined ? {} : { "aria-describedby": describedBy })}
          onClick={editCurrent}
        >
          {t("appearance.edit.open")}
        </button>
      )}
      <button
        type="button"
        className="qcms-adrawer__derive qcms-adrawer__import"
        data-testid="qcms-appearance-import-open"
        {...untilHydrated}
        disabled={locked}
        {...(describedBy === undefined ? {} : { "aria-describedby": describedBy })}
        onClick={() => {
          if (editing) clear();
          setImporting(true);
        }}
      >
        {t("appearance.import.open")}
      </button>
      {importing && (
        <Dialog
          isOpen
          title={t(dialogTitleKey(editing, reviewing))}
          onOpenChange={(open) => {
            if (!open) setImporting(false);
          }}
        >
          <div
            className="qcms-aderive qcms-aderive--dialog"
            data-testid="qcms-appearance-import"
            data-step={reviewing ? "review" : "source"}
          >
            {!editing && (
              <p className="qcms-aderive__step" data-testid="qcms-appearance-import-step">
                {t("appearance.import.step", { step: reviewing ? 2 : 1 })}
              </p>
            )}
            {reviewing && props.onPreviewMode !== undefined && (
              <div className="qcms-aderive__mode">
                <div
                  className="qcms-segments"
                  role="group"
                  aria-label={t("appearance.import.mode")}
                  data-testid="qcms-appearance-import-mode"
                >
                  {(["light", "dark"] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      className="qcms-segment"
                      aria-pressed={props.previewMode === mode}
                      onClick={() => {
                        props.onPreviewMode?.(mode);
                      }}
                    >
                      {t(`appearance.import.mode.${mode}`)}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {enabled && !reviewing && (
              <form
                className="qcms-aderive__address"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!locked && !pending && ready) derive(typed.trim());
                }}
              >
                <label className="qcms-adrawer__sublabel" htmlFor={URL_FIELD_ID}>
                  {t("appearance.derive.label")}
                </label>
                <input
                  id={URL_FIELD_ID}
                  type="url"
                  inputMode="url"
                  className="qcms-adrawer__url"
                  data-testid="qcms-appearance-derive-url"
                  placeholder={t("appearance.derive.placeholder")}
                  aria-describedby={[URL_HINT_ID, describedBy]
                    .filter((id) => id !== undefined)
                    .join(" ")}
                  disabled={locked}
                  value={typed}
                  onChange={(event) => {
                    setTyped(event.target.value);
                  }}
                />
                <button
                  type="submit"
                  className="qcms-adrawer__derive"
                  data-testid="qcms-appearance-derive-get"
                  disabled={locked || pending || !ready}
                  {...(describedBy === undefined ? {} : { "aria-describedby": describedBy })}
                >
                  {t(pending ? "appearance.derive.working" : "appearance.derive.get")}
                </button>
                <p className="qcms-adrawer__hint qcms-aderive__address-hint" id={URL_HINT_ID}>
                  {t("appearance.derive.hint")}
                </p>
              </form>
            )}

            {enabled && !reviewing && (
              <p className="qcms-aderive__or" aria-hidden="true">
                {t("appearance.import.or")}
              </p>
            )}
            {/* Offered whether or not the form has a look yet, and whatever the flag says: the
          browser reads the colours and nothing is fetched. */}
            {!reviewing && (
              <AppearanceImage
                locked={locked}
                describedBy={describedBy}
                busy={pending}
                alone={!enabled}
                onPalette={fromImage}
              />
            )}

            {state?.status === "error" && (
              <div data-testid="qcms-appearance-derive-error">
                <Alert variant="error">
                  {t("appearance.derive.failed", { message: state.message })}
                </Alert>
              </div>
            )}

            {shown !== undefined && offered !== undefined && chosen !== undefined && (
              <div className="qcms-aderive__result">
                <span className="qcms-adrawer__sublabel">
                  {t(offered.fromImage ? "appearance.image.found" : "appearance.derive.found")}
                </span>
                <AccentChoices
                  name={`${names}-accent`}
                  candidates={offered.candidates}
                  chosen={mode === "dark" ? (darkOver.primary ?? chosen.primary) : chosen.primary}
                  disabled={locked}
                  onPick={(color) => {
                    adjust(chosen, "primary", color);
                  }}
                />
                <FaceChoices
                  name={`${names}-face`}
                  faces={faces}
                  candidates={offered.faceCandidates}
                  chosen={chosen.face}
                  disabled={locked}
                  onPick={(face) => {
                    refine({ ...chosen, face }, darkOver);
                  }}
                />
                {!editing && (
                  <p className="qcms-adrawer__hint" data-testid="qcms-appearance-derive-face-note">
                    {faceSentence(offered, shown.face, faces)}
                  </p>
                )}
                <hr className="qcms-adrawer__rule" />
                <fieldset
                  className="qcms-aderive__choices qcms-aderive__logo"
                  data-testid="qcms-appearance-derive-logo"
                >
                  <legend className="qcms-adrawer__label">
                    <FieldHelp
                      help={t("appearance.import.logo.help", {
                        limit: LOGO_MAX_LABEL,
                        side: LOGO_MAX_SIDE.toLocaleString(locale),
                      })}
                      label={t("appearance.derive.logo")}
                      helpId={`${names}-logo-help`}
                    >
                      <span>{t("appearance.derive.logo")}</span>
                    </FieldHelp>
                  </legend>
                  {props.onUploadLogo !== undefined && (
                    <input
                      ref={logoPicker}
                      type="file"
                      accept={LOGO_ACCEPT}
                      hidden
                      data-testid="qcms-appearance-derive-logo-file"
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        event.target.value = "";
                        if (file !== undefined) uploadLogo(file);
                      }}
                    />
                  )}
                  <p
                    className="qcms-aderive__logostate"
                    data-testid="qcms-appearance-derive-logo-state"
                  >
                    {t(logoStateKey(logoChoice, editing))}
                  </p>
                  <div className="qcms-aderive__logoactions">
                    {props.onUploadLogo !== undefined && (
                      <button
                        type="button"
                        className="qcms-adrawer__reset"
                        data-testid="qcms-appearance-derive-logo-upload"
                        disabled={locked || uploading}
                        onClick={() => {
                          logoPicker.current?.click();
                        }}
                      >
                        {t(logoUploadKey(uploading, logoChoice))}
                      </button>
                    )}
                    {logoChoice !== "none" && (
                      <button
                        type="button"
                        className="qcms-adrawer__reset"
                        data-testid="qcms-appearance-derive-logo-remove"
                        disabled={locked || uploading}
                        onClick={() => {
                          applyLogo("none", ownLogo);
                        }}
                      >
                        {t("appearance.import.logo.remove")}
                      </button>
                    )}
                    {logoChoice === "none" && (ownLogo ?? siteLogo) !== null && (
                      <button
                        type="button"
                        className="qcms-adrawer__reset"
                        data-testid="qcms-appearance-derive-logo-restore"
                        disabled={locked || uploading}
                        onClick={() => {
                          applyLogo(ownLogo === null ? "site" : "own", ownLogo);
                        }}
                      >
                        {t("appearance.import.logo.restore")}
                      </button>
                    )}
                  </div>
                  {logoError !== undefined && (
                    <p className="qcms-aderive__logoerror" role="alert">
                      {logoError}
                    </p>
                  )}
                </fieldset>
                <Corrections derived={shown} mode={mode} />

                {
                  <div
                    className="qcms-aderive__adjust"
                    data-testid="qcms-appearance-derive-adjusting"
                    data-mode={mode}
                  >
                    <ColorField
                      key={`${mode}-accent`}
                      label={t("appearance.derive.row.accent")}
                      value={
                        mode === "dark" ? (darkOver.primary ?? chosen.primary) : chosen.primary
                      }
                      disabled={locked}
                      testId="qcms-appearance-derive-accent"
                      onChange={(color) => {
                        adjust(chosen, "primary", color);
                      }}
                    />
                    <ColorField
                      key={`${mode}-page`}
                      label={t("appearance.derive.row.page")}
                      value={
                        mode === "dark"
                          ? (darkOver.background ?? shown.palettes.dark.background)
                          : chosen.background
                      }
                      disabled={locked}
                      testId="qcms-appearance-derive-page"
                      onChange={(color) => {
                        adjust(chosen, "background", color);
                      }}
                    />
                    <ColorField
                      key={`${mode}-ink`}
                      label={t("appearance.derive.row.ink")}
                      value={
                        mode === "dark" ? (darkOver.text ?? shown.palettes.dark.text) : chosen.text
                      }
                      disabled={locked}
                      testId="qcms-appearance-derive-ink"
                      onChange={(color) => {
                        adjust(chosen, "text", color);
                      }}
                    />
                  </div>
                }
              </div>
            )}
            {reviewing && (
              <div className="qcms-aderive__actions qcms-aderive__foot">
                <button
                  type="button"
                  className="qcms-adrawer__reset"
                  data-testid="qcms-appearance-derive-cancel"
                  onClick={() => {
                    if (editing) {
                      const original = before.current;
                      clear();
                      if (original !== undefined) onRefine(original);
                      setImporting(false);
                      return;
                    }
                    clear();
                    setNaming(false);
                    setName("");
                    props.onDiscard();
                  }}
                >
                  {t(editing ? "appearance.edit.cancel" : "appearance.import.back")}
                </button>
                <button
                  type="button"
                  className="qcms-adrawer__done"
                  data-testid="qcms-appearance-import-use"
                  onClick={() => {
                    setImporting(false);
                  }}
                >
                  {t(editing ? "appearance.edit.done" : "appearance.import.use")}
                </button>
              </div>
            )}
          </div>
        </Dialog>
      )}

      {props.canSave && (
        <KeepAsTheme
          locked={locked}
          describedBy={describedBy}
          pending={pending}
          naming={naming}
          name={name}
          saving={saving}
          onName={setName}
          onOpen={() => {
            setNaming(true);
          }}
          onCancel={() => {
            setNaming(false);
          }}
          onSave={() => {
            startTransition(async () => {
              const next = await props.onCreateTheme(name.trim());
              setSaving(next);
              if (next.status === "created") props.onSaved(next.name);
            });
          }}
        />
      )}
    </section>
  );
}
