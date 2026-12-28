import AxeBuilder from "@axe-core/playwright";
import { Buffer } from "node:buffer";

import type { Locator, Page } from "@playwright/test";

import { expect, test } from "../../portal/e2e/support/gates.js";

import { createTestAdmin, uniqueAdminEmail } from "./support/admin-account.js";
import { card } from "./support/agent-card.js";
import { fillStable, workerAdmin } from "./support/flow.js";
import { addStep, createForm, pinQuestion, waitForSaved } from "./support/forms.js";
import { waitForHydration } from "./support/hydration.js";
import { confirmLifecycle, createDraft, draftLabel } from "./support/questions.js";
import { auditDetails } from "./support/workspaces.js";

/*
 * The derive flow against the local TLS fixture origin the harness points the SEC-18 fetcher
 * at, through the drawer's own Get theme and through a confirmed assistant card. The browser
 * fetches nothing: the address goes to the API route, which makes the one request.
 */

const WORKSPACE_ID = "org_default_workspace";
const EMAIL = uniqueAdminEmail("derive117");
const admin = workerAdmin(EMAIL);
const RUN = Date.now().toString(36);
let TEXT_SLUG = "";
let TEXT_ID = "";
let builds = 0;
const TEXT_LABEL = draftLabel("longText");
const THEME_NAME = `From the site ${RUN}`;

const SITE = "https://brand.example/";
const NO_COLOUR_SITE = "https://other-site.example/";
const REFUSED_SITE = "https://not-a-fixture.example/";
/* Longer than the card is wide, so the echo above Confirm has to wrap to show the host. */
const LONG_SITE =
  "https://brand.example/our-setting/early-learning-and-childcare/enrolments?ref=print&from=assistant";
/* The save script names the theme after this run's own word, so a rerun takes no name twice. */
const CARD_THEME_NAME = `From the website ${RUN}`;

/* The fixture page's header colour, the link colour it repeats, and two colours typed or
   drawn here. Each passes the contrast check on white, so none of them is moved and the
   preview token is the colour that was chosen. */
const SITE_ACCENT = "#0f766e";
const LINK_ACCENT = "#b45309";
const ADJUSTED = "#1d4ed8";
const PASTED_ACCENT = "#7c2d12";
const PASTED_SECOND = "#6b21a8";

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

let formId = "";

async function buildForm(page: Page): Promise<void> {
  // A retry can follow a test that already built this in its worker, so each build takes new names.
  builds += 1;
  const run = builds === 1 ? RUN : `${RUN}-${String(builds)}`;
  TEXT_SLUG = `e2e-derive-text-${run}`;
  TEXT_ID = `q_${TEXT_SLUG.replaceAll("-", "_")}`;
  await createDraft(page, TEXT_SLUG, "longText");
  await confirmLifecycle(page, /^Publish version 1$/, "Publish");

  formId = await createForm(page, `e2e-derive-${run}`, "Derive intake");
  await addStep(page, "About you");
  await pinQuestion(page, TEXT_ID, 1);
  await waitForSaved(page);
}

async function draftForm(page: Page): Promise<void> {
  if (formId !== "") return;
  test.info().setTimeout(test.info().timeout + 300_000);
  await buildForm(page);
}

function drawer(page: Page): Locator {
  return page.getByTestId("qcms-appearance-drawer");
}

function surface(page: Page): Locator {
  return page.getByTestId("qcms-builder-device").getByTestId("qcms-preview-surface");
}

function token(target: Locator, name: string): Promise<string> {
  return target.evaluate(
    (element, property) => getComputedStyle(element).getPropertyValue(property).trim(),
    name,
  );
}

async function axeClean(page: Page, where: string): Promise<void> {
  // Next streams a route's metadata, so the title can land after the screen is interactive.
  // Wait for it and say so here: axe would otherwise report a race as `document-title`.
  await expect(page, `${where} states its own browser tab`).not.toHaveTitle("");
  const results = await new AxeBuilder({ page })
    .options({ runOnly: { type: "tag", values: TAGS } })
    .analyze();
  expect(results.violations, `axe violations on ${where}`).toEqual([]);
}

/** The Theme column is the builder's left rail: open at this width unless the sidebar is collapsed. */
async function openDrawer(page: Page): Promise<void> {
  const expand = page.getByTestId("qcms-appearance-rail-expand");
  const summary = page.getByTestId("qcms-appearance-rail").locator("summary");
  if (await expand.isVisible()) await expand.click();
  else if ((await summary.count()) > 0 && !(await drawer(page).isVisible())) await summary.click();
  await expect(drawer(page)).toBeVisible();
}

/** A logo read before the look holds it is refused, and only a response can say whether it was. */
function declareUnboundLogoRefusals(
  page: Page,
  browserGuard: { expectRequestFailure: (expected: { status: number; url: RegExp }) => void },
): void {
  page.on("response", (reply) => {
    if (reply.status() !== 404 || !/\/logos\/[0-9a-f]{64}$/u.test(reply.url())) return;
    browserGuard.expectRequestFailure({
      status: 404,
      url: new RegExp(`${reply.url().slice(-70)}$`, "u"),
    });
  });
}

function importer(page: Page): Locator {
  return page.getByTestId("qcms-appearance-import");
}

/** The import dialog: step 1 is the source, step 2 the colours and font to adjust. */
async function openImport(page: Page): Promise<void> {
  if (await importer(page).isVisible()) return;
  await page.getByTestId("qcms-appearance-import-open").click();
  await expect(importer(page)).toBeVisible();
  await expect(importer(page)).toHaveAttribute("data-step", "source");
}

/** Closes the review step on the look it shows. */
async function useLook(page: Page): Promise<void> {
  await page.getByTestId("qcms-appearance-import-use").click();
  await expect(importer(page)).toHaveCount(0);
}

async function openBuilder(page: Page): Promise<void> {
  await admin.signIn(page);
  await draftForm(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/forms/${formId}/build`);
  await waitForHydration(page);
  await expect(surface(page).getByText(TEXT_LABEL)).toBeVisible({ timeout: 30_000 });
}

/** A narrow builder puts its two panes behind tabs, so the preview is one tab away. */
async function openPreviewPane(page: Page): Promise<void> {
  await page.goto(`/forms/${formId}/build`);
  await waitForHydration(page);
  await page.getByRole("tab", { name: "Preview" }).click();
  await expect(surface(page).getByText(TEXT_LABEL)).toBeVisible({ timeout: 30_000 });
}

// React Aria switches hide their input inside the label; the label is the pointer target.
function lock(page: Page): Locator {
  return page.getByRole("switch", { name: /Lock appearance/u }).locator("xpath=ancestor::label[1]");
}

async function derive(page: Page, address: string): Promise<void> {
  await openImport(page);
  await page.getByTestId("qcms-appearance-derive-url").fill(address);
  await page.getByTestId("qcms-appearance-derive-get").click();
}

async function say(page: Page, message: string): Promise<void> {
  await fillStable(page.getByTestId("qcms-assistant-composer"), message);
  await page.getByTestId("qcms-assistant-send").locator("button").click();
}

function echo(page: Page): Locator {
  return card(page).getByTestId("qcms-acard-typed-echo-value");
}

function confirmOnCard(page: Page): Locator {
  return card(page).getByRole("button", { name: /^Confirm/u });
}

async function boxHeight(target: Locator): Promise<number> {
  const box = await target.boundingBox();
  expect(box, "the echo should be laid out").not.toBeNull();
  return box?.height ?? 0;
}

/** How many hosts the API has contacted for a derive, which the workspace audit counts. */
async function deriveContacts(): Promise<number> {
  return (await auditDetails(WORKSPACE_ID, "derive")).length;
}

/** The look the draft itself holds, read by a fresh load of the builder. */
async function storedPrimary(page: Page): Promise<string> {
  await page.reload();
  await waitForHydration(page);
  await expect(surface(page).getByText(TEXT_LABEL)).toBeVisible({ timeout: 30_000 });
  return await token(surface(page), "--color-primary");
}

test.beforeAll(async () => {
  await createTestAdmin(EMAIL);
});

test("builds a draft the derive can dress", async ({ page }) => {
  test.setTimeout(300_000);
  await admin.signIn(page);
  await buildForm(page);
});

test("reads a site, previews it unsaved, keeps it as a theme and applies it", async ({
  page,
  browserGuard,
}) => {
  test.setTimeout(300_000);
  // The derived logo is bound to nothing until the theme is kept, so its first read can be
  // refused. A rerun on a stack that already holds the logo is not refused, so declare the
  // refusal only when the response shows it.
  let derivedLogo: string | undefined;
  page.on("request", (sent) => {
    const key = /\/logos\/([0-9a-f]{64})$/u.exec(sent.url())?.[1];
    if (key !== undefined) derivedLogo ??= key;
  });
  declareUnboundLogoRefusals(page, browserGuard);
  const outbound: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (!url.hostname.endsWith("localhost") && url.hostname !== "127.0.0.1") {
      outbound.push(request.url());
    }
  });

  await openBuilder(page);
  await openDrawer(page);
  await axeClean(page, "the drawer before a derive");

  // Nothing is read until the address is a whole https one.
  await openImport(page);
  await expect(page.getByTestId("qcms-appearance-import-step")).toHaveText("Step 1 of 2");
  await page.getByTestId("qcms-appearance-derive-url").fill("brand.example");
  await expect(page.getByTestId("qcms-appearance-derive-get")).toBeDisabled();

  await derive(page, SITE);
  await expect(importer(page)).toHaveAttribute("data-step", "review", { timeout: 60_000 });
  await expect(page.getByTestId("qcms-appearance-import-step")).toHaveText("Step 2 of 2");
  const offered = page.getByTestId("qcms-appearance-derive-candidates");
  await expect(offered.getByRole("radio").first()).toHaveAccessibleName(SITE_ACCENT);
  await expect(
    page.getByTestId("qcms-appearance-derive-faces").getByRole("radio").first(),
  ).toHaveAccessibleName("Lexend");
  const swatches = offered.getByTestId("qcms-appearance-derive-swatch");
  await expect(swatches.first()).toHaveAttribute("aria-hidden", "true");
  await expect(swatches.first()).toHaveCSS("background-color", "rgb(15, 118, 110)");
  await expect(swatches.first()).toHaveCSS("width", "16px");
  await expect(swatches.first()).toHaveCSS("border-top-width", "1px");
  const moved = page.getByTestId("qcms-appearance-derive-corrections");
  if ((await moved.count()) > 0) {
    const listed = await moved.locator("li").count();
    await expect(moved.getByTestId("qcms-appearance-derive-swatch")).toHaveCount(listed * 2);
  }

  // The derived look is live in the preview and marked unsaved in the Current slot.
  await expect.poll(() => token(surface(page), "--color-primary")).toBe(SITE_ACCENT);
  await expect(page.getByTestId("qcms-appearance-theme-menu")).toContainText("Not saved");
  await expect(page.getByTestId("qcms-appearance-unsaved")).toBeVisible();
  await expect.poll(() => derivedLogo).toBeDefined();
  const logo = surface(page).getByTestId("qcms-preview-brand").locator("img");
  await axeClean(page, "the import dialog on a derived theme");
  await useLook(page);

  await page.getByTestId("qcms-appearance-theme-save").click();
  await page.getByTestId("qcms-appearance-theme-name").fill(THEME_NAME);
  await page.getByTestId("qcms-appearance-theme-save").click();
  await expect(page.getByText(`${THEME_NAME} is a workspace theme now.`)).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByTestId("qcms-appearance-unsaved")).toHaveCount(0);
  await expect(logo).toBeVisible();
  await expect(logo).toHaveAttribute("src", `/forms/${formId}/logos/${String(derivedLogo)}`);
  await axeClean(page, "the drawer after the theme was kept");

  await expect(page.getByTestId("qcms-appearance-status")).toHaveText("Saved to the draft.");
  // A retry keeps a second theme with this look in the shared workspace, and the menu names
  // the first by name, so the reload is checked against the theme the menu showed here.
  const menu = page.getByTestId("qcms-appearance-theme-menu");
  await expect(menu).toHaveAttribute("data-value", /^workspace:/u);
  const kept = (await menu.getAttribute("data-value")) ?? "";

  await page.reload();
  await waitForHydration(page);
  await expect.poll(() => token(surface(page), "--color-primary")).toBe(SITE_ACCENT);
  await expect(logo).toBeVisible();
  await openDrawer(page);
  await expect(menu).toHaveAttribute("data-value", kept);

  expect(outbound, "the browser contacted the site itself").toEqual([]);
});

test("offers the accents it ranked, previews another, and adjusts one by hand", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await openBuilder(page);
  await openDrawer(page);
  await derive(page, SITE);
  await expect(importer(page)).toHaveAttribute("data-step", "review", { timeout: 60_000 });

  // The header colour is the brand; the link colour the page repeats is a runner-up.
  const offered = page.getByTestId("qcms-appearance-derive-candidates");
  await expect(offered).toBeVisible();
  const picks = offered.getByRole("radio");
  await expect(picks.first()).toBeChecked();
  await expect(picks.first()).toHaveAccessibleName(SITE_ACCENT);
  await expect(offered).toContainText(LINK_ACCENT);
  await expect.poll(() => token(surface(page), "--color-primary")).toBe(SITE_ACCENT);

  // Picking the runner-up re-derives through the kernel and reaches the open preview.
  await offered.getByRole("radio", { name: LINK_ACCENT }).check();
  await expect.poll(() => token(surface(page), "--color-primary")).toBe(LINK_ACCENT);
  await expect(page.getByTestId("qcms-appearance-theme-menu")).toContainText("Not saved");
  await axeClean(page, "the drawer with the accents it offered");

  // The picker and the hex field carry the same value.
  const hex = page.getByTestId("qcms-appearance-derive-accent-hex");
  const picker = page.getByTestId("qcms-appearance-derive-accent-picker");
  await expect(hex).toHaveValue(LINK_ACCENT);
  await expect(picker).toHaveValue(LINK_ACCENT);
  await fillStable(hex, ADJUSTED);
  await expect.poll(() => token(surface(page), "--color-primary")).toBe(ADJUSTED);
  await expect(picker).toHaveValue(ADJUSTED);
  await axeClean(page, "the import dialog adjusting a colour");
  await useLook(page);

  // The change autosaves, and what it saves is the adjusted colour.
  await expect(page.getByTestId("qcms-appearance-status")).toHaveText("Saved to the draft.");
  expect(await storedPrimary(page)).toBe(ADJUSTED);
});

test("names the font the site asked for and offers the faces nearest it", async ({ page }) => {
  test.setTimeout(300_000);
  await openBuilder(page);
  await openDrawer(page);
  await derive(page, SITE);
  await expect(importer(page)).toHaveAttribute("data-step", "review", { timeout: 60_000 });

  // The heading rule names Lexend, which the registry carries, so it is an exact match.
  await expect(page.getByTestId("qcms-appearance-derive-face-note")).toContainText(
    "Lexend is available",
  );
  const faces = page.getByTestId("qcms-appearance-derive-faces");
  await expect(faces.getByRole("radio").first()).toBeChecked();
  await expect(faces.getByRole("radio").first()).toHaveAccessibleName("Lexend");
});

test("Edit theme opens the adjust step on the current look, and Cancel restores it", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await openBuilder(page);
  await openDrawer(page);
  await derive(page, SITE);
  await expect(importer(page)).toHaveAttribute("data-step", "review", { timeout: 60_000 });
  await useLook(page);
  const kept = await token(surface(page), "--color-primary");
  expect(kept).toBe(SITE_ACCENT);

  await page.getByTestId("qcms-appearance-edit-open").click();
  await expect(importer(page)).toBeVisible();
  await expect(importer(page)).toHaveAttribute("data-step", "review");
  await expect(page.getByTestId("qcms-appearance-import-step")).toHaveCount(0);
  const hex = page.getByTestId("qcms-appearance-derive-accent-hex");
  await expect(hex).toHaveValue(kept);
  await fillStable(hex, ADJUSTED);
  await expect.poll(() => token(surface(page), "--color-primary")).toBe(ADJUSTED);

  await page.getByTestId("qcms-appearance-derive-cancel").click();
  await expect(importer(page)).toHaveCount(0);
  await expect.poll(() => token(surface(page), "--color-primary")).toBe(kept);

  await page.getByTestId("qcms-appearance-edit-open").click();
  await fillStable(page.getByTestId("qcms-appearance-derive-accent-hex"), ADJUSTED);
  await useLook(page);
  await expect.poll(() => token(surface(page), "--color-primary")).toBe(ADJUSTED);
});

test("an SVG logo is drawn to a PNG in the browser, uploaded and shown in the header", async ({
  page,
  browserGuard,
}) => {
  test.setTimeout(300_000);
  declareUnboundLogoRefusals(page, browserGuard);
  await openBuilder(page);
  await openDrawer(page);
  await page.getByTestId("qcms-appearance-edit-open").click();
  await expect(importer(page)).toHaveAttribute("data-step", "review");
  await expect(page.getByTestId("qcms-appearance-derive-logo-file")).toHaveAttribute(
    "accept",
    "image/png,image/jpeg,image/svg+xml,.svg",
  );
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="40" viewBox="0 0 120 40">' +
    '<rect width="120" height="40" fill="#0f766e"/><circle cx="20" cy="20" r="12" fill="#ffffff"/></svg>';
  await page.getByTestId("qcms-appearance-derive-logo-file").setInputFiles({
    name: "mark.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from(svg),
  });
  await expect(page.getByTestId("qcms-appearance-derive-logo-state")).toHaveText(
    "Showing the logo you uploaded.",
    { timeout: 60_000 },
  );
  await useLook(page);
  const logo = surface(page).getByTestId("qcms-preview-brand").locator("img");
  await expect(logo).toBeVisible({ timeout: 60_000 });
  await expect(logo).toHaveAttribute(
    "src",
    new RegExp(`/forms/${formId}/logos/[0-9a-f]{64}$`, "u"),
  );
});

test("reads a pasted screenshot in the browser and sends no image anywhere", async ({ page }) => {
  test.setTimeout(300_000);
  const uploads: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && (request.postDataBuffer()?.byteLength ?? 0) > 100_000) {
      uploads.push(request.url());
    }
  });

  await openBuilder(page);
  await openDrawer(page);
  await openImport(page);
  const section = page.getByTestId("qcms-appearance-image");
  await expect(section).toBeVisible();
  await expect(section).toContainText("From a screenshot");

  // A page-shaped screenshot: a white page, dark text, a brand band and a smaller second one.
  await section.focus();
  await section.evaluate(
    async (element, bands) => {
      const canvas = document.createElement("canvas");
      canvas.width = 200;
      canvas.height = 200;
      const context = canvas.getContext("2d");
      if (context === null) throw new Error("no canvas context");
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, 200, 200);
      context.fillStyle = bands.accent;
      context.fillRect(0, 0, 200, 60);
      context.fillStyle = bands.second;
      context.fillRect(0, 170, 200, 30);
      context.fillStyle = "#111111";
      context.fillRect(10, 90, 180, 40);
      const blob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob(resolve, "image/png");
      });
      if (blob === null) throw new Error("no blob");
      const transfer = new DataTransfer();
      transfer.items.add(new File([blob], "site.png", { type: "image/png" }));
      element.dispatchEvent(
        new ClipboardEvent("paste", { clipboardData: transfer, bubbles: true, cancelable: true }),
      );
    },
    { accent: PASTED_ACCENT, second: PASTED_SECOND },
  );

  const offered = page.getByTestId("qcms-appearance-derive-candidates");
  await expect(offered).toBeVisible({ timeout: 60_000 });
  await expect(importer(page)).toHaveAttribute("data-step", "review");
  await expect(offered.getByRole("radio").first()).toBeChecked();
  await expect(offered.getByRole("radio").first()).toHaveAccessibleName(PASTED_ACCENT);
  await expect(offered).toContainText(PASTED_SECOND);
  await expect.poll(() => token(surface(page), "--color-primary")).toBe(PASTED_ACCENT);
  await expect(page.getByTestId("qcms-appearance-theme-menu")).toContainText("Not saved");
  await axeClean(page, "the drawer with a pasted screenshot");

  expect(uploads, "the image was sent somewhere").toEqual([]);
  await useLook(page);

  await expect(page.getByTestId("qcms-appearance-status")).toHaveText("Saved to the draft.");
  expect(await storedPrimary(page)).toBe(PASTED_ACCENT);
});

test("says why a refused address and a page with no colour gave no theme", async ({ page }) => {
  test.setTimeout(300_000);
  await openBuilder(page);
  await openDrawer(page);

  await derive(page, REFUSED_SITE);
  const refused = page.getByTestId("qcms-appearance-derive-error");
  await expect(refused).toBeVisible({ timeout: 60_000 });
  await expect(refused).toContainText("Could not read a theme from that address");
  await expect(page.getByTestId("qcms-appearance-derive-candidates")).toHaveCount(0);
  await axeClean(page, "the import dialog after a refused address");

  await derive(page, NO_COLOUR_SITE);
  await expect(page.getByTestId("qcms-appearance-derive-error")).toContainText(
    "declares no colour a theme could start from",
    { timeout: 60_000 },
  );
  await expect(page.getByTestId("qcms-appearance-derive-candidates")).toHaveCount(0);
});

test("the drawer offers no import or edit on a locked workspace", async ({ page }) => {
  test.setTimeout(300_000);
  await openBuilder(page);
  await page.goto(`/workspaces/${WORKSPACE_ID}/settings`);
  await waitForHydration(page);
  await lock(page).click();
  await expect(page.getByText("Appearance is locked for this workspace.")).toBeVisible();

  // The workspace is shared with every test after this one, so the unlock is not optional.
  try {
    await page.goto(`/forms/${formId}/build`);
    await waitForHydration(page);
    await openDrawer(page);
    const reason = page.getByTestId("qcms-appearance-locked");
    const reasonId = (await reason.getAttribute("id")) ?? "";
    for (const open of ["qcms-appearance-import-open", "qcms-appearance-edit-open"]) {
      const button = page.getByTestId(open);
      if ((await button.count()) === 0) continue;
      await expect(button).toBeDisabled();
      await expect(button).toHaveAttribute("aria-describedby", new RegExp(reasonId, "u"));
    }
    await expect(page.getByTestId("qcms-appearance-import-open")).toBeDisabled();
  } finally {
    await page.goto(`/workspaces/${WORKSPACE_ID}/settings`);
    await waitForHydration(page);
    await lock(page).click();
    await expect(page.getByText("Appearance is unlocked for this workspace.")).toBeVisible();
  }
});

test("reads the address typed on a confirmed card, once, and keeps the look", async ({ page }) => {
  test.setTimeout(600_000);
  await openBuilder(page);
  await say(page, "#qcms-fake:propose-theme-derive make this look like our own site");
  await expect(card(page)).toBeVisible({ timeout: 60_000 });
  await expect(card(page)).toContainText("Read a website for a theme");
  await expect(card(page)).toContainText("No theme is saved and the form does not change.");

  // No step carries an address, so the card starts empty and Confirm starts closed.
  const typed = card(page).getByTestId("qcms-acard-typed-input");
  await expect(typed).toHaveValue("");
  await expect(card(page).getByTestId("qcms-acard-typed-echo")).toHaveCount(0);
  await expect(confirmOnCard(page)).toBeDisabled();

  await fillStable(typed, SITE);
  const oneLine = await boxHeight(echo(page));
  await fillStable(typed, LONG_SITE);
  await expect(echo(page)).toHaveText(LONG_SITE);
  expect(
    await boxHeight(echo(page)),
    "a long address should wrap rather than hide its host",
  ).toBeGreaterThan(oneLine);
  expect(
    await echo(page).evaluate((element) => ({
      wrap: getComputedStyle(element).overflowWrap,
      across: element.scrollWidth - element.clientWidth,
    })),
  ).toEqual({ wrap: "anywhere", across: 0 });

  await fillStable(typed, "brand.example");
  await expect(confirmOnCard(page)).toBeDisabled();
  await fillStable(typed, "http://brand.example/");
  await expect(confirmOnCard(page)).toBeDisabled();
  await fillStable(typed, SITE);
  await expect(confirmOnCard(page)).toBeEnabled();

  const before = await deriveContacts();
  await confirmOnCard(page).click();
  await expect(importer(page)).toHaveAttribute("data-step", "review", { timeout: 60_000 });
  await expect(
    page.getByTestId("qcms-appearance-derive-candidates").getByRole("radio").first(),
  ).toHaveAccessibleName(SITE_ACCENT);
  await expect(page.getByTestId("qcms-appearance-theme-menu")).toContainText("Not saved");
  const read = await deriveContacts();
  expect(read, "the confirmed address was read").toBeGreaterThan(before);
  await axeClean(page, "the import dialog a confirmed card handed an address");
  await useLook(page);

  await say(page, `#qcms-fake:propose-theme-save keep this #qcms-fake-new:${RUN}`);
  await expect(card(page)).toContainText(CARD_THEME_NAME, { timeout: 60_000 });
  await confirmOnCard(page).click();
  const name = page.getByTestId("qcms-appearance-theme-name");
  await expect(name).toBeVisible();
  await expect(name).toHaveValue(CARD_THEME_NAME);
  await page.getByTestId("qcms-appearance-theme-save").click();
  await expect(page.getByText(`${CARD_THEME_NAME} is a workspace theme now.`)).toBeVisible({
    timeout: 60_000,
  });

  // Both hand-offs are spent: the drawer unmounts on close and acts on neither again.
  await page.getByTestId("qcms-rail-toggle").click();
  await expect(drawer(page)).toHaveCount(0);
  await openDrawer(page);
  await expect(importer(page)).toHaveCount(0);
  await expect(page.getByTestId("qcms-appearance-derive-candidates")).toHaveCount(0);
  await expect(page.getByTestId("qcms-appearance-theme-name")).toHaveCount(0);
  expect(await deriveContacts(), "reopening the drawer read the site again").toBe(read);
});

test("reads a derived look at a phone's width", async ({ page }) => {
  test.setTimeout(600_000);
  await admin.signIn(page);
  await draftForm(page);
  const values = page.getByTestId("qcms-appearance-derive-candidates");

  // The result is a column of pairs, so it reads at a phone's width without scrolling across.
  for (const width of [320, 375]) {
    await page.setViewportSize({ width, height: 900 });
    await openPreviewPane(page);
    await openDrawer(page);
    await derive(page, SITE);
    await expect(values).toBeVisible({ timeout: 60_000 });
    await expect(values).toContainText(SITE_ACCENT);
    expect(
      await values.evaluate((element) => element.scrollWidth - element.clientWidth),
      `the derive result overflowed at ${String(width)}`,
    ).toBeLessThanOrEqual(1);
    await useLook(page);
    await expect(page.getByTestId("qcms-appearance-theme-menu")).toContainText("Not saved");
  }
  await page.setViewportSize({ width: 1440, height: 900 });
});

test("applies the assistant's appearance edit to the draft, with its own Undo", async ({
  page,
}) => {
  test.setTimeout(600_000);
  await openBuilder(page);
  const was = await token(surface(page), "--color-primary");

  await say(page, "#qcms-fake:builder-appearance give it our brand colour");
  const edits = page.getByTestId("qcms-builder-edit");
  await expect(edits).toHaveCount(1, { timeout: 60_000 });
  await expect(edits.nth(0)).toHaveAttribute("data-state", "applied", { timeout: 60_000 });
  await expect(edits.nth(0)).toContainText("Changed how it looks");
  await expect(card(page)).toHaveCount(0);

  // The open preview follows the draft the turn left, with no reload of its own.
  await expect.poll(() => token(surface(page), "--color-primary")).toBe("#2e7d32");

  await edits.nth(0).getByRole("button", { name: /^Undo/u }).click();
  await expect(edits.nth(0)).toHaveAttribute("data-state", "undone", { timeout: 60_000 });
  await expect.poll(() => token(surface(page), "--color-primary")).toBe(was);

  // The Undo reached the draft itself, not only this page.
  expect(await storedPrimary(page)).toBe(was);
});
