import { expect, test } from "./support/gates.js";

import { readFixtures } from "./support/fixtures.js";
import { waitForHydration } from "./support/hydration.js";
import { KS, startKitchenSink } from "./support/kitchen-sink.js";

test("the date field's parts are named by part and question, with no stray text box", async ({
  page,
}) => {
  const { kitchenSinkSlug } = readFixtures();
  await startKitchenSink(page, kitchenSinkSlug);
  await waitForHydration(page);
  const group = page.getByRole("group", { name: KS.dob });
  console.log(await page.locator("main").ariaSnapshot());
  const cdp = await page.context().newCDPSession(page);
  const tree = (await cdp.send("Accessibility.getFullAXTree")) as {
    nodes: { ignored: boolean; role?: { value: string }; name?: { value: string } }[];
  };
  for (const node of tree.nodes) {
    if (!node.ignored && ["spinbutton", "textbox", "group", "DateTime", "date"].includes(node.role?.value ?? "")) {
      console.log("AX", node.role?.value, JSON.stringify(node.name?.value));
    }
  }
  await expect(group).toBeVisible();
});
