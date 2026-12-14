import { expect, test } from "../../portal/e2e/support/gates.js";

import { createTestAdmin, uniqueAdminEmail } from "./support/admin-account.js";
import { fillStable, warmSignIn } from "./support/flow.js";

const EMAIL = uniqueAdminEmail("refusal");

test.beforeAll(async () => {
  await createTestAdmin(EMAIL);
});

// The failure redirect is value-free on purpose (SEC-1, SEC-8), so the address cannot travel
// in a URL; keeping it is the hydrated form's job, and only a browser runs that path.
test("a refused sign-in keeps the address and empties the password (issue #1088)", async ({
  page,
  browserGuard,
}) => {
  // The refusal under test is the 401 itself; every other fault still fails the console gate.
  browserGuard.expectRequestFailure({ status: 401, url: /\/sign-in\/submit$/ });

  await warmSignIn(page);
  await fillStable(page.getByLabel("Email"), EMAIL);
  await fillStable(page.getByLabel("Password"), "not-the-password-of-this-account");

  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
  // Ends at the path: a refusal neither navigates nor puts the address in a query.
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.getByLabel("Email")).toHaveValue(EMAIL);
  await expect(page.getByLabel("Password")).toHaveValue("");
});
