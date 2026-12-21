import { existsSync, readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { COMPILER_VERSION } from "@roonga/qcms-a2ui-compiler";

const REPO_ROOT = new URL("../../../../", import.meta.url);

function readFixture(relative: string): unknown {
  return JSON.parse(readFileSync(new URL(relative, REPO_ROOT), "utf8"));
}

export const INSURANCE_DEF = readFixture("packages/core/fixtures/forms/valid/insurance.json");

export const Q_ACCIDENT_DEF = readFixture("packages/core/fixtures/questions/valid/boolean.json");

export const Q_ACCIDENT_COUNT_DEF = readFixture(
  "packages/core/fixtures/questions/valid/number.json",
);

export interface CompiledDoc {
  readonly stepId: string;
  readonly root: unknown;
}
export interface CompiledForm {
  readonly documents: readonly CompiledDoc[];
  readonly compilerVersion: string;
  readonly a2uiSpecVersion: string;
}

const GOLDEN_ROOT = new URL("packages/a2ui-compiler/golden/", REPO_ROOT);

/**
 * The corpus is append-only (ADR-18), so the generation derives from `COMPILER_VERSION`
 * and a version bump without its generation throws here.
 */
function currentGoldenGeneration(): string {
  const generations = readdirSync(fileURLToPath(GOLDEN_ROOT), { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^v\d+$/.test(entry.name))
    .map((entry) => entry.name)
    .sort((left, right) => Number(right.slice(1)) - Number(left.slice(1)));
  for (const generation of generations) {
    const candidate = new URL(`${generation}/insurance.a2ui.json`, GOLDEN_ROOT);
    if (!existsSync(fileURLToPath(candidate))) continue;
    // Cast: a committed corpus document, already asserted spec-valid by the compiler's
    // own golden tests; only its version stamp is read here.
    const document = JSON.parse(readFileSync(candidate, "utf8")) as CompiledForm;
    if (document.compilerVersion === COMPILER_VERSION) return generation;
  }
  throw new Error(
    `no generation under packages/a2ui-compiler/golden/ has an insurance.a2ui.json stamped ` +
      `compilerVersion ${COMPILER_VERSION}. A compiler version bump seeds its own generation ` +
      `directory first (packages/a2ui-compiler/golden/README.md, spec-bump procedure).`,
  );
}

export const INSURANCE_GOLDEN_PATH = `packages/a2ui-compiler/golden/${currentGoldenGeneration()}/insurance.a2ui.json`;

export const INSURANCE_GOLDEN = readFixture(INSURANCE_GOLDEN_PATH) as CompiledForm;

/**
 * The `vehicle-` prefix is load-bearing: a health-domain `kitchen-sink` form with the same
 * coverage and different question ids lives in `packages/core/fixtures/forms/valid/`, and
 * element lookups written against one and run against the other find nothing rather than
 * erroring. See `apps/api/e2e/support/fixtures/README.md`.
 */
export const KITCHEN_SINK_DEF = readFixture(
  "apps/api/e2e/support/fixtures/vehicle-kitchen-sink-form.json",
);

export const Q_FULL_NAME_DEF = readFixture(
  "packages/core/fixtures/questions/valid/short-text.json",
);
export const Q_DOB_DEF = readFixture("packages/core/fixtures/questions/valid/date.json");
export const Q_OPTIONAL_COVER_DEF = readFixture(
  "apps/api/e2e/support/fixtures/q-optional-cover.json",
);
export const Q_EXTRA_DETAIL_DEF = readFixture("apps/api/e2e/support/fixtures/q-extra-detail.json");
export const Q_COVERAGE_DEF = readFixture(
  "packages/core/fixtures/questions/valid/single-choice.json",
);
/**
 * Optional, because a required number cannot be cleared through the browser at all; and
 * integer, because a question admitting fractions would put an `inputMode`
 * mismatch on a seeded page. Appended to `stp_cover` after `q_coverage_level`, so the
 * RadioGroup keeps the tree position `a11y-keyboard.pw.ts` relies on.
 */
export const Q_ANNUAL_KM_DEF = readFixture("apps/api/e2e/support/fixtures/q-annual-km.json");

/**
 * Nine options, clearing `SINGLE_CHOICE_SELECT_THRESHOLD`, so some fixture compiles a
 * `Select` at all; required, because the no-JS defect's worst shape is the required one.
 * Appended after `q_annual_km` for the tree position `a11y-keyboard.pw.ts` relies on.
 */
export const Q_BODY_TYPE_DEF = readFixture("apps/api/e2e/support/fixtures/q-body-type.json");

/**
 * The optional `Select`, because a required one cannot be emptied through the browser:
 * only the no-JS rendering's empty-valued placeholder option can be returned to.
 */
export const Q_OVERNIGHT_PARKING_DEF = readFixture(
  "apps/api/e2e/support/fixtures/q-overnight-parking.json",
);

export const KITCHEN_SINK_COMPILED_PATH =
  "apps/api/e2e/support/fixtures/vehicle-kitchen-sink.a2ui.json";

export const KITCHEN_SINK_GOLDEN = readFixture(KITCHEN_SINK_COMPILED_PATH) as CompiledForm;

/**
 * A separate form rather than the kitchen sink, whose compiled golden's bytes staying still
 * proves both features additive. `q_am_vin` and `q_am_notes` carry a `minLength`, the only
 * length bound a browser can provoke, since `maxLength` is forwarded as the input's own
 * attribute. `q_am_notes` and `q_am_fuel` are optional, so four questions are required.
 */
export const AUTHOR_MESSAGES_DEF = readFixture(
  "apps/api/e2e/support/fixtures/author-messages-form.json",
);

/**
 * The compiler corpus form, read where it already lives rather than copied: a browser case over a
 * bound relative to today has to be the same bytes the corpus froze, or the two could disagree
 * about what was compiled.
 */
export const RELATIVE_DATE_DEF = readFixture(
  "packages/a2ui-compiler/fixtures/corpus/forms/relative-date-bounds.json",
);

export const RELATIVE_DATE_GOLDEN = readFixture(
  "packages/a2ui-compiler/golden/v5/relative-date-bounds.a2ui.json",
) as CompiledForm;

export const RELATIVE_DATE_QUESTIONS: readonly {
  readonly questionId: string;
  readonly slug: string;
  readonly definition: unknown;
}[] = [
  {
    questionId: "q_rdb_collection_date",
    slug: "rdb-collection-date",
    definition: readFixture(
      "packages/a2ui-compiler/fixtures/corpus/questions/q-rdb-collection-date.json",
    ),
  },
  {
    questionId: "q_rdb_driver_birth_date",
    slug: "rdb-driver-birth-date",
    definition: readFixture(
      "packages/a2ui-compiler/fixtures/corpus/questions/q-rdb-driver-birth-date.json",
    ),
  },
  {
    questionId: "q_rdb_last_service_date",
    slug: "rdb-last-service-date",
    definition: readFixture(
      "packages/a2ui-compiler/fixtures/corpus/questions/q-rdb-last-service-date.json",
    ),
  },
  {
    questionId: "q_rdb_mot_due_date",
    slug: "rdb-mot-due-date",
    definition: readFixture(
      "packages/a2ui-compiler/fixtures/corpus/questions/q-rdb-mot-due-date.json",
    ),
  },
];

export const AUTHOR_MESSAGES_QUESTIONS: readonly {
  readonly questionId: string;
  readonly slug: string;
  readonly definition: unknown;
}[] = [
  {
    questionId: "q_am_plate",
    slug: "am-plate",
    definition: readFixture("apps/api/e2e/support/fixtures/q-am-plate.json"),
  },
  {
    questionId: "q_am_vin",
    slug: "am-vin",
    definition: readFixture("apps/api/e2e/support/fixtures/q-am-vin.json"),
  },
  {
    questionId: "q_am_tows",
    slug: "am-tows",
    definition: readFixture("apps/api/e2e/support/fixtures/q-am-tows.json"),
  },
  {
    questionId: "q_am_garaged",
    slug: "am-garaged",
    definition: readFixture("apps/api/e2e/support/fixtures/q-am-garaged.json"),
  },
  {
    questionId: "q_am_notes",
    slug: "am-notes",
    definition: readFixture("apps/api/e2e/support/fixtures/q-am-notes.json"),
  },
  // Scaled to two places and deliberately without a `min`: fraction digits beside a
  // floor of zero is the one shape whose `inputMode` still differs between the server
  // render and an Android client (docs/COMPONENT_GUIDELINES.md, rule 13).
  {
    questionId: "q_am_fuel",
    slug: "am-fuel",
    definition: readFixture("apps/api/e2e/support/fixtures/q-am-fuel.json"),
  },
];

export const AUTHOR_MESSAGES_COMPILED_PATH =
  "apps/api/e2e/support/fixtures/author-messages.a2ui.json";

export const AUTHOR_MESSAGES_GOLDEN = readFixture(AUTHOR_MESSAGES_COMPILED_PATH) as CompiledForm;

/**
 * Two consent questions and one ordinary yes-or-no question on one step, so a run can tell
 * the consent control apart from the radio pair the same type would otherwise produce.
 */
export const CONSENT_DEF = readFixture("apps/api/e2e/support/fixtures/consent-form.json");

export const CONSENT_QUESTIONS: readonly {
  readonly questionId: string;
  readonly slug: string;
  readonly definition: unknown;
}[] = [
  {
    questionId: "q_cs_terms",
    slug: "cs-terms",
    definition: readFixture("apps/api/e2e/support/fixtures/q-cs-terms.json"),
  },
  {
    questionId: "q_cs_privacy",
    slug: "cs-privacy",
    definition: readFixture("apps/api/e2e/support/fixtures/q-cs-privacy.json"),
  },
  {
    questionId: "q_cs_marketing",
    slug: "cs-marketing",
    definition: readFixture("apps/api/e2e/support/fixtures/q-cs-marketing.json"),
  },
];

export const CONSENT_COMPILED_PATH = "apps/api/e2e/support/fixtures/consent.a2ui.json";

export const CONSENT_GOLDEN = readFixture(CONSENT_COMPILED_PATH) as CompiledForm;

/**
 * A separate form rather than the kitchen sink, so the frozen goldens prove the feature
 * additive. `q_eo_cover` carries an authored `exclusive` message and a `minSelected` of 2,
 * the bound the standalone option waives on its own; `q_eo_extras` carries neither, so the
 * kernel's own message is on the page too.
 */
export const EXCLUSIVE_OPTION_DEF = readFixture(
  "apps/api/e2e/support/fixtures/exclusive-option-form.json",
);

export const EXCLUSIVE_OPTION_QUESTIONS: readonly {
  readonly questionId: string;
  readonly slug: string;
  readonly definition: unknown;
}[] = [
  {
    questionId: "q_eo_cover",
    slug: "eo-cover",
    definition: readFixture("apps/api/e2e/support/fixtures/q-eo-cover.json"),
  },
  {
    questionId: "q_eo_extras",
    slug: "eo-extras",
    definition: readFixture("apps/api/e2e/support/fixtures/q-eo-extras.json"),
  },
  {
    questionId: "q_eo_notes",
    slug: "eo-notes",
    definition: readFixture("apps/api/e2e/support/fixtures/q-eo-notes.json"),
  },
];

export const EXCLUSIVE_OPTION_COMPILED_PATH =
  "apps/api/e2e/support/fixtures/exclusive-option.a2ui.json";

export const EXCLUSIVE_OPTION_GOLDEN = readFixture(EXCLUSIVE_OPTION_COMPILED_PATH) as CompiledForm;

/**
 * Three steps, so a refused comparison has somewhere to send the respondent back to
 * (ADR-47): the dates straddle steps one and two, and Submit is pressed on step three.
 * One of the two checks carries an authored message and one carries none, so the
 * portal's own sentence is on the page too.
 */
export const COMPARISONS_DEF = readFixture("apps/api/e2e/support/fixtures/comparisons-form.json");

export const COMPARISONS_QUESTIONS: readonly {
  readonly questionId: string;
  readonly slug: string;
  readonly definition: unknown;
}[] = [
  {
    questionId: "q_cc_start",
    slug: "cc-start",
    definition: readFixture("apps/api/e2e/support/fixtures/q-cc-start.json"),
  },
  {
    questionId: "q_cc_end",
    slug: "cc-end",
    definition: readFixture("apps/api/e2e/support/fixtures/q-cc-end.json"),
  },
  {
    questionId: "q_cc_budget",
    slug: "cc-budget",
    definition: readFixture("apps/api/e2e/support/fixtures/q-cc-budget.json"),
  },
  {
    questionId: "q_cc_spend",
    slug: "cc-spend",
    definition: readFixture("apps/api/e2e/support/fixtures/q-cc-spend.json"),
  },
  {
    questionId: "q_cc_notes",
    slug: "cc-notes",
    definition: readFixture("apps/api/e2e/support/fixtures/q-cc-notes.json"),
  },
];

export const COMPARISONS_COMPILED_PATH = "apps/api/e2e/support/fixtures/comparisons.a2ui.json";

export const COMPARISONS_GOLDEN = readFixture(COMPARISONS_COMPILED_PATH) as CompiledForm;

/**
 * `q_rf_plate` is required, which is what makes the Add button's `formnovalidate`
 * load-bearing: a respondent who has not filled vehicle 1 must still be able to add
 * vehicle 2.
 */
export const REPEAT_FLEET_DEF = readFixture("apps/api/e2e/support/fixtures/repeat-fleet-form.json");

export const REPEAT_FLEET_QUESTIONS: readonly {
  readonly questionId: string;
  readonly slug: string;
  readonly definition: unknown;
}[] = [
  {
    questionId: "q_rf_fleet_ref",
    slug: "rf-fleet-ref",
    definition: readFixture("apps/api/e2e/support/fixtures/q-rf-fleet-ref.json"),
  },
  {
    questionId: "q_rf_plate",
    slug: "rf-plate",
    definition: readFixture("apps/api/e2e/support/fixtures/q-rf-plate.json"),
  },
  {
    questionId: "q_rf_service_date",
    slug: "rf-service-date",
    definition: readFixture("apps/api/e2e/support/fixtures/q-rf-service-date.json"),
  },
  {
    questionId: "q_rf_notes",
    slug: "rf-notes",
    definition: readFixture("apps/api/e2e/support/fixtures/q-rf-notes.json"),
  },
  {
    questionId: "q_rf_extras",
    slug: "rf-extras",
    definition: readFixture("apps/api/e2e/support/fixtures/q-rf-extras.json"),
  },
];

export const REPEAT_FLEET_COMPILED_PATH = "apps/api/e2e/support/fixtures/repeat-fleet.a2ui.json";

export const REPEAT_FLEET_GOLDEN = readFixture(REPEAT_FLEET_COMPILED_PATH) as CompiledForm;

/**
 * A form of its own rather than a second presentation of `repeat-fleet`, whose `longText`
 * and `multiChoice` members a table-presented group is refused at publish for carrying.
 */
export const REPEAT_TABLE_DEF = readFixture("apps/api/e2e/support/fixtures/repeat-table-form.json");

export const REPEAT_TABLE_QUESTIONS: readonly {
  readonly questionId: string;
  readonly slug: string;
  readonly definition: unknown;
}[] = [
  {
    questionId: "q_rt_fleet_ref",
    slug: "rt-fleet-ref",
    definition: readFixture("apps/api/e2e/support/fixtures/q-rt-fleet-ref.json"),
  },
  {
    questionId: "q_rt_plate",
    slug: "rt-plate",
    definition: readFixture("apps/api/e2e/support/fixtures/q-rt-plate.json"),
  },
  {
    questionId: "q_rt_odometer",
    slug: "rt-odometer",
    definition: readFixture("apps/api/e2e/support/fixtures/q-rt-odometer.json"),
  },
  {
    questionId: "q_rt_service_date",
    slug: "rt-service-date",
    definition: readFixture("apps/api/e2e/support/fixtures/q-rt-service-date.json"),
  },
  {
    questionId: "q_rt_garaged",
    slug: "rt-garaged",
    definition: readFixture("apps/api/e2e/support/fixtures/q-rt-garaged.json"),
  },
  {
    questionId: "q_rt_use",
    slug: "rt-use",
    definition: readFixture("apps/api/e2e/support/fixtures/q-rt-use.json"),
  },
];

export const REPEAT_TABLE_COMPILED_PATH = "apps/api/e2e/support/fixtures/repeat-table.a2ui.json";

export const REPEAT_TABLE_GOLDEN = readFixture(REPEAT_TABLE_COMPILED_PATH) as CompiledForm;

/**
 * `min: 3` means the first serve mints three instances, so the one step is three views
 * with no respondent action; `max: 4` leaves one press between the Add control and the
 * refusal. `q_pi_plate` is required, which is what makes the no-JS walk a walk.
 */
export const REPEAT_TOUR_DEF = readFixture("apps/api/e2e/support/fixtures/repeat-tour-form.json");

export const REPEAT_TOUR_QUESTIONS: readonly {
  readonly questionId: string;
  readonly slug: string;
  readonly definition: unknown;
}[] = [
  {
    questionId: "q_pi_depot",
    slug: "pi-depot",
    definition: readFixture("apps/api/e2e/support/fixtures/q-pi-depot.json"),
  },
  {
    questionId: "q_pi_plate",
    slug: "pi-plate",
    definition: readFixture("apps/api/e2e/support/fixtures/q-pi-plate.json"),
  },
  {
    questionId: "q_pi_odometer",
    slug: "pi-odometer",
    definition: readFixture("apps/api/e2e/support/fixtures/q-pi-odometer.json"),
  },
];

export const REPEAT_TOUR_COMPILED_PATH = "apps/api/e2e/support/fixtures/repeat-tour.a2ui.json";

export const REPEAT_TOUR_GOLDEN = readFixture(REPEAT_TOUR_COMPILED_PATH) as CompiledForm;

/**
 * Two steps, the first a `perInstanceStep` group: the only shape that can carry a Submit
 * refusal naming both a step the respondent has left and a view that is not that step's
 * first. `min: 1` mints one instance, so a second is one Add away and a removal takes the
 * count below its floor from the step before Submit.
 */
export const TWO_STEP_REPEAT_DEF = readFixture(
  "apps/api/e2e/support/fixtures/two-step-repeat-form.json",
);

export const TWO_STEP_REPEAT_QUESTIONS: readonly {
  readonly questionId: string;
  readonly slug: string;
  readonly definition: unknown;
}[] = [
  {
    questionId: "q_tsr_plate",
    slug: "tsr-plate",
    definition: readFixture("apps/api/e2e/support/fixtures/q-tsr-plate.json"),
  },
  {
    questionId: "q_tsr_note",
    slug: "tsr-note",
    definition: readFixture("apps/api/e2e/support/fixtures/q-tsr-note.json"),
  },
];

export const TWO_STEP_REPEAT_COMPILED_PATH =
  "apps/api/e2e/support/fixtures/two-step-repeat.a2ui.json";

export const TWO_STEP_REPEAT_GOLDEN = readFixture(TWO_STEP_REPEAT_COMPILED_PATH) as CompiledForm;

const LONG_RAIL_TITLES = [
  "About you",
  "Contact details",
  "Your address",
  "Previous addresses in the last five years",
  "Other drivers",
  "Licence details",
  "Driving history",
  "Vehicle details",
  "Registration and ownership",
  "Modifications and accessories, including aftermarket wheels, audio, performance parts and body kits",
  "Security devices",
  "Where the vehicle is kept overnight",
  "Annual distance",
  "Business use",
  "Commuting",
  "Previous claims",
  "Previous insurers",
  "Traffic offences",
  "Finance and lease",
  "Cover level",
  "Optional extras",
  "Excess",
  "Roadside assistance",
  "Billing preferences",
  "Communication preferences",
  "Declaration and review",
] as const;

function longRailId(index: number): string {
  return String(index + 1).padStart(2, "0");
}

/**
 * Twenty-six steps of one optional short answer each, so Continue passes every step
 * unanswered and the rail and its fold hold more steps than any screen shows at once.
 */
export const LONG_RAIL_QUESTIONS: readonly {
  readonly questionId: string;
  readonly slug: string;
  readonly definition: unknown;
}[] = LONG_RAIL_TITLES.map((title, index) => ({
  questionId: `q_lr_${longRailId(index)}`,
  slug: `lr-${longRailId(index)}`,
  definition: {
    type: "shortText",
    questionId: `q_lr_${longRailId(index)}`,
    label: { en: `${title}: anything to add?` },
    required: false,
    constraints: { maxLength: 200 },
  },
}));

export const LONG_RAIL_DEF = {
  formId: "frm_long_rail",
  defaultLocale: "en",
  title: { en: "Long rail" },
  steps: LONG_RAIL_TITLES.map((title, index) => ({
    stepId: `stp_lr_${longRailId(index)}`,
    title: { en: title },
    items: [{ questionId: `q_lr_${longRailId(index)}`, version: 1 }],
  })),
  rules: [],
};

export const LONG_RAIL_COMPILED_PATH = "apps/api/e2e/support/fixtures/long-rail.a2ui.json";

export const LONG_RAIL_GOLDEN = readFixture(LONG_RAIL_COMPILED_PATH) as CompiledForm;

/**
 * The one form `pnpm dev:seed` publishes, pinning every question that seed writes. Not
 * `kitchen-sink.json`, whose id and slug `pnpm dev:portal` publishes a different form under.
 * Health domain, so it sits outside the directory `check-fixture-domain.mjs` scans.
 */
export const SAMPLE_LIBRARY_DEF = readFixture("apps/api/scripts/fixtures/sample-library-form.json");

export const Q_PREEXISTING_CONDITIONS_DEF = readFixture(
  "packages/core/fixtures/questions/valid/multi-choice.json",
);
export const Q_MEDICAL_HISTORY_DEF = readFixture(
  "packages/core/fixtures/questions/valid/long-text.json",
);

export const SAMPLE_LIBRARY_COMPILED_PATH = "apps/api/scripts/fixtures/sample-library.a2ui.json";

export const SAMPLE_LIBRARY_GOLDEN = readFixture(SAMPLE_LIBRARY_COMPILED_PATH) as CompiledForm;

/** Adding a compiled fixture means adding a row here, or nothing ever recompiles it. */
export interface CompiledFixture {
  readonly name: string;
  readonly path: string;
  /**
   * False for a document under `packages/a2ui-compiler/golden/`: that corpus is
   * append-only (ADR-18) and is never rewritten to fit new output.
   */
  readonly regenerable: boolean;
  readonly form: unknown;
  readonly questions: readonly unknown[];
}

export const COMPILED_FIXTURES: readonly CompiledFixture[] = [
  {
    name: "insurance",
    path: INSURANCE_GOLDEN_PATH,
    regenerable: false,
    form: INSURANCE_DEF,
    questions: [Q_ACCIDENT_DEF, Q_ACCIDENT_COUNT_DEF],
  },
  {
    name: "vehicle-kitchen-sink",
    path: KITCHEN_SINK_COMPILED_PATH,
    regenerable: true,
    form: KITCHEN_SINK_DEF,
    questions: [
      Q_FULL_NAME_DEF,
      Q_DOB_DEF,
      Q_ACCIDENT_DEF,
      Q_ACCIDENT_COUNT_DEF,
      Q_OPTIONAL_COVER_DEF,
      Q_EXTRA_DETAIL_DEF,
      Q_COVERAGE_DEF,
      Q_ANNUAL_KM_DEF,
      Q_BODY_TYPE_DEF,
      Q_OVERNIGHT_PARKING_DEF,
    ],
  },
  {
    name: "author-messages",
    path: AUTHOR_MESSAGES_COMPILED_PATH,
    regenerable: true,
    form: AUTHOR_MESSAGES_DEF,
    questions: AUTHOR_MESSAGES_QUESTIONS.map((question) => question.definition),
  },
  {
    name: "consent",
    path: CONSENT_COMPILED_PATH,
    regenerable: true,
    form: CONSENT_DEF,
    questions: CONSENT_QUESTIONS.map((question) => question.definition),
  },
  {
    name: "exclusive-option",
    path: EXCLUSIVE_OPTION_COMPILED_PATH,
    regenerable: true,
    form: EXCLUSIVE_OPTION_DEF,
    questions: EXCLUSIVE_OPTION_QUESTIONS.map((question) => question.definition),
  },
  {
    name: "comparisons",
    path: COMPARISONS_COMPILED_PATH,
    regenerable: true,
    form: COMPARISONS_DEF,
    questions: COMPARISONS_QUESTIONS.map((question) => question.definition),
  },
  {
    name: "repeat-fleet",
    path: REPEAT_FLEET_COMPILED_PATH,
    regenerable: true,
    form: REPEAT_FLEET_DEF,
    questions: REPEAT_FLEET_QUESTIONS.map((question) => question.definition),
  },
  {
    name: "repeat-table",
    path: REPEAT_TABLE_COMPILED_PATH,
    regenerable: true,
    form: REPEAT_TABLE_DEF,
    questions: REPEAT_TABLE_QUESTIONS.map((question) => question.definition),
  },
  {
    name: "repeat-tour",
    path: REPEAT_TOUR_COMPILED_PATH,
    regenerable: true,
    form: REPEAT_TOUR_DEF,
    questions: REPEAT_TOUR_QUESTIONS.map((question) => question.definition),
  },
  {
    name: "two-step-repeat",
    path: TWO_STEP_REPEAT_COMPILED_PATH,
    regenerable: true,
    form: TWO_STEP_REPEAT_DEF,
    questions: TWO_STEP_REPEAT_QUESTIONS.map((question) => question.definition),
  },
  {
    name: "long-rail",
    path: LONG_RAIL_COMPILED_PATH,
    regenerable: true,
    form: LONG_RAIL_DEF,
    questions: LONG_RAIL_QUESTIONS.map((question) => question.definition),
  },
  {
    name: "sample-library",
    path: SAMPLE_LIBRARY_COMPILED_PATH,
    regenerable: true,
    form: SAMPLE_LIBRARY_DEF,
    questions: [
      Q_FULL_NAME_DEF,
      Q_DOB_DEF,
      Q_ACCIDENT_DEF,
      Q_ACCIDENT_COUNT_DEF,
      Q_PREEXISTING_CONDITIONS_DEF,
      Q_MEDICAL_HISTORY_DEF,
      Q_COVERAGE_DEF,
    ],
  },
];
