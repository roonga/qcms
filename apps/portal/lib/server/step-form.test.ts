import { describe, expect, it } from "vitest";

import { decodeStepForm } from "./step-form";

function form(...pairs: [string, string][]): FormData {
  const fd = new FormData();
  for (const [name, value] of pairs) fd.append(name, value);
  return fd;
}

describe("decodeStepForm (task 044 transport decoding)", () => {
  it("decodes a radio 'true'/'false' to a JSON boolean", () => {
    const { answers } = decodeStepForm(form(["__qk__q_bool", "radio"], ["q_bool", "true"]));
    expect(answers).toEqual([{ questionId: "q_bool", value: true }]);

    const no = decodeStepForm(form(["__qk__q_bool", "radio"], ["q_bool", "false"]));
    expect(no.answers).toEqual([{ questionId: "q_bool", value: false }]);
  });

  it("keeps a radio OptionId (singleChoice) as a string", () => {
    const { answers } = decodeStepForm(form(["__qk__q_c", "radio"], ["q_c", "opt_standard"]));
    expect(answers).toEqual([{ questionId: "q_c", value: "opt_standard" }]);
  });

  it("coerces a number field with Number()", () => {
    const { answers } = decodeStepForm(form(["__qk__q_n", "number"], ["q_n", "10"]));
    expect(answers).toEqual([{ questionId: "q_n", value: 10 }]);
  });

  it("collects a multiChoice into a string array", () => {
    const { answers } = decodeStepForm(
      form(["__qk__q_m", "multi"], ["q_m", "opt_a"], ["q_m", "opt_b"]),
    );
    expect(answers).toEqual([{ questionId: "q_m", value: ["opt_a", "opt_b"] }]);
  });

  it("keeps a string/date field as-is", () => {
    const { answers } = decodeStepForm(form(["__qk__q_d", "string"], ["q_d", "2026-07-22"]));
    expect(answers).toEqual([{ questionId: "q_d", value: "2026-07-22" }]);
  });

  it("skips an unanswered field (absent or blank), never posting it", () => {
    const { answers } = decodeStepForm(
      form(["__qk__q_n", "number"], ["q_n", ""], ["__qk__q_t", "string"], ["q_t", ""]),
    );
    expect(answers).toEqual([]);
  });

  it("forwards the honeypot decoy (no kind tag) into extras, not answers", () => {
    const { answers, extras } = decodeStepForm(
      form(["__qk__q_bool", "radio"], ["q_bool", "true"], ["website", "spam-bot"]),
    );
    expect(answers).toEqual([{ questionId: "q_bool", value: true }]);
    expect(extras).toEqual({ website: "spam-bot" });
  });

  it("carries an empty honeypot too (a clean submit forwards website='')", () => {
    const { extras } = decodeStepForm(form(["website", ""]));
    expect(extras).toEqual({ website: "" });
  });

  it("does no validation: a non-numeric number decodes to NaN for the API to reject", () => {
    const { answers } = decodeStepForm(form(["__qk__q_n", "number"], ["q_n", "abc"]));
    expect(answers).toHaveLength(1);
    expect(Number.isNaN(answers[0]?.value)).toBe(true);
  });
});

describe("decodeStepForm: a marked field submitted empty is a retraction (issue #127)", () => {
  it("decodes an emptied MARKED text field to a null retraction", () => {
    const { answers } = decodeStepForm(
      form(["__qk__q_t", "string"], ["__qa__q_t", "1"], ["q_t", ""]),
    );
    expect(answers).toEqual([{ questionId: "q_t", value: null }]);
  });

  it("ignores the SAME empty post when the field is not marked", () => {
    const { answers } = decodeStepForm(form(["__qk__q_t", "string"], ["q_t", ""]));
    expect(answers).toEqual([]);
  });

  it("decodes an emptied MARKED multiChoice to a retraction, though it posts nothing at all", () => {
    const { answers } = decodeStepForm(form(["__qk__q_m", "multi"], ["__qa__q_m", "1"]));
    expect(answers).toEqual([{ questionId: "q_m", value: null }]);
  });

  it("ignores an all-unchecked multiChoice that was never answered", () => {
    const { answers } = decodeStepForm(form(["__qk__q_m", "multi"]));
    expect(answers).toEqual([]);
  });

  it("posts the VALUE, not a retraction, when a marked field still carries one", () => {
    const { answers } = decodeStepForm(
      form(["__qk__q_t", "string"], ["__qa__q_t", "1"], ["q_t", "Ada"]),
    );
    expect(answers).toEqual([{ questionId: "q_t", value: "Ada" }]);
  });

  it("retracts a marked radio and a marked number that arrive empty, on the same rule", () => {
    const { answers } = decodeStepForm(
      form(
        ["__qk__q_r", "radio"],
        ["__qa__q_r", "1"],
        ["__qk__q_n", "number"],
        ["__qa__q_n", "1"],
        ["q_n", "   "],
      ),
    );
    expect(answers).toEqual([
      { questionId: "q_r", value: null },
      { questionId: "q_n", value: null },
    ]);
  });

  it("never treats a marker as an answer field or as a honeypot extra", () => {
    const { answers, extras } = decodeStepForm(
      form(["__qa__q_ghost", "1"], ["website", ""], ["__qk__q_t", "string"], ["q_t", "Ada"]),
    );
    expect(answers).toEqual([{ questionId: "q_t", value: "Ada" }]);
    expect(extras).toEqual({ website: "" });
  });

  it("mixes a retraction and a live answer in one whole-step post, in field order", () => {
    const { answers } = decodeStepForm(
      form(
        ["__qk__q_a", "string"],
        ["__qa__q_a", "1"],
        ["q_a", ""],
        ["__qk__q_b", "string"],
        ["q_b", "kept"],
      ),
    );
    expect(answers).toEqual([
      { questionId: "q_a", value: null },
      { questionId: "q_b", value: "kept" },
    ]);
  });
});

describe("decodeStepForm reports the questions the form asked (issue #920)", () => {
  it("lists every kind-tagged field in document order, valued or not", () => {
    const { fields, answers } = decodeStepForm(
      form(
        ["__qk__q_full_name", "string"],
        ["q_full_name", "Ada Lovelace"],
        ["__qk__q_dob", "string"],
        ["q_dob", ""],
        ["__qk__q_conditions", "multi"],
        ["website", ""],
      ),
    );
    expect(fields).toEqual(["q_full_name", "q_dob", "q_conditions"]);
    expect(answers).toEqual([{ questionId: "q_full_name", value: "Ada Lovelace" }]);
  });

  it("excludes the honeypot and any other untagged field", () => {
    const { fields, extras } = decodeStepForm(form(["website", "spam"], ["__qk__q_a", "string"]));
    expect(fields).toEqual(["q_a"]);
    expect(extras).toEqual({ website: "spam" });
  });

  it("is empty for a post with no answer fields at all", () => {
    expect(decodeStepForm(form(["website", ""])).fields).toEqual([]);
  });
});

describe("the roster operation, the fourth reserved name (task 073, ADR-43)", () => {
  it("decodes the pressed Add button", () => {
    const { rosterOp, answers } = decodeStepForm(
      form(["__qk__q_t", "string"], ["q_t", "Ada"], ["__qop", "add:grp_vehicles:op_7f3"]),
    );
    expect(rosterOp).toEqual({ op: "add", groupId: "grp_vehicles", token: "op_7f3" });
    expect(answers).toEqual([{ questionId: "q_t", value: "Ada" }]);
  });

  it("decodes the pressed Remove button, instance and all", () => {
    const { rosterOp } = decodeStepForm(form(["__qop", "remove:grp_vehicles:ins_7k2:op_7f3"]));
    expect(rosterOp).toEqual({
      op: "remove",
      groupId: "grp_vehicles",
      instanceId: "ins_7k2",
      token: "op_7f3",
    });
  });

  it("is absent on an ordinary Continue", () => {
    expect(decodeStepForm(form(["__qk__q_t", "string"], ["q_t", "Ada"])).rosterOp).toBeUndefined();
  });

  it("never lands in extras and is never read as an answer", () => {
    const { extras, answers, fields } = decodeStepForm(
      form(["__qop", "add:grp_vehicles:op_7f3"], ["website", ""]),
    );
    expect(extras).toEqual({ website: "" });
    expect(answers).toEqual([]);
    expect(fields).toEqual([]);
  });

  it("drops a value that is not exactly the shape the buttons write", () => {
    for (const hostile of ["", "add", "add:grp:op:extra", "remove:grp:op_7f3", "drop:grp:op_7f3"]) {
      expect(decodeStepForm(form(["__qop", hostile])).rosterOp, hostile).toBeUndefined();
    }
  });

  it("takes the first of two, which a browser cannot produce", () => {
    const { rosterOp } = decodeStepForm(
      form(["__qop", "add:grp_a:op_1"], ["__qop", "add:grp_b:op_2"]),
    );
    expect(rosterOp).toEqual({ op: "add", groupId: "grp_a", token: "op_1" });
  });

  it("carries instance-qualified field names through unchanged", () => {
    const { answers, fields } = decodeStepForm(
      form(
        ["__qk__ins_7k2/q_plate", "string"],
        ["ins_7k2/q_plate", "ABC123"],
        ["__qk__ins_9m4/q_plate", "string"],
        ["__qa__ins_9m4/q_plate", "1"],
        ["ins_9m4/q_plate", ""],
      ),
    );
    expect(fields).toEqual(["ins_7k2/q_plate", "ins_9m4/q_plate"]);
    expect(answers).toEqual([
      { questionId: "ins_7k2/q_plate", value: "ABC123" },
      { questionId: "ins_9m4/q_plate", value: null },
    ]);
  });
});

describe("decodeStepForm: the no-JS date's three parts (Code Owner, 2026-10-19)", () => {
  it("joins the day, month and year boxes into the ISO day, whatever order they posted in", () => {
    const decoded = decodeStepForm(
      form(
        ["__qdm__q_dob", "5"],
        ["__qdd__q_dob", "17"],
        ["__qdy__q_dob", "1990"],
        ["__qk__q_dob", "date"],
      ),
    );
    expect(decoded.answers).toEqual([{ questionId: "q_dob", value: "1990-05-17" }]);
    expect(decoded.fields).toEqual(["q_dob"]);
    expect(decoded.extras).toEqual({});
  });

  it("reads three blank boxes as absence, and as a retraction when marked answered", () => {
    const blank: [string, string][] = [
      ["__qdd__q_dob", ""],
      ["__qdm__q_dob", ""],
      ["__qdy__q_dob", ""],
      ["__qk__q_dob", "date"],
    ];
    expect(decodeStepForm(form(...blank)).answers).toEqual([]);
    const cleared = decodeStepForm(form(...blank, ["__qa__q_dob", "1"]));
    expect(cleared.answers).toEqual([{ questionId: "q_dob", value: null }]);
    expect(cleared.cleared).toEqual({ q_dob: "date" });
  });

  it("passes a partial date through for the API to refuse rather than judging it", () => {
    const decoded = decodeStepForm(
      form(
        ["__qdd__q_dob", "5"],
        ["__qdm__q_dob", ""],
        ["__qdy__q_dob", "1990"],
        ["__qk__q_dob", "date"],
      ),
    );
    expect(decoded.answers).toEqual([{ questionId: "q_dob", value: "1990--05" }]);
  });

  it("still decodes the earlier single-field shape under the `string` kind", () => {
    const decoded = decodeStepForm(form(["q_dob", "1990-05-17"], ["__qk__q_dob", "string"]));
    expect(decoded.answers).toEqual([{ questionId: "q_dob", value: "1990-05-17" }]);
  });
});

// A browser posts nothing for an unticked box, so the answered marker is the only
// evidence that the respondent touched the question at all (ADR-36).
describe("the consent kind (a lone checkbox)", () => {
  it("decodes a ticked box to true", () => {
    const decoded = decodeStepForm(form(["__qk__q_terms", "consent"], ["q_terms", "true"]));
    expect(decoded.answers).toEqual([{ questionId: "q_terms", value: true }]);
    expect(decoded.cleared).toEqual({});
  });

  it("reads an absent value with the answered marker as a retraction", () => {
    const decoded = decodeStepForm(form(["__qk__q_terms", "consent"], ["__qa__q_terms", "1"]));
    expect(decoded.answers).toEqual([{ questionId: "q_terms", value: null }]);
    expect(decoded.cleared).toEqual({ q_terms: "consent" });
  });

  it("leaves an absent value with no marker untouched", () => {
    const decoded = decodeStepForm(form(["__qk__q_terms", "consent"]));
    expect(decoded.answers).toEqual([]);
    expect(decoded.cleared).toEqual({});
    expect(decoded.fields).toEqual(["q_terms"]);
  });

  it("reads a crafted false as not agreed, never as agreement", () => {
    const decoded = decodeStepForm(
      form(["__qk__q_terms", "consent"], ["__qa__q_terms", "1"], ["q_terms", "false"]),
    );
    expect(decoded.answers).toEqual([{ questionId: "q_terms", value: null }]);
    expect(decoded.cleared).toEqual({ q_terms: "consent" });
  });

  it("reads a crafted value that is not the box's own as not agreed", () => {
    const decoded = decodeStepForm(
      form(["__qk__q_terms", "consent"], ["__qa__q_terms", "1"], ["q_terms", "on"]),
    );
    expect(decoded.answers).toEqual([{ questionId: "q_terms", value: null }]);
  });

  it("leaves a crafted false with no marker untouched rather than agreed", () => {
    const decoded = decodeStepForm(form(["__qk__q_terms", "consent"], ["q_terms", "false"]));
    expect(decoded.answers).toEqual([]);
  });

  it("reads a repeated field pairing the box's value with another as not agreed", () => {
    const decoded = decodeStepForm(
      form(
        ["__qk__q_terms", "consent"],
        ["__qa__q_terms", "1"],
        ["q_terms", "true"],
        ["q_terms", "false"],
      ),
    );
    expect(decoded.answers).toEqual([{ questionId: "q_terms", value: null }]);
    expect(decoded.cleared).toEqual({ q_terms: "consent" });
  });

  it("reads a repeated field of the box's own value twice as not agreed", () => {
    const decoded = decodeStepForm(
      form(
        ["__qk__q_terms", "consent"],
        ["__qa__q_terms", "1"],
        ["q_terms", "true"],
        ["q_terms", "true"],
      ),
    );
    expect(decoded.answers).toEqual([{ questionId: "q_terms", value: null }]);
  });
});

describe("the step intent (the label the native form rendered)", () => {
  it("reads Submit only from the exact value", () => {
    expect(decodeStepForm(form(["__qintent", "submit"])).intent).toBe("submit");
    expect(decodeStepForm(form(["__qintent", "continue"])).intent).toBe("continue");
    expect(decodeStepForm(form(["__qintent", "Submit"])).intent).toBe("continue");
  });

  it("reads a post with no intent as Continue", () => {
    expect(decodeStepForm(form(["__qk__q_n", "number"], ["q_n", "3"])).intent).toBe("continue");
  });

  it("takes the first of two, which a browser cannot produce", () => {
    const decoded = decodeStepForm(form(["__qintent", "continue"], ["__qintent", "submit"]));
    expect(decoded.intent).toBe("continue");
  });

  it("is neither an answer nor an extra forwarded to the submit", () => {
    const decoded = decodeStepForm(form(["__qintent", "submit"], ["website", ""]));
    expect(decoded.answers).toEqual([]);
    expect(decoded.extras).toEqual({ website: "" });
  });
});
