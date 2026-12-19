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

import { Alert } from "@/components/kit";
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
} from "@/lib/forms/builder-state";
import type { ImagePalette } from "@/lib/forms/image-palette";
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
  const sentence = t("appearance.derive.correction", {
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

function Row({
  label,
  value,
  color,
}: {
  readonly label: string;
  readonly value: string;
  readonly color?: boolean;
}): ReactNode {
  return (
    <div className="qcms-aderive__value">
      <dt>{label}</dt>
      <dd>{color === true ? <ColorValue color={value} /> : value}</dd>
    </div>
  );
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

/** What the site gave, which is everything that is kept of it besides the logo. */
function FoundValues({
  derived,
  faces,
}: {
  readonly derived: DerivedTheme;
  readonly faces: readonly FaceChoice[];
}): ReactNode {
  const [accent, page, ink] = themeSwatch(derived.palettes);
  return (
    <dl className="qcms-aderive__values" data-testid="qcms-appearance-derive-values">
      <div className="qcms-aderive__colours">
        <Row label={t("appearance.derive.row.accent")} value={accent} color />
        <Row label={t("appearance.derive.row.page")} value={page} color />
        <Row label={t("appearance.derive.row.ink")} value={ink} color />
      </div>
      <div className="qcms-aderive__facts">
        <Row label={t("appearance.derive.row.face")} value={faceLabel(faces, derived.face)} />
        <Row
          label={t("appearance.derive.row.tint")}
          value={t(derived.pageTint ? "appearance.derive.on" : "appearance.derive.off")}
        />
        <Row
          label={t("appearance.derive.row.logo")}
          value={t(
            derived.logoKey === null
              ? "appearance.derive.logo.none"
              : "appearance.derive.logo.found",
          )}
        />
      </div>
    </dl>
  );
}

function Corrections({ derived }: { readonly derived: DerivedTheme }): ReactNode {
  if (derived.corrections.length === 0 && derived.tintDropped.length === 0) return null;
  return (
    <div className="qcms-aderive__corrections" data-testid="qcms-appearance-derive-corrections">
      {derived.corrections.length > 0 && (
        <>
          <p>
            {tPlural(
              "appearance.derive.corrections.one",
              "appearance.derive.corrections.other",
              derived.corrections.length,
            )}
          </p>
          <ul>
            {derived.corrections.map((correction) => (
              <li key={`${correction.palette}:${correction.token}:${correction.to}`}>
                <CorrectionSentence correction={correction} />
              </li>
            ))}
          </ul>
        </>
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

/**
 * The drawer's "From your website": an address, or a screenshot the browser reads, the look it
 * gave with the accents and faces it offered, and the choice to keep that look as a workspace
 * theme. Every fetch is the API's, behind SEC-18; the screenshot never leaves the page.
 */
export function AppearanceDerive(props: AppearanceDeriveProps): ReactNode {
  const { locked, enabled, describedBy, faces, handedOff, handedOffName } = props;
  const { onDerive, onPalette, onApply, onRefine, onTaken, onNameTaken } = props;
  const names = useId();
  const [typed, setTyped] = useState("");
  const [state, setState] = useState<DeriveThemeState | undefined>(undefined);
  const [shown, setShown] = useState<DerivedTheme | undefined>(undefined);
  const [offered, setOffered] = useState<Offered | undefined>(undefined);
  const [chosen, setChosen] = useState<Chosen | undefined>(undefined);
  const [adjusting, setAdjusting] = useState(false);
  const [saving, setSaving] = useState<CreateThemeState | undefined>(undefined);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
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
    setAdjusting(false);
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
        onApply(next.derived, next.host);
      });
    },
    [onApply, onDerive],
  );

  /** A changed seed, previewed through the kernel; the offer it came from stays as it was. */
  const refine = useCallback(
    (next: Chosen): void => {
      setChosen(next);
      asked.current += 1;
      const ticket = asked.current;
      void (async () => {
        const answered = await onPalette({
          primary: next.primary,
          text: next.text,
          background: next.background,
          face: next.face,
        });
        if (ticket !== asked.current) return;
        if (answered.status !== "derived") {
          setState({ status: "error", code: answered.code, message: answered.message });
          return;
        }
        setShown(answered.derived);
        onRefine(answered.derived);
      })();
    },
    [onPalette, onRefine],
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

  return (
    <section
      className="qcms-adrawer__field qcms-aderive"
      aria-labelledby={HEADING_ID}
      data-testid="qcms-appearance-derive"
    >
      <hr className="qcms-adrawer__rule" />
      <h4 className="qcms-adrawer__label" id={HEADING_ID}>
        {t(enabled ? "appearance.derive.heading" : "appearance.image.headingAlone")}
      </h4>

      {enabled && (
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
            aria-describedby={[URL_HINT_ID, describedBy].filter((id) => id !== undefined).join(" ")}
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

      {/* Offered whether or not the form has a look yet, and whatever the flag says: the
          browser reads the colours and nothing is fetched. */}
      <AppearanceImage
        locked={locked}
        describedBy={describedBy}
        busy={pending}
        alone={!enabled}
        onPalette={fromImage}
      />

      {state?.status === "error" && (
        <div data-testid="qcms-appearance-derive-error">
          <Alert variant="error">{t("appearance.derive.failed", { message: state.message })}</Alert>
        </div>
      )}

      {shown !== undefined && offered !== undefined && chosen !== undefined && (
        <div className="qcms-aderive__result">
          <span className="qcms-adrawer__sublabel">
            {t(offered.fromImage ? "appearance.image.found" : "appearance.derive.found")}
          </span>
          <FoundValues derived={shown} faces={faces} />
          <p className="qcms-adrawer__hint" data-testid="qcms-appearance-derive-face-note">
            {faceSentence(offered, shown.face, faces)}
          </p>
          <AccentChoices
            name={`${names}-accent`}
            candidates={offered.candidates}
            chosen={chosen.primary}
            disabled={locked}
            onPick={(color) => {
              refine({ ...chosen, primary: color });
            }}
          />
          <FaceChoices
            name={`${names}-face`}
            faces={faces}
            candidates={offered.faceCandidates}
            chosen={chosen.face}
            disabled={locked}
            onPick={(face) => {
              refine({ ...chosen, face });
            }}
          />
          <Corrections derived={shown} />

          {adjusting && (
            <div className="qcms-aderive__adjust" data-testid="qcms-appearance-derive-adjusting">
              <ColorField
                label={t("appearance.derive.row.accent")}
                value={chosen.primary}
                disabled={locked}
                testId="qcms-appearance-derive-accent"
                onChange={(color) => {
                  refine({ ...chosen, primary: color });
                }}
              />
              <ColorField
                label={t("appearance.derive.row.page")}
                value={chosen.background}
                disabled={locked}
                testId="qcms-appearance-derive-page"
                onChange={(color) => {
                  refine({ ...chosen, background: color });
                }}
              />
              <ColorField
                label={t("appearance.derive.row.ink")}
                value={chosen.text}
                disabled={locked}
                testId="qcms-appearance-derive-ink"
                onChange={(color) => {
                  refine({ ...chosen, text: color });
                }}
              />
            </div>
          )}

          <div className="qcms-aderive__actions">
            <button
              type="button"
              className="qcms-adrawer__reset"
              data-testid="qcms-appearance-derive-adjust"
              aria-expanded={adjusting}
              onClick={() => {
                setAdjusting(!adjusting);
              }}
            >
              {t(adjusting ? "appearance.derive.adjust.done" : "appearance.derive.adjust")}
            </button>
            <button
              type="button"
              className="qcms-adrawer__reset"
              data-testid="qcms-appearance-derive-cancel"
              onClick={() => {
                clear();
                setNaming(false);
                setName("");
                props.onDiscard();
              }}
            >
              {t("appearance.derive.discard")}
            </button>
          </div>
          <p className="qcms-adrawer__hint">
            {t(offered.fromImage ? "appearance.image.stored" : "appearance.derive.stored")}
          </p>
        </div>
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
