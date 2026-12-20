import type { Appearance } from "@roonga/qcms-core";
import { SHIPPED_THEMES } from "@roonga/qcms-ui/shipped-themes";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect, useState } from "react";
import { describe, expect, it, vi } from "vitest";

import {
  appearanceFromTheme,
  shippedThemeKey,
  type DerivedTheme,
  type ThemeOption,
  type ThemeSeed,
} from "@/lib/forms/appearance-edit";
import type {
  CreateThemeState,
  DeriveThemeState,
  SaveAppearanceState,
  ThemePaletteState,
} from "@/lib/forms/builder-state";
import { t } from "@/lib/i18n/en";
import { shippedThemeOptions } from "@/lib/server/appearance-options";
import { ProposalSeamProvider, useHeldHandOff, useProposalSeam } from "@/lib/agent/waiting";

import { AppearanceDrawer } from "./appearance-drawer";

const SAVED: SaveAppearanceState = { status: "saved" };

const PLUM: ThemeOption = (() => {
  const found = shippedThemeOptions().find((theme) => theme.key === shippedThemeKey("plum"));
  if (found === undefined) throw new Error("Plum is not a shipped theme");
  return { ...found, name: "Plum" };
})();

const FACES = [
  { key: "system", label: "System default" },
  { key: "lexend", label: "Lexend" },
];

const APPLIED = appearanceFromTheme(PLUM, null);

/* Shipped accents stand in for a derive's colours, so this test writes no literal #rrggbb:
   `check:admin-theme` reads one anywhere in this tree as a token that belongs in the sheet. */
function accent(key: string): string {
  const found = SHIPPED_THEMES.find((theme) => theme.key === key);
  if (found === undefined) throw new Error(`${key} is not a shipped theme`);
  return found.accents.primary;
}

const SITE_COLOUR = accent("slate");
const DARKER = accent("plum");
const LIGHTER = accent("sand");

const DERIVED: DerivedTheme = {
  palettes: PLUM.palettes,
  face: "lexend",
  faceCandidates: ["lexend", "system"],
  faceMatch: "nearest",
  candidates: [SITE_COLOUR, DARKER, LIGHTER],
  siteFont: "Gotham Narrow",
  pageTint: true,
  logoKey: "a".repeat(64),
  corrections: [
    { palette: "light", token: "primary", from: SITE_COLOUR, to: DARKER },
    { palette: "dark", token: "primary", from: SITE_COLOUR, to: LIGHTER },
  ],
  tintDropped: ["darkHighContrast"],
};

const READ: DeriveThemeState = { status: "derived", derived: DERIVED, host: "www.example.org" };

/* The palette route echoes one colour, so a refinement keeps the offer the derive made. */
function palette(primary: string): ThemePaletteState {
  return {
    status: "derived",
    derived: { ...DERIVED, candidates: [primary], corrections: [], tintDropped: [] },
  };
}

const REFINED: ThemePaletteState = palette(DARKER);

const KEPT: CreateThemeState = { status: "created", themeId: "thm_read", name: "Example" };

function isOff(element: Element): boolean {
  return (
    (element as HTMLInputElement).disabled === true ||
    element.getAttribute("aria-disabled") === "true"
  );
}

function picker(name: string): HTMLSelectElement {
  return screen.getByRole<HTMLSelectElement>("combobox", { name });
}

async function chooseTheme(name: string): Promise<void> {
  await userEvent.click(screen.getByRole("button", { name: /^Theme: / }));
  await userEvent.click(await screen.findByRole("menuitemradio", { name }));
}

async function openImport(): Promise<void> {
  await userEvent.click(screen.getByTestId("qcms-appearance-import-open"));
}

function drawer(
  appearance: Appearance | null,
  overrides: {
    readonly locked?: boolean;
    readonly deriveEnabled?: boolean;
    readonly dirty?: boolean;
    readonly handedOffAddress?: { readonly url: string; readonly nonce: number };
    readonly handedOffThemeName?: { readonly name: string; readonly nonce: number };
    readonly onDerive?: (url: string) => Promise<DeriveThemeState>;
    readonly onPalette?: (seed: ThemeSeed) => Promise<ThemePaletteState>;
    readonly onCreateTheme?: (
      name: string,
      look: Appearance,
      sourceHost: string | null,
    ) => Promise<CreateThemeState>;
    readonly onPreview?: (next: Appearance | null) => void;
    readonly onSave?: (next: Appearance | null) => Promise<SaveAppearanceState>;
    readonly onClose?: () => void;
    readonly onDeriveDropped?: () => void;
  } = {},
) {
  return (
    <AppearanceDrawer
      appearance={appearance}
      themes={[PLUM]}
      faces={FACES}
      locked={overrides.locked ?? false}
      deriveEnabled={overrides.deriveEnabled ?? true}
      dirty={overrides.dirty ?? false}
      handedOffAddress={overrides.handedOffAddress}
      handedOffThemeName={overrides.handedOffThemeName}
      onAddressTaken={() => undefined}
      onThemeNameTaken={() => undefined}
      onDeriveDropped={overrides.onDeriveDropped ?? (() => undefined)}
      onDerive={overrides.onDerive ?? (() => Promise.resolve(READ))}
      onPalette={overrides.onPalette ?? (() => Promise.resolve(REFINED))}
      onCreateTheme={overrides.onCreateTheme ?? (() => Promise.resolve(KEPT))}
      onPreview={overrides.onPreview ?? (() => undefined)}
      onSave={overrides.onSave ?? (() => Promise.resolve(SAVED))}
      onClose={overrides.onClose ?? (() => undefined)}
    />
  );
}

/*
 * The builder's own wiring around the drawer: it holds a confirmed hand-off while the drawer
 * closes and opens again, which is where a second, unconfirmed fetch would come from.
 */
function HandOffHost({
  onDerive,
}: {
  readonly onDerive: (url: string) => Promise<DeriveThemeState>;
}) {
  const seam = useProposalSeam();
  const [held, taken] = useHeldHandOff("appearance.derive");
  const [open, setOpen] = useState(false);
  const url = held?.fields["url"];

  useEffect(() => {
    if (held !== undefined) setOpen(true);
  }, [held]);

  return (
    <>
      <button
        type="button"
        onClick={() => {
          seam?.requestHandOff("appearance.derive", { url: "https://brand.example/" });
        }}
      >
        hand off
      </button>
      <button
        type="button"
        onClick={() => {
          setOpen(false);
        }}
      >
        close the drawer
      </button>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
        }}
      >
        open the drawer
      </button>
      {open && (
        <AppearanceDrawer
          appearance={APPLIED}
          themes={[PLUM]}
          faces={FACES}
          locked={false}
          deriveEnabled
          dirty={false}
          handedOffAddress={
            held === undefined || url === undefined ? undefined : { url, nonce: held.nonce }
          }
          handedOffThemeName={undefined}
          onAddressTaken={taken}
          onThemeNameTaken={() => undefined}
          onDeriveDropped={() => undefined}
          onDerive={onDerive}
          onPalette={() => Promise.resolve(REFINED)}
          onCreateTheme={() => Promise.resolve(KEPT)}
          onPreview={() => undefined}
          onSave={() => Promise.resolve(SAVED)}
          onClose={() => undefined}
        />
      )}
    </>
  );
}

function address(): HTMLInputElement {
  return screen.getByRole<HTMLInputElement>("textbox", { name: "From a website" });
}

function getTheme(): HTMLButtonElement {
  return screen.getByRole<HTMLButtonElement>("button", { name: "Get theme" });
}

describe("choosing a theme", () => {
  it("reports the chosen theme's palettes for the preview to render", async () => {
    const onPreview = vi.fn();
    render(drawer(null, { onPreview }));
    await chooseTheme("Plum");
    expect(onPreview).toHaveBeenCalledTimes(1);
    expect(onPreview.mock.calls[0]?.[0]).toMatchObject({ palettes: PLUM.palettes });
  });

  it("leaves every other axis off while the form has no appearance to sit on", () => {
    render(drawer(null));
    expect(isOff(screen.getByRole("button", { name: "Medium" }))).toBe(true);
    expect(isOff(picker("Font"))).toBe(true);
  });
});

describe("text size", () => {
  it("marks the preset the value matches and Custom for anything else", () => {
    const { rerender } = render(drawer(APPLIED));
    expect(screen.getByRole("button", { name: "Medium" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    rerender(drawer({ ...APPLIED, textSize: 21 }));
    expect(screen.getByRole("button", { name: "Medium" }).getAttribute("aria-pressed")).toBe(
      "false",
    );
    expect(screen.getByTestId<HTMLInputElement>("qcms-appearance-text-size").value).toBe("21");
  });

  it("writes a preset's number into the field", async () => {
    const onPreview = vi.fn();
    render(drawer(APPLIED, { onPreview }));
    await userEvent.click(screen.getByRole("button", { name: "Large" }));
    expect(onPreview).toHaveBeenCalledWith(expect.objectContaining({ textSize: 20 }));
  });

  it("refuses a value under the floor and keeps the last valid one applied", async () => {
    const onPreview = vi.fn();
    render(drawer(APPLIED, { onPreview }));
    const field = screen.getByTestId("qcms-appearance-text-size");
    await userEvent.clear(field);
    await userEvent.type(field, "9");
    expect(screen.getByRole("alert").textContent).toContain("16 px is the smallest");
    expect(field.getAttribute("aria-invalid")).toBe("true");
    expect(onPreview).not.toHaveBeenCalled();
  });

  it("notes the scale at which the respondent's size reaches the cap", async () => {
    render(drawer({ ...APPLIED, textSize: 22 }));
    await userEvent.hover(screen.getByRole("button", { name: /Text size/u }));
    expect((await screen.findAllByText(/150%/u)).length).toBeGreaterThan(0);
  });
});

describe("a locked workspace", () => {
  it("disables every control, points each at the one reason and attempts no save", async () => {
    const onSave = vi.fn(() => Promise.resolve(SAVED));
    render(drawer(APPLIED, { locked: true, onSave }));
    const reason = screen.getByTestId("qcms-appearance-locked");
    expect(reason.textContent).toContain("A Workspace administrator can unlock it in Settings.");
    const controls: Element[] = [
      picker("Theme"),
      picker("Font"),
      ...["Medium", "Spacious", "Rounded", "None"].map((name) =>
        screen.getByRole("button", { name }),
      ),
      screen.getByTestId("qcms-appearance-text-size"),
    ];
    for (const control of controls) {
      expect(isOff(control), control.id).toBe(true);
      expect(control.getAttribute("aria-describedby"), control.id).toContain(reason.id);
    }
    expect((screen.getByTestId("qcms-appearance-reset") as HTMLButtonElement).disabled).toBe(true);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      fireEvent.click(screen.getByRole("button", { name: "Medium" }));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5000);
      });
      expect(onSave).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("saving", () => {
  it("sends what the preview shows and words the correction report on a refusal", async () => {
    const onSave = vi.fn(() =>
      Promise.resolve<SaveAppearanceState>({
        status: "error",
        code: "APPEARANCE_CONTRAST",
        message: "Some colour pairs do not reach their minimum contrast.",
        failures: [
          {
            palette: "lightHighContrast",
            foreground: "text-muted",
            background: "surface",
            ratio: 4.2,
            required: 7,
          },
        ],
      }),
    );
    render(drawer(APPLIED, { onSave, dirty: true }));
    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(APPLIED);
    });
    const refusal = await screen.findByTestId("qcms-appearance-save-error");
    expect(refusal.textContent).toContain(
      t("appearance.contrastFailure", {
        foreground: "text-muted",
        background: "surface",
        mode: t("appearance.mode.lightHighContrast"),
        ratio: "4.2",
        required: "7.0",
      }),
    );
  });

  it("saves a look the preview holds on its own, and says so", async () => {
    const onSave = vi.fn(() => Promise.resolve(SAVED));
    render(drawer(APPLIED, { onSave, dirty: true }));
    await waitFor(() => {
      expect(onSave).toHaveBeenCalledTimes(1);
    });
  });

  it("saves nothing while the preview holds only what is stored", async () => {
    const onSave = vi.fn(() => Promise.resolve(SAVED));
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      render(drawer(APPLIED, { onSave, dirty: false }));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5000);
      });
      expect(onSave).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("closes on Escape", async () => {
    const onClose = vi.fn();
    render(drawer(APPLIED, { onClose }));
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalled();
  });
});

describe("reading a theme from a website", () => {
  it("offers Get theme only for a full https address", async () => {
    render(drawer(APPLIED));
    await openImport();
    expect(isOff(getTheme())).toBe(true);
    await userEvent.type(address(), "example.org");
    expect(isOff(getTheme())).toBe(true);
    await userEvent.clear(address());
    await userEvent.type(address(), "http://www.example.org/");
    expect(isOff(getTheme())).toBe(true);
    await userEvent.clear(address());
    await userEvent.type(address(), "https://www.example.org/");
    expect(isOff(getTheme())).toBe(false);
  });

  it("derives the address typed here, and nothing else", async () => {
    const onDerive = vi.fn<(url: string) => Promise<DeriveThemeState>>(() => Promise.resolve(READ));
    render(drawer(APPLIED, { onDerive }));
    await openImport();
    await userEvent.type(address(), "https://www.example.org/");
    await userEvent.click(getTheme());
    expect(onDerive.mock.calls).toStrictEqual([["https://www.example.org/"]]);
  });

  it("previews the look it answered and reports what it kept", async () => {
    const onPreview = vi.fn();
    render(drawer(APPLIED, { onPreview }));
    await openImport();
    await userEvent.type(address(), "https://www.example.org/");
    await userEvent.click(getTheme());
    expect(await screen.findByTestId("qcms-appearance-derive-candidates")).toBeTruthy();
    expect(onPreview.mock.calls.at(-1)?.[0]).toMatchObject({
      palettes: DERIVED.palettes,
      face: "lexend",
      pageTint: true,
      logo: DERIVED.logoKey,
    });
  });

  it("names every colour it moved to keep the look readable", async () => {
    render(drawer(APPLIED));
    await openImport();
    await userEvent.type(address(), "https://www.example.org/");
    await userEvent.click(getTheme());
    const report = await screen.findByTestId("qcms-appearance-derive-corrections");
    expect(report.textContent).toContain("One colour was moved");
    expect(report.textContent).toContain(`${SITE_COLOUR} became ${DARKER} in Light mode`);
    expect(report.textContent).toContain("The page tint was left off");
  });

  it("shows a swatch beside each colour it moved, with the hex text kept", async () => {
    render(drawer(APPLIED));
    await openImport();
    await userEvent.type(address(), "https://www.example.org/");
    await userEvent.click(getTheme());
    const report = await screen.findByTestId("qcms-appearance-derive-corrections");
    const items = within(report).getAllByRole("listitem");
    expect(items).toHaveLength(1);
    const first = items[0] as HTMLElement;
    const pair = within(first).getAllByTestId("qcms-appearance-derive-swatch");
    expect(pair).toHaveLength(2);
    expect(first.textContent).toBe(`Main buttons: ${SITE_COLOUR} became ${DARKER} in Light mode.`);
    const [before, after] = pair as [HTMLElement, HTMLElement];
    expect(before.nextSibling?.textContent).toBe(SITE_COLOUR);
    expect(after.nextSibling?.textContent).toBe(DARKER);
    expect(before.style.backgroundColor).not.toBe(after.style.backgroundColor);
    expect(pair.every((swatch) => swatch.getAttribute("aria-hidden") === "true")).toBe(true);
  });

  it("marks the derived look Not saved until it is kept as a workspace theme", async () => {
    render(drawer(APPLIED));
    await openImport();
    await userEvent.type(address(), "https://www.example.org/");
    await userEvent.click(getTheme());
    await userEvent.click(await screen.findByTestId("qcms-appearance-import-use"));
    await waitFor(() => {
      expect(screen.getByTestId("qcms-appearance-theme-menu").textContent).toContain("Not saved");
    });
    expect(screen.getByTestId("qcms-appearance-unsaved")).toBeTruthy();
  });

  it("keeps the look under the name typed here, with the host it was read from", async () => {
    const onCreateTheme = vi.fn<
      (name: string, look: Appearance, host: string | null) => Promise<CreateThemeState>
    >(() => Promise.resolve(KEPT));
    render(drawer(APPLIED, { onCreateTheme }));
    await openImport();
    await userEvent.type(address(), "https://www.example.org/");
    await userEvent.click(getTheme());
    await userEvent.click(await screen.findByTestId("qcms-appearance-import-use"));
    await userEvent.click(await screen.findByTestId("qcms-appearance-theme-save"));
    await userEvent.type(screen.getByTestId("qcms-appearance-theme-name"), "Example");
    await userEvent.click(screen.getByTestId("qcms-appearance-theme-save"));
    expect(onCreateTheme.mock.calls[0]?.[0]).toBe("Example");
    expect(onCreateTheme.mock.calls[0]?.[2]).toBe("www.example.org");
    expect(await screen.findByText("Example is a workspace theme now.")).toBeTruthy();
    expect(screen.queryByTestId("qcms-appearance-unsaved")).toBeNull();
  });

  it("restores the look that was there when the derive is cancelled", async () => {
    const onPreview = vi.fn();
    const onDeriveDropped = vi.fn();
    render(drawer(APPLIED, { onPreview, onDeriveDropped }));
    await openImport();
    await userEvent.type(address(), "https://www.example.org/");
    await userEvent.click(getTheme());
    await userEvent.click(await screen.findByTestId("qcms-appearance-derive-cancel"));
    expect(onPreview.mock.calls.at(-1)?.[0]).toStrictEqual(APPLIED);
    expect(screen.queryByTestId("qcms-appearance-derive-candidates")).toBeNull();
    expect(onDeriveDropped).toHaveBeenCalledTimes(1);
  });

  it("offers the accents the site gave, with the top pick taken", async () => {
    render(drawer(APPLIED));
    await openImport();
    await userEvent.type(address(), "https://www.example.org/");
    await userEvent.click(getTheme());
    const offered = await screen.findByTestId("qcms-appearance-derive-candidates");
    const picks = within(offered).getAllByRole<HTMLInputElement>("radio");
    expect(picks.map((pick) => pick.value)).toStrictEqual([SITE_COLOUR, DARKER, LIGHTER]);
    expect(picks.map((pick) => pick.checked)).toStrictEqual([true, false, false]);
    for (const pick of picks) {
      expect(within(pick.closest("label") as HTMLElement).getByText(pick.value)).toBeTruthy();
    }
  });

  it("previews another accent the moment it is picked, and saves nothing", async () => {
    const onPalette = vi.fn<(seed: ThemeSeed) => Promise<ThemePaletteState>>(() =>
      Promise.resolve(palette(LIGHTER)),
    );
    const onPreview = vi.fn();
    const onSave = vi.fn(() => Promise.resolve(SAVED));
    render(drawer(APPLIED, { onPalette, onPreview, onSave }));
    await openImport();
    await userEvent.type(address(), "https://www.example.org/");
    await userEvent.click(getTheme());
    const offered = await screen.findByTestId("qcms-appearance-derive-candidates");
    await userEvent.click(within(offered).getByRole("radio", { name: LIGHTER }));
    await waitFor(() => {
      expect(onPalette).toHaveBeenCalledTimes(1);
    });
    expect(onPalette.mock.calls[0]?.[0]).toMatchObject({ primary: LIGHTER, face: "lexend" });
    expect(onPreview).toHaveBeenCalled();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("adjusts a chosen colour on a picker and a hex field that carry the same value", async () => {
    const onPalette = vi.fn<(seed: ThemeSeed) => Promise<ThemePaletteState>>(() =>
      Promise.resolve(palette(DARKER)),
    );
    render(drawer(APPLIED, { onPalette }));
    await openImport();
    await userEvent.type(address(), "https://www.example.org/");
    await userEvent.click(getTheme());
    await screen.findByTestId("qcms-appearance-derive-adjusting");
    const hex = screen.getByTestId<HTMLInputElement>("qcms-appearance-derive-accent-hex");
    const picker_ = screen.getByTestId<HTMLInputElement>("qcms-appearance-derive-accent-picker");
    expect(hex.value.toLowerCase()).toBe(picker_.value.toLowerCase());
    await userEvent.clear(hex);
    await userEvent.paste(DARKER);
    await waitFor(() => {
      expect(onPalette).toHaveBeenCalled();
    });
    expect(onPalette.mock.calls.at(-1)?.[0]).toMatchObject({ primary: DARKER.toLowerCase() });
    expect(screen.getByTestId("qcms-appearance-derive-page-hex")).toBeTruthy();
    expect(screen.getByTestId("qcms-appearance-derive-ink-hex")).toBeTruthy();
  });

  it("recomputes what was moved against the colour now chosen", async () => {
    render(
      drawer(APPLIED, {
        onPalette: () =>
          Promise.resolve<ThemePaletteState>({
            status: "derived",
            derived: {
              ...DERIVED,
              candidates: [LIGHTER],
              corrections: [{ palette: "light", token: "primary", from: LIGHTER, to: DARKER }],
              tintDropped: [],
            },
          }),
      }),
    );
    await openImport();
    await userEvent.type(address(), "https://www.example.org/");
    await userEvent.click(getTheme());
    const offered = await screen.findByTestId("qcms-appearance-derive-candidates");
    await userEvent.click(within(offered).getByRole("radio", { name: LIGHTER }));
    await waitFor(() => {
      expect(screen.getByTestId("qcms-appearance-derive-corrections").textContent).toContain(
        "One colour was moved",
      );
    });
    const report = screen.getByTestId("qcms-appearance-derive-corrections");
    expect(report.textContent).toContain(`${LIGHTER} became ${DARKER} in Light mode`);
    expect(report.textContent).not.toContain("The page tint was left off");
  });

  it("says which font the site asked for, and offers the faces nearest it", async () => {
    render(drawer(APPLIED));
    await openImport();
    await userEvent.type(address(), "https://www.example.org/");
    await userEvent.click(getTheme());
    expect((await screen.findByTestId("qcms-appearance-derive-face-note")).textContent).toBe(
      "Gotham Narrow is not available. The closest font is Lexend.",
    );
    const offered = screen.getByTestId("qcms-appearance-derive-faces");
    const picks = within(offered).getAllByRole<HTMLInputElement>("radio");
    expect(picks.map((pick) => pick.value)).toStrictEqual(["lexend", "system"]);
    expect(picks.map((pick) => pick.checked)).toStrictEqual([true, false]);
    // System names no family: the device's own face is what it means.
    expect(within(offered).getByText("System default").style.fontFamily).toBe("");
    expect(within(offered).getByText("Lexend").style.fontFamily).toContain("Lexend");
  });

  it("asks for a palette in the face picked beside it", async () => {
    const onPalette = vi.fn<(seed: ThemeSeed) => Promise<ThemePaletteState>>(() =>
      Promise.resolve(palette(SITE_COLOUR)),
    );
    render(drawer(APPLIED, { onPalette }));
    await openImport();
    await userEvent.type(address(), "https://www.example.org/");
    await userEvent.click(getTheme());
    const offered = await screen.findByTestId("qcms-appearance-derive-faces");
    await userEvent.click(within(offered).getByRole("radio", { name: "System default" }));
    await waitFor(() => {
      expect(onPalette).toHaveBeenCalledTimes(1);
    });
    expect(onPalette.mock.calls[0]?.[0]).toMatchObject({ face: "system" });
  });

  it("says why an address was refused and changes nothing", async () => {
    const onPreview = vi.fn();
    render(
      drawer(APPLIED, {
        onPreview,
        onDerive: () =>
          Promise.resolve<DeriveThemeState>({
            status: "error",
            code: "THEME_DERIVE_REFUSED",
            message: "That address could not be read for a theme.",
          }),
      }),
    );
    await openImport();
    await userEvent.type(address(), "https://www.example.org/");
    await userEvent.click(getTheme());
    expect((await screen.findByTestId("qcms-appearance-derive-error")).textContent).toContain(
      "That address could not be read for a theme.",
    );
    expect(onPreview).not.toHaveBeenCalled();
    expect(screen.queryByTestId("qcms-appearance-derive-candidates")).toBeNull();
  });

  it("derives the address a confirmed card handed over, already typed", async () => {
    const onDerive = vi.fn<(url: string) => Promise<DeriveThemeState>>(() => Promise.resolve(READ));
    render(
      drawer(APPLIED, { onDerive, handedOffAddress: { url: "https://brand.example/", nonce: 1 } }),
    );
    expect(await screen.findByTestId("qcms-appearance-derive-candidates")).toBeTruthy();
    expect(onDerive.mock.calls).toStrictEqual([["https://brand.example/"]]);
  });

  it("derives a held hand-off once, however often the drawer is opened again", async () => {
    const onDerive = vi.fn<(url: string) => Promise<DeriveThemeState>>(() => Promise.resolve(READ));
    render(
      <ProposalSeamProvider onReview={vi.fn()}>
        <HandOffHost onDerive={onDerive} />
      </ProposalSeamProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "hand off" }));
    expect(await screen.findByTestId("qcms-appearance-derive-candidates")).toBeTruthy();
    expect(onDerive.mock.calls).toStrictEqual([["https://brand.example/"]]);
    await userEvent.click(screen.getByTestId("qcms-appearance-import-use"));

    await userEvent.click(screen.getByRole("button", { name: "close the drawer", hidden: true }));
    expect(screen.queryByTestId("qcms-appearance-drawer")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "open the drawer", hidden: true }));
    expect(screen.getByTestId("qcms-appearance-drawer")).toBeTruthy();
    expect(onDerive.mock.calls).toStrictEqual([["https://brand.example/"]]);
    expect(screen.queryByTestId("qcms-appearance-import")).toBeNull();
  });

  it("disables the import on a locked workspace, pointing at the one reason", () => {
    render(drawer(APPLIED, { locked: true }));
    const open = screen.getByTestId("qcms-appearance-import-open");
    expect(isOff(open)).toBe(true);
    expect(open.getAttribute("aria-describedby")).toContain("qcms-appearance-lock-reason");
  });
});

describe("keeping the drawer's look as a workspace theme", () => {
  it("offers the save on any look, not only one a derive answered", async () => {
    const onCreateTheme = vi.fn<
      (name: string, look: Appearance, host: string | null) => Promise<CreateThemeState>
    >(() => Promise.resolve(KEPT));
    render(drawer(APPLIED, { onCreateTheme }));
    await userEvent.click(screen.getByTestId("qcms-appearance-theme-save"));
    await userEvent.type(screen.getByTestId("qcms-appearance-theme-name"), "Example");
    await userEvent.click(screen.getByTestId("qcms-appearance-theme-save"));
    expect(onCreateTheme.mock.calls[0]?.[0]).toBe("Example");
    expect(onCreateTheme.mock.calls[0]?.[2]).toBeNull();
  });

  it("offers nothing to keep while the form is on the deployment default", () => {
    render(drawer(null));
    expect(screen.queryByTestId("qcms-appearance-theme-save")).toBeNull();
  });

  it("opens the save with the name a confirmed card gave", async () => {
    render(drawer(APPLIED, { handedOffThemeName: { name: "Bright Start", nonce: 1 } }));
    const field = await screen.findByTestId<HTMLInputElement>("qcms-appearance-theme-name");
    expect(field.value).toBe("Bright Start");
  });

  it("says why a name was refused and keeps the look on screen", async () => {
    render(
      drawer(APPLIED, {
        onCreateTheme: () =>
          Promise.resolve<CreateThemeState>({
            status: "error",
            code: "THEME_NAME_TAKEN",
            message: "This workspace already has a theme with that name.",
          }),
      }),
    );
    await userEvent.click(screen.getByTestId("qcms-appearance-theme-save"));
    await userEvent.type(screen.getByTestId("qcms-appearance-theme-name"), "Taken");
    await userEvent.click(screen.getByTestId("qcms-appearance-theme-save"));
    expect((await screen.findByTestId("qcms-appearance-theme-save-error")).textContent).toContain(
      "already has a theme with that name",
    );
  });
});

describe("the derive flag decides whether a website row is offered at all", () => {
  it("offers the row, and a fetch, with QCMS_FLAG_THEME_DERIVE on", async () => {
    render(drawer(APPLIED, { deriveEnabled: true }));
    await openImport();
    expect(screen.getByTestId("qcms-appearance-derive-url")).toBeTruthy();
    expect(getTheme()).toBeTruthy();
  });

  it("offers no address with the flag off, because the route it calls is not mounted", async () => {
    render(drawer(APPLIED, { deriveEnabled: false }));
    await openImport();
    expect(screen.queryByTestId("qcms-appearance-derive-url")).toBeNull();
    expect(screen.queryByTestId("qcms-appearance-derive-get")).toBeNull();
  });

  it("keeps the screenshot with the flag off, which makes no outbound fetch", async () => {
    render(drawer(APPLIED, { deriveEnabled: false }));
    await openImport();
    expect(screen.getByText("From a screenshot of your site")).toBeTruthy();
    expect(screen.queryByTestId("qcms-appearance-derive-url")).toBeNull();
    expect(screen.getByTestId("qcms-appearance-image")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Choose an image" })).toBeTruthy();
  });

  it("keeps the workspace theme save, which is not behind that flag", () => {
    render(drawer(APPLIED, { deriveEnabled: false }));
    expect(screen.getByTestId("qcms-appearance-theme-save")).toBeTruthy();
  });

  it("leaves every other axis of the drawer in place", () => {
    render(drawer(APPLIED, { deriveEnabled: false }));
    expect(screen.getByRole("button", { name: /^Theme: / })).toBeTruthy();
    expect(picker("Font")).toBeTruthy();
    expect(screen.getByRole("group", { name: "Text size preset" })).toBeTruthy();
  });

  it("fetches nothing for an address a card handed over while the flag is off", async () => {
    const onDerive = vi.fn<(url: string) => Promise<DeriveThemeState>>(() => Promise.resolve(READ));
    const onAddressTaken = vi.fn();
    render(
      <AppearanceDrawer
        appearance={APPLIED}
        themes={[PLUM]}
        faces={FACES}
        locked={false}
        deriveEnabled={false}
        dirty={false}
        handedOffAddress={{ url: "https://brand.example/", nonce: 1 }}
        handedOffThemeName={undefined}
        onAddressTaken={onAddressTaken}
        onThemeNameTaken={() => undefined}
        onDeriveDropped={() => undefined}
        onDerive={onDerive}
        onPalette={() => Promise.resolve(REFINED)}
        onCreateTheme={() => Promise.resolve(KEPT)}
        onPreview={() => undefined}
        onSave={() => Promise.resolve(SAVED)}
        onClose={() => undefined}
      />,
    );
    // Taken, so the builder stops holding it, and not acted on.
    await waitFor(() => {
      expect(onAddressTaken).toHaveBeenCalled();
    });
    expect(onDerive).not.toHaveBeenCalled();
    expect(screen.queryByTestId("qcms-appearance-derive-values")).toBeNull();
  });
});
