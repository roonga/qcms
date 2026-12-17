import { qualifiedFieldName, removeButtonId, removeCancelId } from "@roonga/qcms-ui/repeat-node";
import { describe, expect, it } from "vitest";

import { rosterPress } from "./remove-confirm";

const GROUP = "grp_vehicles";
const LIVE = "ins_a1";
const ROSTER = [LIVE, "ins_a2"];
const FILLED = { [qualifiedFieldName(LIVE, "q_rep_plate")]: "ABC123" };
const remove = { op: "remove", groupId: GROUP, instanceId: LIVE, token: "op_1" } as const;

describe("a no-JS roster press", () => {
  it("asks before removing a live instance that holds answers", () => {
    expect(rosterPress(remove, FILLED, ROSTER)).toEqual({
      kind: "ask",
      pendingRemoveId: LIVE,
      autofocusId: removeCancelId(LIVE),
    });
  });

  it("removes an empty instance at once, a cleared field counting as empty", () => {
    expect(rosterPress(remove, {}, ROSTER)).toEqual({ kind: "apply" });
    expect(rosterPress(remove, { [qualifiedFieldName(LIVE, "q_rep_plate")]: "" }, ROSTER)).toEqual({
      kind: "apply",
    });
  });

  it("applies a confirmed remove", () => {
    expect(rosterPress({ ...remove, stage: "confirm" }, FILLED, ROSTER)).toEqual({
      kind: "apply",
    });
  });

  it("returns focus to Remove on cancel, writing nothing", () => {
    expect(rosterPress({ ...remove, stage: "cancel" }, FILLED, ROSTER)).toEqual({
      kind: "cancel",
      autofocusId: removeButtonId(LIVE),
    });
  });

  it("sends an instance the session does not hold to the API, which refuses it", () => {
    const foreign = { ...remove, instanceId: "ins_other" };
    const posted = { [qualifiedFieldName("ins_other", "q_rep_plate")]: "XYZ" };
    expect(rosterPress(foreign, posted, ROSTER)).toEqual({ kind: "apply" });
    expect(rosterPress({ ...foreign, stage: "confirm" }, posted, ROSTER)).toEqual({
      kind: "apply",
    });
  });

  it("leaves Add alone", () => {
    expect(rosterPress({ op: "add", groupId: GROUP, token: "op_1" }, FILLED, ROSTER)).toEqual({
      kind: "apply",
    });
  });
});
