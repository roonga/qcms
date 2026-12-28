import { describe, expect, it } from "vitest";

import { environmentLabel } from "@/lib/environment";
import { accessDelta, type GroupGrant } from "@/lib/membership/access-patterns";
import { groupPreviewLines } from "@/lib/membership/group-preview";

const ENVIRONMENTS = ["test", "prod"];
const PROD = environmentLabel("prod");

function grant(roles: readonly string[], environments: readonly string[]): GroupGrant {
  return { id: "tm_a", name: "Authors", roles, environments };
}

function lines(input: {
  readonly before: readonly GroupGrant[];
  readonly after: readonly GroupGrant[];
  readonly people: number;
  readonly editing: boolean;
}): readonly string[] {
  return groupPreviewLines({
    delta: accessDelta(input.before, input.after, ENVIRONMENTS),
    people: input.people,
    editing: input.editing,
    locale: "en-GB",
  });
}

describe("the access group Preview", () => {
  it("names what a group being created would give, and that nobody is in it", () => {
    const said = lines({
      before: [],
      after: [grant(["forms.editor", "forms.publisher"], ["test"])],
      people: 0,
      editing: false,
    });
    expect(said[0]).toBe(
      "People in this group will be able to: View forms; Edit forms; Publish forms in test.",
    );
    expect(said).toContain("Nobody is in this group, so it gives nobody anything yet.");
    expect(said.join(" ")).not.toContain("will also be able to");
  });

  it("says what the people in a group gain, and how many of them", () => {
    expect(
      lines({
        before: [grant(["responses.viewer"], ["test"])],
        after: [grant(["responses.viewer"], ["test", "prod"])],
        people: 3,
        editing: true,
      }),
    ).toEqual([
      `People in this group will also be able to: View responses in ${PROD}.`,
      "3 people gain it.",
    ]);
  });

  it("counts one person in the singular", () => {
    expect(
      lines({
        before: [grant(["responses.viewer"], ["test"])],
        after: [grant(["responses.viewer"], ["test", "prod"])],
        people: 1,
        editing: true,
      }),
    ).toContain("1 person gains it.");
  });

  it("says erasure cannot be undone when Erase responses is among the gains", () => {
    const said = lines({
      before: [],
      after: [grant(["responses.eraser"], ["prod"])],
      people: 2,
      editing: true,
    });
    expect(said[0]).toBe(`People in this group will also be able to: Erase responses in ${PROD}.`);
    expect(said).toContain("This cannot be undone.");
  });

  it("names what the people in a group lose", () => {
    const said = lines({
      before: [grant(["responses.viewer"], ["test", "prod"])],
      after: [grant(["responses.viewer"], ["test"])],
      people: 2,
      editing: true,
    });
    expect(said[0]).toBe(
      `People in this group will no longer be able to: View responses in ${PROD}.`,
    );
    expect(said.join(" ")).not.toContain("gain it");
  });

  it("says a change that moves nothing moves nothing", () => {
    const kept = grant(["forms.editor"], []);
    expect(lines({ before: [kept], after: [kept], people: 4, editing: true })).toEqual([
      "What they can do does not change.",
    ]);
  });
});
