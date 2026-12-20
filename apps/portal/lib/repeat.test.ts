import type { A2UIStepDocument } from "@roonga/qcms-ui";
import { describe, expect, it } from "vitest";

import { groupLabel } from "./repeat";

const STEP = {
  stepId: "stp_fleet",
  root: {
    type: "Form",
    children: [
      {
        type: "RepeatGroup",
        props: { groupId: "grp_vehicles", label: "Vehicles", instanceLabel: "Vehicle {n}" },
        children: [],
      },
    ],
  },
} as unknown as A2UIStepDocument;

describe("groupLabel", () => {
  it("reads a repeating group\x27s own label from the step", () => {
    expect(groupLabel(STEP, "grp_vehicles")).toBe("Vehicles");
  });

  it("names nothing for a group the step does not hold", () => {
    expect(groupLabel(STEP, "grp_elsewhere")).toBeUndefined();
    expect(groupLabel(STEP, undefined)).toBeUndefined();
    expect(groupLabel(null, "grp_vehicles")).toBeUndefined();
  });
});
