import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { builderFacts, clearBuilderFacts } from "@/lib/agent/builder-facts-store";
import { ProposalSeamProvider, useProposalSeam } from "@/lib/agent/waiting";
import {
  appearanceFromTheme,
  shippedThemeKey,
  type ThemeOption,
} from "@/lib/forms/appearance-edit";
import type {
  CreateThemeState,
  DeriveThemeState,
  SaveAppearanceState,
} from "@/lib/forms/builder-state";
import type { DraftForm, DraftPreview } from "@/lib/forms/types";
import { t } from "@/lib/i18n";
import { shippedThemeOptions } from "@/lib/server/appearance-options";

import { BuilderPreview, type BuilderPreviewSource } from "./builder-preview";

/*
 * A confirmed `theme.derive` card hands its address to this component. The API withholds the
 * kind while `QCMS_FLAG_THEME_DERIVE` is off, so the flag-off case here is defence: it proves
 * the hand-off is never swallowed, and that nothing is fetched for it either.
 */

const DRAFT: DraftForm = {
  formId: "frm_a",
  defaultLocale: "en",
  title: { en: "Intake" },
  steps: [{ stepId: "stp_a", title: { en: "About you" }, items: [] }],
  rules: [],
};

const PLUM: ThemeOption = (() => {
  const found = shippedThemeOptions().find((theme) => theme.key === shippedThemeKey("plum"));
  if (found === undefined) throw new Error("Plum is not a shipped theme");
  return { ...found, name: "Plum" };
})();

const SAVED: SaveAppearanceState = { status: "saved" };
const KEPT: CreateThemeState = { status: "created", themeId: "thm_read", name: "Example" };
const REFUSED: DeriveThemeState = { status: "error", code: "THEME_DERIVE_REFUSED", message: "No" };

function source(overrides: Partial<BuilderPreviewSource> = {}): BuilderPreviewSource {
  return {
    draft: DRAFT,
    preview: () => Promise.reject(new TypeError("fetch failed")),
    defaultTheme: "slate",
    appearance: appearanceFromTheme(PLUM, null),
    brand: { name: undefined, logoSrc: undefined },
    themes: [PLUM],
    faces: [{ key: "system", label: "System default" }],
    appearanceLocked: false,
    deriveEnabled: true,
    saveAppearance: () => Promise.resolve(SAVED),
    deriveTheme: () => Promise.resolve(REFUSED),
    themePalette: () => Promise.resolve(REFUSED),
    createTheme: () => Promise.resolve(KEPT),
    ...overrides,
  };
}

function Host({ built }: { readonly built: BuilderPreviewSource }) {
  const seam = useProposalSeam();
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
      <BuilderPreview formId="frm_a" draft={DRAFT} source={built} />
    </>
  );
}

function host(overrides: Partial<BuilderPreviewSource> = {}) {
  return (
    <ProposalSeamProvider onReview={() => undefined}>
      <Host built={source(overrides)} />
    </ProposalSeamProvider>
  );
}

async function handOff(): Promise<void> {
  await userEvent.click(screen.getByRole("button", { name: "hand off" }));
}

describe("a confirmed derive card handed to the builder preview", () => {
  it("opens the drawer on the address and reads the website with the flag on", async () => {
    const deriveTheme = vi.fn<(url: string) => Promise<DeriveThemeState>>(() =>
      Promise.resolve(REFUSED),
    );
    render(host({ deriveTheme }));

    await handOff();

    expect(await screen.findByTestId("qcms-appearance-drawer")).toBeTruthy();
    await waitFor(() => {
      expect(deriveTheme).toHaveBeenCalledWith("https://brand.example/");
    });
  });

  it("still opens the drawer with the flag off, and fetches nothing", async () => {
    const deriveTheme = vi.fn<(url: string) => Promise<DeriveThemeState>>(() =>
      Promise.resolve(REFUSED),
    );
    render(host({ deriveEnabled: false, deriveTheme }));

    await handOff();

    expect(await screen.findByTestId("qcms-appearance-drawer")).toBeTruthy();
    expect(screen.queryByTestId("qcms-appearance-derive-url")).toBeNull();
    expect(deriveTheme).not.toHaveBeenCalled();
  });
});

describe("the appearance autosave", () => {
  it("saves a look changed while an earlier save was away, rather than settling on that one", async () => {
    const answers: ((state: SaveAppearanceState) => void)[] = [];
    const saveAppearance = vi.fn<(next: unknown) => Promise<SaveAppearanceState>>(
      () =>
        new Promise((resolve) => {
          answers.push(resolve);
        }),
    );
    render(host({ saveAppearance }));
    const density = await screen.findByRole("group", { name: t("appearance.density") });
    const pick = (key: "compact" | "spacious") =>
      userEvent.click(
        within(density).getByRole("button", { name: t(`appearance.density.${key}`) }),
      );

    await pick("compact");
    await waitFor(() => {
      expect(saveAppearance).toHaveBeenCalledTimes(1);
    });
    await pick("spacious");
    answers[0]?.(SAVED);

    await waitFor(() => {
      expect(saveAppearance).toHaveBeenCalledTimes(2);
    });
    expect(saveAppearance).toHaveBeenLastCalledWith(
      expect.objectContaining({ density: "spacious" }),
    );
  });
});

describe("the preview's own Continue", () => {
  const ROOT = (field: string, label: string) => ({
    type: "Form",
    children: [{ type: "TextField", props: { name: field, label } }],
  });

  const gated = (answers: Readonly<Record<string, unknown>>): DraftPreview => ({
    today: "2026-12-04",
    documents: [
      { stepId: "stp_a", root: ROOT("q_name", "Full name") },
      { stepId: "stp_b", root: ROOT("q_city", "City") },
    ],
    compilerVersion: "0.1.0",
    a2uiSpecVersion: "1.0.0",
    flow: {
      visibleSteps: ["stp_a", "stp_b"],
      visibleQuestions: ["q_name", "q_city"],
      complete: false,
      missingRequired: answers["q_name"] === undefined ? ["q_name"] : [],
      refused:
        typeof answers["q_name"] === "string" && answers["q_name"].length > 5
          ? { q_name: { constraint: "maxLength", code: "LENGTH_ABOVE_MAX", params: { limit: 5 } } }
          : {},
      rosters: [],
    },
  });

  function gatedHost() {
    return host({
      preview: ({ answers }) => Promise.resolve({ status: "ok", preview: gated(answers) }),
    });
  }

  it("holds back on an empty required question, names it, and steps once it is answered", async () => {
    const user = userEvent.setup();
    render(gatedHost());
    const readout = await screen.findByTestId("qcms-builder-preview-step");
    await screen.findByTestId("qcms-preview-primary");
    expect(readout.textContent).toBe("Step 1 of 2");

    await user.click(screen.getByTestId("qcms-preview-primary"));

    const summary = await screen.findByTestId("qcms-preview-error-summary");
    expect(summary.textContent).toContain("Full name needs an answer.");
    expect(readout.textContent).toBe("Step 1 of 2");
    await waitFor(() => {
      expect(document.activeElement).toBe(summary);
    });
    expect(screen.getAllByText("This question needs an answer.").length).toBeGreaterThan(0);

    await user.type(screen.getByRole("textbox", { name: /Full name/u }), "Ada");
    await waitFor(() => {
      expect(screen.queryByTestId("qcms-preview-error-summary")).toBeNull();
    });
    await user.click(screen.getByTestId("qcms-preview-primary"));
    await waitFor(() => {
      expect(readout.textContent).toBe("Step 2 of 2");
    });
  });

  it("lets the toolbar's Next and Previous step without validating, and clears a shown error", async () => {
    const user = userEvent.setup();
    render(gatedHost());
    const readout = await screen.findByTestId("qcms-builder-preview-step");
    await screen.findByTestId("qcms-preview-primary");
    const next = screen.getByRole("button", { name: "Next step" });
    const previous = screen.getByRole("button", { name: "Previous step" });
    expect((previous as HTMLButtonElement).disabled).toBe(true);

    await user.click(screen.getByTestId("qcms-preview-primary"));
    await screen.findByTestId("qcms-preview-error-summary");

    await user.click(next);
    expect(readout.textContent).toBe("Step 2 of 2");
    expect(screen.queryByTestId("qcms-preview-error-summary")).toBeNull();
    expect((next as HTMLButtonElement).disabled).toBe(true);

    await user.click(previous);
    expect(readout.textContent).toBe("Step 1 of 2");
  });

  it("makes Submit list what is missing on any step, and steps to it from the summary", async () => {
    const user = userEvent.setup();
    render(gatedHost());
    const readout = await screen.findByTestId("qcms-builder-preview-step");
    await screen.findByTestId("qcms-preview-primary");

    await user.click(screen.getByRole("button", { name: "Next step" }));
    expect(readout.textContent).toBe("Step 2 of 2");
    await user.click(screen.getByTestId("qcms-preview-primary"));

    const summary = await screen.findByTestId("qcms-preview-error-summary");
    expect(summary.textContent).toContain("Full name needs an answer.");
    expect(screen.queryByTestId("qcms-builder-preview-submitted")).toBeNull();

    await user.click(screen.getByRole("link", { name: /Full name needs an answer/u }));
    await waitFor(() => {
      expect(readout.textContent).toBe("Step 1 of 2");
    });
  });

  it("clears the selection when Inspect turns off, by its button or by Escape", async () => {
    clearBuilderFacts();
    const user = userEvent.setup();
    render(gatedHost());
    await screen.findByTestId("qcms-preview-primary");
    const inspect = screen.getByRole("button", { name: /^Inspect/u });

    for (const turnOff of [() => user.click(inspect), () => user.keyboard("{Escape}")]) {
      await user.click(inspect);
      expect(inspect.getAttribute("aria-pressed")).toBe("true");
      await user.click(screen.getByRole("textbox", { name: /Full name/u }));
      await waitFor(() => {
        expect(builderFacts().selection).toBeDefined();
      });

      await turnOff();
      expect(inspect.getAttribute("aria-pressed")).toBe("false");
      expect(builderFacts().selection).toBeUndefined();
    }
  });

  it("shows the portal's message for a refused answer, and Reset answers clears it", async () => {
    const user = userEvent.setup();
    render(gatedHost());
    await screen.findByTestId("qcms-preview-primary");
    await user.type(screen.getByRole("textbox", { name: /Full name/u }), "Too long");
    await user.click(screen.getByTestId("qcms-preview-primary"));

    const summary = await screen.findByTestId("qcms-preview-error-summary");
    expect(summary.textContent).toContain("Full name: Answer must be at most 5 characters");

    await user.click(screen.getByRole("button", { name: t("builder.preview.reset") }));
    await waitFor(() => {
      expect(screen.queryByTestId("qcms-preview-error-summary")).toBeNull();
    });
  });
});

describe("the preview header's logo", () => {
  const KEY = "b".repeat(64);
  const DATA_LOGO = "data:image/png;base64,iVBORw0KGgo=";

  function brandImage(): HTMLImageElement | null {
    return screen.getByTestId("qcms-preview-brand").querySelector("img");
  }

  it("loads a draft's own logo from the admin's origin, shown once it has loaded", async () => {
    render(host({ appearance: { ...appearanceFromTheme(PLUM, null), logo: KEY } }));
    const image = await waitFor(() => {
      const found = brandImage();
      expect(found).not.toBeNull();
      return found as HTMLImageElement;
    });

    expect(image.getAttribute("src")).toBe(`/forms/frm_a/logos/${KEY}`);
    expect(image.getAttribute("alt")).toBe("");
    expect(image.hidden).toBe(true);
    fireEvent.load(image);
    expect(image.hidden).toBe(false);
  });

  it("leaves no image behind when the logo cannot be read, even once remounted", async () => {
    const unreadable = "c".repeat(64);
    const { unmount } = render(
      host({ appearance: { ...appearanceFromTheme(PLUM, null), logo: unreadable } }),
    );
    const image = await waitFor(() => {
      const found = brandImage();
      expect(found).not.toBeNull();
      return found as HTMLImageElement;
    });
    fireEvent.error(image);
    expect(brandImage()).toBeNull();
    unmount();

    render(host({ appearance: { ...appearanceFromTheme(PLUM, null), logo: unreadable } }));
    await screen.findByTestId("qcms-preview-brand");
    expect(brandImage()).toBeNull();
  });

  it("asks once more for a failed logo once the draft's appearance is stored again", async () => {
    const pending = "d".repeat(64);
    const look = { ...appearanceFromTheme(PLUM, null), logo: pending };
    const { rerender } = render(host({ appearance: look }));
    const first = await waitFor(() => {
      const found = brandImage();
      expect(found).not.toBeNull();
      return found as HTMLImageElement;
    });
    fireEvent.error(first);
    expect(brandImage()).toBeNull();

    rerender(host({ appearance: { ...look } }));
    const again = await waitFor(() => {
      const found = brandImage();
      expect(found).not.toBeNull();
      return found as HTMLImageElement;
    });
    expect(again.getAttribute("src")).toBe(`/forms/frm_a/logos/${pending}`);
    expect(again.hidden).toBe(true);
    fireEvent.load(again);
    expect(again.hidden).toBe(false);
  });

  it("keeps one image element, and so one request, while the author answers questions", async () => {
    const user = userEvent.setup();
    const ROOT = {
      type: "Form",
      children: [{ type: "TextField", props: { name: "q_name", label: "Name" } }],
    };
    render(
      host({
        appearance: { ...appearanceFromTheme(PLUM, null), logo: KEY },
        preview: () =>
          Promise.resolve({
            status: "ok",
            preview: {
              today: "2026-12-04",
              documents: [{ stepId: "stp_a", root: ROOT }],
              compilerVersion: "0.1.0",
              a2uiSpecVersion: "1.0.0",
              flow: {
                visibleSteps: ["stp_a"],
                visibleQuestions: ["q_name"],
                complete: false,
                missingRequired: [],
                refused: {},
                rosters: [],
              },
            },
          }),
      }),
    );
    const field = await screen.findByRole("textbox", { name: /Name/u });
    const image = brandImage();
    expect(image).not.toBeNull();
    await user.type(field, "Ada Lovelace");
    expect(brandImage()).toBe(image);
    expect(image?.getAttribute("src")).toBe(`/forms/frm_a/logos/${KEY}`);
  });

  it("shows no logo for an appearance without one, and the deployment's for no appearance", async () => {
    const brand = { name: "Example", logoSrc: DATA_LOGO };
    const { unmount } = render(host({ appearance: appearanceFromTheme(PLUM, null), brand }));
    await screen.findByTestId("qcms-preview-brand");
    expect(brandImage()).toBeNull();
    unmount();

    render(host({ appearance: null, brand }));
    await screen.findByTestId("qcms-preview-brand");
    expect(brandImage()?.getAttribute("src")).toBe(DATA_LOGO);
  });

  it("names the deployment where the form's appearance sets no brand name, as the portal does", async () => {
    const brand = { name: "Example", logoSrc: undefined };
    const { unmount } = render(host({ appearance: appearanceFromTheme(PLUM, null), brand }));
    expect((await screen.findByTestId("qcms-preview-brand-name")).textContent).toBe("Example");
    unmount();

    render(
      host({ appearance: { ...appearanceFromTheme(PLUM, null), brandName: "Own club" }, brand }),
    );
    expect((await screen.findByTestId("qcms-preview-brand-name")).textContent).toBe("Own club");
  });

  it("puts neither the key nor the address into the builder's facts", async () => {
    clearBuilderFacts();
    render(host({ appearance: { ...appearanceFromTheme(PLUM, null), logo: KEY } }));
    await screen.findByTestId("qcms-preview-brand");
    const facts = JSON.stringify(builderFacts());
    expect(facts).not.toContain(KEY);
    expect(facts).not.toContain("/logos/");
  });
});

describe("the instance counts of a repeating group", () => {
  const GROUPED: DraftForm = {
    ...DRAFT,
    steps: [
      {
        stepId: "stp_a",
        title: { en: "About you" },
        items: [
          {
            groupId: "grp_pax",
            label: { en: "Passengers" },
            instanceLabel: { en: "Passenger" },
            items: [],
            count: { source: "fixed", count: 1 },
            presentation: "stacked",
          },
        ],
      },
    ],
  };

  function renderGrouped(instanceCounts: boolean) {
    render(
      <ProposalSeamProvider onReview={() => undefined}>
        <BuilderPreview
          formId="frm_a"
          draft={GROUPED}
          source={source({ draft: GROUPED })}
          {...(instanceCounts ? { editorChrome: true } : {})}
        />
      </ProposalSeamProvider>,
    );
  }

  it("offers one field per group on the Editor's Preview tab", () => {
    renderGrouped(true);
    expect(screen.getByTestId("qcms-preview-instances")).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Entries in Passengers" })).toBeTruthy();
  });

  it("shows no instance row on the Assistant builder page", () => {
    renderGrouped(false);
    expect(screen.queryByTestId("qcms-preview-instances")).toBeNull();
  });
});

describe("the preview rail's count with a group paged one instance per view", () => {
  const TRIP: DraftForm = {
    formId: "frm_trip",
    defaultLocale: "en",
    title: { en: "Trip" },
    steps: [
      {
        stepId: "stp_pax",
        title: { en: "Passengers" },
        items: [
          {
            groupId: "grp_pax",
            label: { en: "Passengers" },
            instanceLabel: { en: "Passenger {n}" },
            items: [{ questionId: "q_pax_name", version: 1 }],
            count: { source: "fixed", count: 3 },
            presentation: "perInstanceStep",
          },
        ],
      },
    ],
    rules: [],
  };
  const ROSTER = ["ins_p1", "ins_p2", "ins_p3"];
  const PAGED = {
    documents: [
      {
        stepId: "stp_pax",
        root: {
          type: "Form",
          children: [
            { type: "Text", props: { as: "h2" }, children: "Passengers" },
            {
              type: "RepeatGroup",
              props: {
                groupId: "grp_pax",
                label: "Passengers",
                instanceLabel: "Passenger {n}",
                presentation: "perInstanceStep",
                countSource: "fixed",
                min: 3,
                max: 3,
              },
              children: [{ type: "TextField", props: { label: "Full name", name: "q_pax_name" } }],
            },
          ],
        },
      },
    ],
    compilerVersion: "0.1.0",
    a2uiSpecVersion: "1.0.0",
    today: "2026-12-20",
    flow: {
      visibleSteps: ["stp_pax"],
      visibleQuestions: ROSTER.map((instanceId) => `${instanceId}/q_pax_name`),
      complete: false,
      rosters: [{ groupId: "grp_pax", instances: ROSTER }],
      visibleStepViews: ROSTER.map((instanceId) => ({ stepId: "stp_pax", instanceId })),
    },
  } as unknown as DraftPreview;

  it("counts views in the head and names the entry, as the fold and the portal do", async () => {
    render(
      <ProposalSeamProvider onReview={() => undefined}>
        <BuilderPreview
          formId="frm_trip"
          draft={TRIP}
          source={source({
            draft: TRIP,
            preview: () => Promise.resolve({ status: "ok", preview: PAGED }),
            appearance: { ...appearanceFromTheme(PLUM, null), progress: "side-rail" },
          })}
        />
      </ProposalSeamProvider>,
    );

    const views = t("builder.preview.portal.stepNamed", {
      current: 1,
      total: 3,
      label: "Passenger 1",
    });
    await waitFor(
      () => {
        expect(screen.getByTestId("qcms-preview-rail-count").textContent).toBe(views);
      },
      { timeout: 3000 },
    );
    expect(screen.getByTestId("qcms-preview-step-rail-fold").textContent).toContain(views);
  });

  it("marks the form's own text with the draft's language, as the portal does", async () => {
    render(
      <ProposalSeamProvider onReview={() => undefined}>
        <BuilderPreview
          formId="frm_trip"
          formName="Trip"
          draft={{ ...TRIP, defaultLocale: "ar" }}
          source={source({
            draft: TRIP,
            preview: () => Promise.resolve({ status: "ok", preview: PAGED }),
          })}
        />
      </ProposalSeamProvider>,
    );

    const name = await screen.findByTestId("qcms-preview-form-name");
    expect(name.getAttribute("lang")).toBe("ar");
    expect(name.getAttribute("dir")).toBe("rtl");
    const [field] = await screen.findAllByLabelText(/Full name/u, {}, { timeout: 3000 });
    expect(field?.closest("[lang]")?.getAttribute("lang")).toBe("ar");
  });
});
