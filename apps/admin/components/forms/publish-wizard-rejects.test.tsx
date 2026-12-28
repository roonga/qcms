import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { PublishWizard } from "./publish-wizard.tsx";
import type { ReleaseReview } from "../../lib/forms/release-candidate.ts";
import { environmentLabel } from "../../lib/environment.ts";
import { t } from "../../lib/i18n/index.ts";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const PROD_TARGET = {
  environment: "prod",
  currentVersion: 1,
  currentSequence: 4,
  closed: false,
  evidence: [],
  promotableFrom: [],
  blockers: [],
  twoPerson: { applies: true, refusedAsAuthor: false, heldForApproval: false },
  protected: true,
} as const;

const PROD_REVIEW: ReleaseReview = {
  source: { kind: "version", version: 2, publishedBy: "usr_bob", publishedByEmail: null },
  workflowRevision: null,
  workflowSource: "default",
  productionFloor: true,
  targets: [PROD_TARGET],
};

function transportFailure(): Promise<never> {
  return Promise.reject(new TypeError("fetch failed"));
}

async function toReview(props: {
  readonly review?: () => Promise<{ ok: true; data: ReleaseReview } | { ok: false }>;
  readonly confirm?: Parameters<typeof PublishWizard>[0]["confirm"];
  readonly lookup?: Parameters<typeof PublishWizard>[0]["lookup"];
}) {
  const user = userEvent.setup();
  render(
    <PublishWizard
      formId="frm_intake"
      versions={[2, 1]}
      hasDraft={false}
      canPublishDraft={false}
      draft={null}
      review={props.review ?? (() => Promise.resolve({ ok: true, data: PROD_REVIEW }))}
      confirm={props.confirm ?? (() => Promise.resolve({ status: "idle" }))}
      lookup={props.lookup ?? (() => Promise.resolve({ status: "idle" }))}
      secureCookies={false}
    />,
  );
  await user.click(screen.getByRole("button", { name: t("forms.publish.next") }));
  await user.click(await screen.findByRole("checkbox", { name: environmentLabel("prod") }));
  await user.click(screen.getByRole("button", { name: t("forms.publish.next") }));
  return user;
}

describe("a rejected review", () => {
  it("says the review could not be read, so nothing is offered to confirm", async () => {
    const user = userEvent.setup();
    render(
      <PublishWizard
        formId="frm_intake"
        versions={[2, 1]}
        hasDraft={false}
        canPublishDraft={false}
        draft={null}
        review={transportFailure}
        confirm={() => Promise.resolve({ status: "idle" })}
        lookup={() => Promise.resolve({ status: "idle" })}
        secureCookies={false}
      />,
    );

    await user.click(screen.getByRole("button", { name: t("forms.publish.next") }));

    expect(await screen.findByText(t("forms.publish.reviewFailed"))).toBeTruthy();
    expect(screen.getByTestId("qcms-publish-wizard").dataset.step).toBe("source");
  });
});

describe("a confirmation whose answer is lost", () => {
  it("is uncertain rather than failed, and offers the result lookup", async () => {
    const user = await toReview({ confirm: transportFailure });

    await user.click(screen.getByRole("button", { name: /^Publish to /u }));

    expect(await screen.findByTestId("qcms-publish-uncertain")).toBeTruthy();
    expect(screen.getByRole("button", { name: t("forms.publish.lookup") })).toBeTruthy();
  });

  it("resends the same idempotency key, so a retry cannot freeze a second version", async () => {
    const confirm = vi
      .fn<Parameters<typeof PublishWizard>[0]["confirm"]>()
      .mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockResolvedValueOnce({ status: "done", version: 3, releases: [], replayed: true });
    const user = await toReview({ confirm });

    await user.click(screen.getByRole("button", { name: /^Publish to /u }));
    await screen.findByTestId("qcms-publish-uncertain");
    await user.click(screen.getByRole("button", { name: /^Publish to /u }));

    await screen.findByTestId("qcms-publish-result");
    const first = confirm.mock.calls[0]?.[0];
    const second = confirm.mock.calls[1]?.[0];
    expect(second?.idempotencyKey).toBe(first?.idempotencyKey);
    expect(screen.getByText(t("forms.publish.result.replayed"))).toBeTruthy();
  });

  it("reports a rejected lookup as uncertain too, leaving the key resendable", async () => {
    const user = await toReview({ confirm: transportFailure, lookup: transportFailure });

    await user.click(screen.getByRole("button", { name: /^Publish to /u }));
    await screen.findByTestId("qcms-publish-uncertain");
    await user.click(screen.getByRole("button", { name: t("forms.publish.lookup") }));

    expect(await screen.findByTestId("qcms-publish-uncertain")).toBeTruthy();
    expect(screen.getByRole("button", { name: t("forms.publish.lookup") })).toBeTruthy();
  });

  it("claims nothing was committed only once a lookup has said so", async () => {
    const user = await toReview({
      confirm: transportFailure,
      lookup: () => Promise.resolve({ status: "not-committed" }),
    });

    await user.click(screen.getByRole("button", { name: /^Publish to /u }));
    await screen.findByTestId("qcms-publish-uncertain");
    await user.click(screen.getByRole("button", { name: t("forms.publish.back") }));
    expect(screen.queryByTestId("qcms-publish-nothing-committed")).toBeNull();

    await user.click(screen.getByRole("button", { name: t("forms.publish.next") }));
    await user.click(screen.getByRole("button", { name: /^Publish to /u }));
    await screen.findByTestId("qcms-publish-uncertain");
    await user.click(screen.getByRole("button", { name: t("forms.publish.lookup") }));

    expect(await screen.findByTestId("qcms-publish-nothing-committed")).toBeTruthy();
  });

  it("replays the same key after a lookup that found nothing committed", async () => {
    const confirm = vi
      .fn<Parameters<typeof PublishWizard>[0]["confirm"]>()
      .mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockResolvedValueOnce({ status: "done", version: 3, froze: false, releases: [] });
    const user = await toReview({
      confirm,
      lookup: () => Promise.resolve({ status: "not-committed" }),
    });

    await user.click(screen.getByRole("button", { name: /^Publish to /u }));
    await screen.findByTestId("qcms-publish-uncertain");
    await user.click(screen.getByRole("button", { name: t("forms.publish.lookup") }));
    await screen.findByTestId("qcms-publish-nothing-committed");
    await user.click(screen.getByRole("button", { name: /^Publish to /u }));

    await screen.findByTestId("qcms-publish-result");
    expect(confirm.mock.calls[1]?.[0].idempotencyKey).toBe(
      confirm.mock.calls[0]?.[0].idempotencyKey,
    );
  });
});

describe("the fixed prod floor", () => {
  it("states the floor wherever production is a destination", async () => {
    const user = userEvent.setup();
    render(
      <PublishWizard
        formId="frm_intake"
        versions={[2, 1]}
        hasDraft={false}
        canPublishDraft={false}
        draft={null}
        review={() => Promise.resolve({ ok: true, data: PROD_REVIEW })}
        confirm={() => Promise.resolve({ status: "idle" })}
        lookup={() => Promise.resolve({ status: "idle" })}
        secureCookies={false}
      />,
    );

    await user.click(screen.getByRole("button", { name: t("forms.publish.next") }));

    expect((await screen.findByTestId("qcms-publish-prod-floor")).textContent).toBe(
      t("forms.publish.destinations.prodFloor"),
    );
  });

  it("says prod is the only environment where the floor does not apply", async () => {
    const user = userEvent.setup();
    render(
      <PublishWizard
        formId="frm_intake"
        versions={[2, 1]}
        hasDraft={false}
        canPublishDraft={false}
        draft={null}
        review={() =>
          Promise.resolve({ ok: true, data: { ...PROD_REVIEW, productionFloor: false } })
        }
        confirm={() => Promise.resolve({ status: "idle" })}
        lookup={() => Promise.resolve({ status: "idle" })}
        secureCookies={false}
      />,
    );

    await user.click(screen.getByRole("button", { name: t("forms.publish.next") }));

    const notice = await screen.findByTestId("qcms-publish-prod-floor");
    expect(notice.dataset["floor"]).toBe("false");
    expect(notice.textContent).toBe(t("forms.publish.destinations.prodOnly"));
  });

  it("names the environments the refusal will accept, from the blocker itself", async () => {
    const user = userEvent.setup();
    render(
      <PublishWizard
        formId="frm_intake"
        versions={[2, 1]}
        hasDraft={false}
        canPublishDraft={false}
        draft={null}
        review={() =>
          Promise.resolve({
            ok: true,
            data: {
              ...PROD_REVIEW,
              targets: [
                {
                  ...PROD_TARGET,
                  blockers: [{ code: "TEST_RELEASE_REQUIRED", requiresAnyOf: ["test", "staging"] }],
                },
              ],
            },
          })
        }
        confirm={() => Promise.resolve({ status: "idle" })}
        lookup={() => Promise.resolve({ status: "idle" })}
        secureCookies={false}
      />,
    );

    await user.click(screen.getByRole("button", { name: t("forms.publish.next") }));

    const blocker = await screen.findByTestId("qcms-publish-blocker");
    expect(blocker.dataset["code"]).toBe("TEST_RELEASE_REQUIRED");
    // Any one of them satisfies the rule, so the sentence offers them as alternatives.
    expect(blocker.textContent).toBe(
      t("forms.publish.blocked.priorRelease", { environments: "test or staging" }),
    );
    expect(
      screen.getByRole("checkbox", { name: environmentLabel("prod") }).hasAttribute("disabled"),
    ).toBe(true);
  });
});

describe("a refusal says which rule refused it", () => {
  async function blockerFor(review: ReleaseReview): Promise<HTMLElement> {
    const fromDraft = review.source.kind === "draft";
    const user = userEvent.setup();
    render(
      <PublishWizard
        formId="frm_intake"
        versions={[2, 1]}
        hasDraft={fromDraft}
        canPublishDraft={fromDraft}
        draft={null}
        review={() => Promise.resolve({ ok: true, data: review })}
        confirm={() => Promise.resolve({ status: "idle" })}
        lookup={() => Promise.resolve({ status: "idle" })}
        secureCookies={false}
      />,
    );
    await user.click(screen.getByRole("button", { name: t("forms.publish.next") }));
    return screen.findByTestId("qcms-publish-blocker");
  }

  const DRAFT_SOURCE = { kind: "draft", draftRevision: 3 } as const;
  const DRAFT_BLOCKED = [{ code: "DRAFT_PUBLISH_NOT_ALLOWED", requiresAnyOf: [] }];
  const AUTHOR_BLOCKED = [{ code: "APPROVER_IS_AUTHOR", requiresAnyOf: [] }];

  it("states the fixed floor where production refuses a draft", async () => {
    const blocker = await blockerFor({
      source: DRAFT_SOURCE,
      workflowRevision: null,
      workflowSource: "default",
      productionFloor: true,
      targets: [{ ...PROD_TARGET, blockers: DRAFT_BLOCKED }],
    });
    expect(blocker.textContent).toBe(
      t("forms.publish.blocked.draftNotAllowedProd", { environment: environmentLabel("prod") }),
    );
  });

  // The floor is off, so the stored revision refused it and there is nowhere else to publish first.
  it("sends nobody to a non-prod environment a prod-only deployment does not serve", async () => {
    const blocker = await blockerFor({
      source: DRAFT_SOURCE,
      workflowRevision: 4,
      workflowSource: "configured",
      productionFloor: false,
      targets: [{ ...PROD_TARGET, blockers: DRAFT_BLOCKED }],
    });
    expect(blocker.textContent).toBe(
      t("forms.publish.blocked.draftNotAllowedOnly", { environment: environmentLabel("prod") }),
    );
  });

  it("names the configured rule where a non-production environment refuses one", async () => {
    const blocker = await blockerFor({
      source: DRAFT_SOURCE,
      workflowRevision: 2,
      workflowSource: "configured",
      productionFloor: true,
      targets: [
        { ...PROD_TARGET, environment: "staging", protected: false, blockers: DRAFT_BLOCKED },
      ],
    });
    expect(blocker.textContent).toBe(
      t("forms.publish.blocked.draftNotAllowed", { environment: environmentLabel("staging") }),
    );
  });

  it("offers no approver for a draft, which second approval cannot hold yet", async () => {
    const blocker = await blockerFor({
      source: DRAFT_SOURCE,
      workflowRevision: null,
      workflowSource: "default",
      productionFloor: false,
      targets: [{ ...PROD_TARGET, blockers: AUTHOR_BLOCKED }],
    });
    expect(blocker.textContent).toBe(t("forms.publish.blocked.draftSecondApproval"));
  });

  it("keeps the frozen wording when the source is an existing version", async () => {
    const blocker = await blockerFor({
      ...PROD_REVIEW,
      targets: [{ ...PROD_TARGET, blockers: AUTHOR_BLOCKED }],
    });
    expect(blocker.textContent).toBe(
      t("forms.publish.blocked.approverIsAuthor", { environment: environmentLabel("prod") }),
    );
  });
});

describe("moving between steps", () => {
  it("puts focus on the step that replaced the one the pressed control went with", async () => {
    const user = userEvent.setup();
    render(
      <PublishWizard
        formId="frm_intake"
        versions={[2, 1]}
        hasDraft={false}
        canPublishDraft={false}
        draft={null}
        review={() => Promise.resolve({ ok: true, data: PROD_REVIEW })}
        confirm={() => Promise.resolve({ status: "idle" })}
        lookup={() => Promise.resolve({ status: "idle" })}
        secureCookies={false}
      />,
    );
    expect(document.activeElement).toBe(document.body);

    await user.click(screen.getByRole("button", { name: t("forms.publish.next") }));
    await screen.findByTestId("qcms-publish-destinations");
    expect(document.activeElement?.textContent).toContain(t("forms.publish.step.destinations"));
    expect(screen.getByTestId("qcms-publish-step-status").textContent).toBe(
      t("forms.publish.step.announce", { step: t("forms.publish.step.destinations") }),
    );

    await user.click(await screen.findByRole("checkbox", { name: environmentLabel("prod") }));
    await user.click(screen.getByRole("button", { name: t("forms.publish.next") }));
    expect(document.activeElement?.textContent).toBe(t("forms.publish.step.review"));

    await user.click(screen.getByRole("button", { name: t("forms.publish.back") }));
    expect(document.activeElement?.textContent).toContain(t("forms.publish.step.destinations"));
  });
});

describe("the wizard names production the way the rest of the admin does", () => {
  it("writes it in a first release's transition, never the configured name", async () => {
    await toReview({
      review: () =>
        Promise.resolve({
          ok: true,
          data: {
            ...PROD_REVIEW,
            targets: [{ ...PROD_TARGET, currentVersion: null, currentSequence: null }],
          },
        }),
    });

    expect(
      screen.getByText(
        t("forms.publish.review.transitionFirst", {
          environment: environmentLabel("prod"),
          version: 2,
        }),
      ),
    ).toBeTruthy();
  });

  it("writes it on the result, for a release and a rollback alike", async () => {
    const user = await toReview({
      confirm: () =>
        Promise.resolve({
          status: "done",
          version: 2,
          releases: [
            { environment: "prod", version: 2, rollback: false },
            { environment: "test", version: 2, rollback: true },
          ],
        }),
    });

    await user.click(screen.getByRole("button", { name: /^Publish to /u }));
    await screen.findByTestId("qcms-publish-result");

    expect(
      screen.getByText(
        t("forms.publish.result.releasedIn", { environment: environmentLabel("prod") }),
        { exact: false },
      ),
    ).toBeTruthy();
    expect(
      screen.getByText(t("forms.publish.result.rolledBackIn", { environment: "test" }), {
        exact: false,
      }),
    ).toBeTruthy();
  });
});
