import { expect, test } from "../../portal/e2e/support/gates.js";

import { createTestAdmin, uniqueAdminEmail } from "./support/admin-account.js";
import { fillStable, workerAdmin } from "./support/flow.js";
import { field } from "./support/forms.js";
import { waitForHydration } from "./support/hydration.js";
import { t } from "../lib/i18n/index.js";

const EMAIL = uniqueAdminEmail("newform");
const RUN = Date.now().toString(36);

const admin = workerAdmin(EMAIL);

test.beforeAll(async () => {
  await createTestAdmin(EMAIL);
});

test("the title fills in the short name until the author edits it", async ({ page }) => {
  await admin.signIn(page);
  await page.goto("/forms/new");
  await waitForHydration(page);

  const title = field(page, t("forms.create.formTitle"));
  const short = field(page, t("forms.create.slug"));
  const id = page.getByTestId("qcms-new-form-id");

  await title.pressSequentially("Équipe Née: Sign-up!");
  await expect(short).toHaveValue("equipe-nee-sign-up");
  await expect(id).toContainText("frm_equipe_nee_sign_up");
  await expect(title, "filling the short name leaves focus where the author types").toBeFocused();

  await fillStable(short, "team-signup");
  await title.pressSequentially(" Spring");
  await expect(short, "an edited short name stops following").toHaveValue("team-signup");

  await short.fill("");
  await title.pressSequentially(" 2027");
  await expect(short, "a cleared one follows again").toHaveValue("equipe-nee-sign-up-spring-2027");

  await title.fill("日本語のフォーム");
  await expect(short, "a title with no Latin letter leaves the field to the author").toHaveValue(
    "",
  );
  await expect(id).toContainText(t("forms.create.idPending"));
});

test("a taken short name is refused on its field, and every value stays", async ({ page }) => {
  await admin.signIn(page);
  const slug = `taken-${RUN}`;

  for (const attempt of [1, 2]) {
    await page.goto("/forms/new");
    await waitForHydration(page);
    await fillStable(field(page, t("forms.create.formTitle")), `Taken ${RUN}`);
    await fillStable(field(page, t("forms.create.slug")), slug);
    await fillStable(field(page, t("forms.create.locale")), "fr");
    await expect(page.getByText(/Written in French/u)).toBeVisible();
    const submit = page.getByRole("button", { name: t("forms.create.submit") });
    if (attempt === 1) {
      await Promise.all([page.waitForURL(/\/forms\/frm_/u), submit.click()]);
      continue;
    }
    await submit.click();
    const short = field(page, t("forms.create.slug"));
    await expect(short).toHaveAttribute("aria-invalid", "true");
    await expect(short).toBeFocused();
    await expect(page.getByText(t("forms.error.idTaken"))).toBeVisible();
    await expect(short).toHaveValue(slug);
    await expect(field(page, t("forms.create.formTitle"))).toHaveValue(`Taken ${RUN}`);
    await expect(field(page, t("forms.create.locale"))).toHaveValue("fr");

    await fillStable(short, `${slug}-2`);
    await expect(short, "the refusal clears once the value changes").not.toHaveAttribute(
      "aria-invalid",
      "true",
    );
    await Promise.all([page.waitForURL(/\/forms\/frm_/u), submit.click()]);
  }
});

test("the assistant's way in is one secondary link above the form", async ({ page }) => {
  await admin.signIn(page);
  await page.goto("/forms/new");
  await waitForHydration(page);

  const entry = page.getByRole("link", { name: t("forms.create.assistantOpen") });
  await expect(entry).toHaveClass(/qcms-button-link--secondary/u);
  const primaries = page.locator("main .qcms-button-link:not(.qcms-button-link--secondary)");
  await expect(primaries).toHaveCount(0);
  await expect(page.getByRole("button", { name: t("forms.create.submit") })).toBeVisible();
});
