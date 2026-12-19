import { expect, test } from "./support/gates.js";

import { readFixtures } from "./support/fixtures.js";
import { waitForHydration } from "./support/hydration.js";
import { KS, startKitchenSink } from "./support/kitchen-sink.js";

test("the date field names each part with its question and exposes no other text box", async ({
  page,
}) => {
  const { kitchenSinkSlug } = readFixtures();
  await startKitchenSink(page, kitchenSinkSlug);
  await waitForHydration(page);

  const group = page.getByRole("group", { name: KS.dob, exact: true });
  await expect(group.getByRole("spinbutton")).toHaveCount(3);
  for (const part of ["day", "month", "year"]) {
    await expect(
      group.getByRole("spinbutton", { name: `${part}, ${KS.dob}`, exact: true }),
    ).toHaveCount(1);
  }
  await expect(group.getByRole("textbox")).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "q_dob" })).toHaveCount(0);
});
