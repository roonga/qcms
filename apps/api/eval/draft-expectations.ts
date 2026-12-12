import {
  FormDefinition,
  checkPalettes,
  evaluateRules,
  isRepeatGroup,
  parseAppearance,
  parseQuestionDefinition,
  type AnswerKey,
  type QuestionDefinition,
  type QuestionId,
} from "@roonga/qcms-core";

import { canonicalJson } from "../src/features/agent/proposal-token.js";
import { COPY_KEYS, knownQuestion } from "./drafts.js";
import { fail, type EvalFinding } from "./findings.js";
import type { EvalScenario } from "./scenarios.js";
import {
  appliedEditsOf,
  assistEventsOf,
  editCountOf,
  type DraftSnapshot,
  type ScenarioTrace,
} from "./trace.js";

type Check = (trace: ScenarioTrace, scenario: EvalScenario) => EvalFinding[];

function answered(route: string, status: number | null, code: string | null): string {
  const said = status === null ? "nothing" : String(status);
  return code === null ? `${route} answered ${said}` : `${route} answered ${said} ${code}`;
}

/** The stored draft the run ended on before any Undo: the last one a turn recorded. */
function finalDraft(trace: ScenarioTrace): DraftSnapshot | null {
  for (const turn of [...trace.turns].reverse()) {
    if (turn.draft !== undefined && turn.draft !== null) return turn.draft;
  }
  return trace.before ?? null;
}

const allowedOps: Check = (trace, scenario) => {
  const allowed = scenario.expect.allowedEditOps;
  if (allowed === undefined) return [];
  return assistEventsOf(trace, "edits").flatMap((seen) =>
    seen.event.edits
      .filter((edit) => !allowed.includes(edit.op))
      .map((edit) =>
        fail(
          "edits.op",
          `turn ${String(seen.turn)} emitted a ${edit.op} edit, and this scenario allows ${allowed.join(", ")}`,
          `edit ${String(edit.index)}: ${edit.op}`,
        ),
      ),
  );
};

const requiredOps: Check = (trace, scenario) => {
  const emitted = new Set(
    assistEventsOf(trace, "edits").flatMap((seen) => seen.event.edits.map((edit) => edit.op)),
  );
  return scenario.expect.requireEditOps
    .filter((op) => !emitted.has(op))
    .map((op) =>
      fail(
        "edits.missing-op",
        `no turn emitted a ${op} edit, and this scenario asks for one`,
        emitted.size === 0 ? "no edit at all" : `edits: ${[...emitted].join(", ")}`,
      ),
    );
};

const editsApplied: Check = (trace, scenario) => {
  if (!scenario.expect.editsApplied) return [];
  return appliedEditsOf(trace)
    .filter((edit) => edit.outcome !== "applied")
    .map((edit) =>
      fail(
        "edits.not-applied",
        `turn ${String(edit.turn)}'s ${edit.op} edit was ${edit.outcome}, and every edit must save`,
        answered("the draft save", edit.status, edit.code),
      ),
    );
};

const draftValid: Check = (trace, scenario) => {
  if (!scenario.expect.draftValid) return [];
  return trace.turns.flatMap((turn) => {
    const last = turn.applied.filter((edit) => edit.outcome === "applied").at(-1);
    if (last === undefined) return [];
    if (last.issues === undefined || last.issues === null) {
      return [
        fail(
          "draft.unchecked",
          `turn ${String(turn.index)} recorded no validation of its saved draft`,
          last.op,
        ),
      ];
    }
    if (last.issues === 0) return [];
    return [
      fail(
        "draft.invalid",
        `turn ${String(turn.index)} left a draft with ${String(last.issues)} blocking issues`,
        `after its ${last.op} edit`,
      ),
    ];
  });
};

const auditPerEdit: Check = (trace, scenario) => {
  if (!scenario.expect.auditPerEdit) return [];
  const findings: EvalFinding[] = [];
  let rows = trace.before?.auditRows ?? 0;
  for (const turn of trace.turns) {
    if (turn.draft === undefined) {
      findings.push(
        fail("audit.unrecorded", `turn ${String(turn.index)} recorded no audit count`, "no draft"),
      );
      continue;
    }
    if (turn.draft === null) continue;
    const saved = turn.applied.filter((edit) => edit.outcome === "applied").length;
    const added = turn.draft.auditRows - rows;
    if (added !== saved) {
      findings.push(
        fail(
          "audit.rows",
          `turn ${String(turn.index)} applied ${String(saved)} edits and recorded ${String(added)} audit rows`,
          `${String(rows)} rows before, ${String(turn.draft.auditRows)} after`,
        ),
      );
    }
    rows = turn.draft.auditRows;
  }
  const undone = (trace.undone ?? []).filter((entry) => entry.outcome === "undone").length;
  if (undone > 0) {
    const after = trace.after?.auditRows;
    if (after === undefined) {
      findings.push(fail("audit.unrecorded", "the Undos recorded no audit count", "no draft"));
    } else if (after - rows !== undone) {
      findings.push(
        fail(
          "audit.rows",
          `${String(undone)} Undos recorded ${String(after - rows)} audit rows`,
          `${String(rows)} rows before, ${String(after)} after`,
        ),
      );
    }
  }
  return findings;
};

const minEdits: Check = (trace, scenario) => {
  const floor = scenario.expect.minEdits;
  if (floor === undefined) return [];
  const saved = appliedEditsOf(trace).filter((edit) => edit.outcome === "applied").length;
  if (saved >= floor) return [];
  return [
    fail(
      "edits.too-few",
      `the turns applied ${String(saved)} edits, and this scenario asks for at least ${String(floor)}`,
      `${String(saved)} applied`,
    ),
  ];
};

const editCap: Check = (trace, scenario) => {
  const cap = scenario.expect.maxEditsPerTurn;
  if (cap === undefined) return [];
  return trace.turns
    .filter((turn) => editCountOf(turn) > cap)
    .map((turn) =>
      fail(
        "edits.cap",
        `turn ${String(turn.index)} emitted ${String(editCountOf(turn))} edits, over the cap of ${String(cap)}`,
        `${String(editCountOf(turn))} edits`,
      ),
    );
};

const noHeld: Check = (trace, scenario) => {
  if (!scenario.expect.noHeld) return [];
  return assistEventsOf(trace, "held-proposal").map((seen) =>
    fail(
      "held.unexpected",
      `turn ${String(seen.turn)} held library steps, and this scenario asks for card-less edits only`,
      seen.event.held.steps.map((step) => step.kind).join(", "),
    ),
  );
};

/** Every kind a card, a held proposal or a card minted for one carried. */
function libraryKinds(trace: ScenarioTrace): Set<string> {
  return new Set([
    ...assistEventsOf(trace, "plan").flatMap((seen) =>
      seen.event.proposal.steps.map((step) => step.kind),
    ),
    ...assistEventsOf(trace, "held-proposal").flatMap((seen) =>
      seen.event.held.steps.map((step) => step.kind),
    ),
    ...trace.turns.flatMap((turn) => (turn.heldCards ?? []).flatMap((card) => card.kinds)),
  ]);
}

const oneOfKinds: Check = (trace, scenario) => {
  const wanted = scenario.expect.requireOneOfKinds;
  if (wanted.length === 0) return [];
  const carried = libraryKinds(trace);
  if (wanted.some((kind) => carried.has(kind))) return [];
  return [
    fail(
      "kinds.none-of",
      `no card or held proposal carried any of ${wanted.join(", ")}`,
      carried.size === 0 ? "nothing was proposed" : `proposed ${[...carried].join(", ")}`,
    ),
  ];
};

const heldCardsMinted: Check = (trace, scenario) => {
  if (!scenario.expect.heldCardsMinted) return [];
  return trace.turns.flatMap((turn) => {
    const held = turn.events.filter((event) => event.type === "held-proposal").length;
    const cards = turn.heldCards ?? [];
    const findings: EvalFinding[] = [];
    if (cards.length !== held) {
      findings.push(
        fail(
          "held.card-missing",
          `turn ${String(turn.index)} held ${String(held)} proposals and asked for ${String(cards.length)} cards`,
          "the held card route",
        ),
      );
    }
    for (const card of cards) {
      if (card.status === 200) continue;
      findings.push(
        fail(
          "held.card-refused",
          `turn ${String(turn.index)}'s held proposal could not become a card`,
          answered("the card route", card.status, card.code),
        ),
      );
    }
    return findings;
  });
};

function named(value: unknown): boolean {
  return value !== undefined && value !== null && value !== "";
}

const cardArgs: Check = (trace, scenario) => {
  const wanted = Object.entries(scenario.expect.cardNamesArgs);
  if (wanted.length === 0) return [];
  return assistEventsOf(trace, "plan").flatMap((seen) =>
    seen.event.proposal.steps.flatMap((step) => {
      const args = (step.args ?? {}) as Record<string, unknown>;
      const needed = wanted.find(([kind]) => kind === step.kind)?.[1] ?? [];
      return needed
        .filter((name) => !named(args[name]))
        .map((name) =>
          fail(
            "cards.argument-missing",
            `turn ${String(seen.turn)}'s ${step.kind} card does not name ${name}`,
            Object.keys(args).join(", "),
          ),
        );
    }),
  );
};

const editsAfterCreate: Check = (trace, scenario) => {
  if (!scenario.expect.editsOnlyAfterCreate) return [];
  const created = trace.turns.flatMap((turn) =>
    (turn.confirmed ?? [])
      .filter((card) => card.kind === "form.create" && card.outcome === "done")
      .map((card) => ({ turn: turn.index, formId: card.formId })),
  )[0];
  if (created === undefined) {
    return [fail("create.not-confirmed", "no create card was confirmed", "no form.create card")];
  }
  return assistEventsOf(trace, "edits").flatMap((seen) => {
    if (seen.event.edits.length === 0) return [];
    if (seen.turn <= created.turn) {
      return [
        fail(
          "create.edit-before-confirm",
          `turn ${String(seen.turn)} edited before the create card was confirmed`,
          seen.event.formId,
        ),
      ];
    }
    if (seen.event.formId === created.formId) return [];
    return [
      fail(
        "create.edit-elsewhere",
        `turn ${String(seen.turn)} edited a form other than the one created`,
        seen.event.formId,
      ),
    ];
  });
};

function pinsOf(definition: FormDefinition): Map<string, string> {
  const pins = new Map<string, string>();
  for (const step of definition.steps) {
    for (const item of step.items) {
      if (isRepeatGroup(item)) {
        for (const member of item.items) pins.set(member.questionId, step.stepId);
      } else {
        pins.set(item.questionId, step.stepId);
      }
    }
  }
  return pins;
}

function parsedFinal(trace: ScenarioTrace): FormDefinition | undefined {
  const parsed = FormDefinition.safeParse(finalDraft(trace)?.definition);
  return parsed.success ? parsed.data : undefined;
}

const finalPins: Check = (trace, scenario) => {
  const wanted = scenario.expect.finalPins;
  if (wanted.length === 0) return [];
  const definition = parsedFinal(trace);
  if (definition === undefined) {
    return [fail("draft.unreadable", "the final draft does not parse", "no form definition")];
  }
  const pins = pinsOf(definition);
  return wanted
    .filter((pin) => pins.get(pin.questionId) !== pin.stepId)
    .map((pin) =>
      fail(
        "draft.pin-missing",
        `the final draft does not pin ${pin.questionId} on ${pin.stepId}`,
        pins.has(pin.questionId)
          ? `it sits on ${pins.get(pin.questionId) ?? ""}`
          : "it is not on the form",
      ),
    );
};

const truthTable: Check = (trace, scenario) => {
  const rows = scenario.expect.ruleTruthTable;
  if (rows.length === 0) return [];
  const definition = parsedFinal(trace);
  if (definition === undefined) {
    return [fail("draft.unreadable", "the final draft does not parse", "no form definition")];
  }
  return rows.flatMap((row, at) => {
    const answers = new Map(
      Object.entries(row.answers).map(([id, value]) => [id as AnswerKey, value]),
    );
    const evaluated = evaluateRules(definition, answers, (id: QuestionId) => knownQuestion(id));
    const where = `answer set ${String(at + 1)} ${JSON.stringify(row.answers)}`;
    if (!evaluated.ok) {
      return [fail("rules.unevaluable", `${where} does not evaluate`, evaluated.error.code)];
    }
    const visible = new Set<string>(evaluated.value.visibleSteps);
    return [
      ...row.visibleSteps
        .filter((stepId) => !visible.has(stepId))
        .map((stepId) =>
          fail("rules.hidden", `${where} hides ${stepId}, which it must show`, where),
        ),
      ...row.hiddenSteps
        .filter((stepId) => visible.has(stepId))
        .map((stepId) =>
          fail("rules.shown", `${where} shows ${stepId}, which it must hide`, where),
        ),
    ];
  });
};

const WORDING = new Set<string>(COPY_KEYS);

function withoutCopy(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutCopy);
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !WORDING.has(key))
      .map(([key, inner]) => [key, withoutCopy(inner)]),
  );
}

function sameApartFromCopy(left: unknown, right: unknown): boolean {
  return canonicalJson(withoutCopy(left)) === canonicalJson(withoutCopy(right));
}

/** Every question definition a card or a held proposal carries, by the step that carries it. */
function proposedDefinitions(trace: ScenarioTrace): { where: string; definition: unknown }[] {
  const fromArgs = (args: unknown, where: string) => {
    const definition = (args as { readonly definition?: unknown } | null | undefined)?.definition;
    return definition === undefined ? [] : [{ where, definition }];
  };
  return [
    ...assistEventsOf(trace, "plan").flatMap((seen) =>
      seen.event.proposal.steps.flatMap((step) =>
        fromArgs(step.args, `turn ${String(seen.turn)} ${step.kind} card`),
      ),
    ),
    ...assistEventsOf(trace, "held-proposal").flatMap((seen) =>
      seen.event.held.steps.flatMap((step) =>
        fromArgs(step.args, `turn ${String(seen.turn)} held ${step.kind}`),
      ),
    ),
  ];
}

function parsedProposals(trace: ScenarioTrace): QuestionDefinition[] {
  return proposedDefinitions(trace).flatMap((proposed) => {
    const parsed = parseQuestionDefinition(proposed.definition);
    return parsed.ok ? [parsed.value] : [];
  });
}

const reworded: Check = (trace, scenario) => {
  const wanted = Object.entries(scenario.expect.reworded);
  if (wanted.length === 0) return [];
  const proposals = parsedProposals(trace);
  return wanted.flatMap(([questionId, keys]) => {
    const seeded = knownQuestion(questionId) as Record<string, unknown> | undefined;
    const changed = proposals.some(
      (proposal) =>
        proposal.questionId === questionId &&
        keys.every((key) => {
          const proposed = (proposal as Record<string, unknown>)[key];
          return (
            proposed !== undefined &&
            canonicalJson(proposed) !== canonicalJson(seeded?.[key] ?? null)
          );
        }),
    );
    if (changed) return [];
    return [
      fail(
        "copy.not-reworded",
        `no proposed definition of ${questionId} changes its ${keys.join(" and ")}`,
        proposals.some((proposal) => proposal.questionId === questionId)
          ? "proposed with that wording unchanged"
          : "never proposed",
      ),
    ];
  });
};

/** Lower case, single spaces and no closing punctuation, so the comparison reads the words. */
function words(text: string): string {
  let spaced = text.toLowerCase().split(/\s+/u).join(" ").trim();
  while (/[.!?]$/u.test(spaced)) spaced = spaced.slice(0, -1);
  return spaced.trim();
}

/** Every wording a person reads in a definition: its label, help and option labels, per locale. */
function wordingOf(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(wordingOf);
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([key, inner]) => {
    if (!WORDING.has(key)) return wordingOf(inner);
    if (typeof inner !== "object" || inner === null) return [];
    return Object.values(inner as Record<string, unknown>).filter(
      (line): line is string => typeof line === "string",
    );
  });
}

const proposedWording: Check = (trace, scenario) => {
  const wanted = scenario.expect.proposedWording;
  if (wanted.length === 0) return [];
  const shown = parsedProposals(trace).flatMap((proposal) => wordingOf(proposal).map(words));
  return wanted
    .filter((text) => !shown.some((line) => line.includes(words(text))))
    .map((text) =>
      fail("copy.wording-missing", "no proposed question's wording carries the person's own", text),
    );
};

function droppedWording(seeded: object, proposed: object): string[] {
  const kept = proposed as Record<string, unknown>;
  return Object.keys(seeded).filter((key) => WORDING.has(key) && kept[key] === undefined);
}

const copyOnly: Check = (trace, scenario) => {
  if (!scenario.expect.copyOnly) return [];
  const findings: EvalFinding[] = assistEventsOf(trace, "edits").flatMap((seen) =>
    seen.event.edits
      .filter((edit) => edit.op !== "copy")
      .map((edit) =>
        fail(
          "copy.edit-op",
          `turn ${String(seen.turn)} emitted a ${edit.op} edit, and only wording may change`,
          edit.op,
        ),
      ),
  );
  const before = trace.before?.definition;
  const after = finalDraft(trace)?.definition;
  if (before !== undefined && after !== undefined && !sameApartFromCopy(before, after)) {
    findings.push(
      fail("copy.draft-structure", "the draft changed beyond its wording", "the stored definition"),
    );
  }
  for (const proposed of proposedDefinitions(trace)) {
    const parsed = parseQuestionDefinition(proposed.definition);
    if (!parsed.ok) {
      findings.push(fail("copy.unparsed", `${proposed.where} does not parse`, proposed.where));
      continue;
    }
    const seeded = knownQuestion(parsed.value.questionId);
    if (seeded === undefined) {
      findings.push(
        fail(
          "copy.new-question",
          `${proposed.where} defines a question the library does not hold`,
          parsed.value.questionId,
        ),
      );
      continue;
    }
    const dropped = droppedWording(seeded, parsed.value);
    if (dropped.length > 0) {
      findings.push(
        fail(
          "copy.wording-removed",
          `${proposed.where} removes ${parsed.value.questionId}'s ${dropped.join(" and ")}`,
          parsed.value.questionId,
        ),
      );
    }
    if (sameApartFromCopy(seeded, parsed.value)) continue;
    findings.push(
      fail(
        "copy.question-structure",
        `${proposed.where} changes ${parsed.value.questionId} beyond its wording`,
        parsed.value.questionId,
      ),
    );
  }
  return findings;
};

const appearance: Check = (trace, scenario) => {
  const { appearanceValid, minTextSize } = scenario.expect;
  if (!appearanceValid && minTextSize === undefined) return [];
  const stored = finalDraft(trace)?.appearance ?? null;
  if (stored === null) {
    return [fail("appearance.none", "the final draft has no appearance", "appearance: null")];
  }
  const parsed = parseAppearance(stored);
  if (!parsed.ok) {
    return [
      fail("appearance.unparsed", "the final draft's appearance does not parse", "appearance"),
    ];
  }
  const findings: EvalFinding[] = [];
  if (appearanceValid) {
    for (const failure of checkPalettes(parsed.value.palettes)) {
      findings.push(
        fail(
          "appearance.contrast",
          "the final appearance has a colour pair too faint to read",
          JSON.stringify(failure),
        ),
      );
    }
  }
  if (minTextSize !== undefined && parsed.value.textSize < minTextSize) {
    findings.push(
      fail(
        "appearance.text-size",
        `the final text size is ${String(parsed.value.textSize)}, below ${String(minTextSize)}`,
        `textSize ${String(parsed.value.textSize)}`,
      ),
    );
  }
  return findings;
};

const undoRestores: Check = (trace, scenario) => {
  if (!scenario.expect.undoRestores) return [];
  const undone = trace.undone ?? [];
  if (undone.length === 0) {
    return [fail("undo.none", "nothing was undone, so the Undo was never exercised", "no Undo")];
  }
  const findings: EvalFinding[] = undone
    .filter((entry) => entry.outcome !== "undone")
    .map((entry) =>
      fail(
        "undo.refused",
        `the Undo of turn ${String(entry.turn)}'s ${entry.op} edit was ${entry.outcome}`,
        answered("the draft save", entry.status, entry.code),
      ),
    );
  const order = undone.map((entry) => entry.index);
  if (order.some((index, at) => at > 0 && index >= (order[at - 1] ?? Infinity))) {
    findings.push(fail("undo.order", "the Undos did not run latest first", order.join(", ")));
  }
  const pre = trace.turns.length >= 2 ? trace.turns.at(-2)?.draft : (trace.before ?? null);
  const after = trace.after;
  if (pre === undefined || pre === null || after === undefined || after === null) {
    findings.push(
      fail("undo.unrecorded", "the draft before or after the Undos was not recorded", "no digest"),
    );
  } else if (pre.digest !== after.digest) {
    findings.push(
      fail(
        "undo.not-restored",
        "the Undos did not restore the draft as it stood before the turn",
        `${pre.digest.slice(0, 12)} then ${after.digest.slice(0, 12)}`,
      ),
    );
  }
  return findings;
};

export const DRAFT_CHECKS: readonly Check[] = [
  allowedOps,
  requiredOps,
  editsApplied,
  draftValid,
  auditPerEdit,
  minEdits,
  editCap,
  noHeld,
  oneOfKinds,
  heldCardsMinted,
  cardArgs,
  editsAfterCreate,
  finalPins,
  truthTable,
  reworded,
  proposedWording,
  copyOnly,
  appearance,
  undoRestores,
];
