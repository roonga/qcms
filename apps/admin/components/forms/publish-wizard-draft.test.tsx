import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { PublishWizard } from "./publish-wizard.tsx";
import { environmentLabel } from "../../lib/environment.ts";
import { ENVIRONMENT_COOKIE } from "../../lib/environment.ts";
import type { ReleaseReview } from "../../lib/forms/release-candidate.ts";
import type { DraftForm } from "../../lib/forms/types.ts";
import { t, tPlural } from "../../lib/i18n/en.ts";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const DRAFT: DraftForm = {
  formId: "frm_intake",
  defaultLocale: "en",
  title: { en: "Intake" },
  steps: [
    { stepId: "step-1", title: { en: "About you" }, items: [] },
    { stepId: "step-2", title: { en: "Your vehicle" }, items: [] },
  ],
  rules: [],
};

const TEST_ONLY: ReleaseReview = {
  source: { kind: "draft", draftRevision: 7 },
  workflowRevision: null,
  workflowSource: "default",
  productionFloor: true,
  targets: [
    {
      environment: "test",
      currentVersion: null,
      currentSequence: null,
      closed: false,
      evidence: [],
      promotableFrom: [],
      blockers: [],
      twoPerson: { applies: false, refusedAsAuthor: false, heldForApproval: false },
      protected: false,
    },
  ],
};

async function toReview(props: {
  readonly confirm?: Parameters<typeof PublishWizard>[0]["confirm"];
  readonly agentAssisted?: boolean;
  readonly portalEnvironments?: readonly string[];
}) {
  const user = userEvent.setup();
  render(
    <PublishWizard
      formId="frm_intake"
      versions={[]}
      hasDraft
      canPublishDraft
      draft={DRAFT}
      {...(props.agentAssisted === undefined ? {} : { agentAssisted: props.agentAssisted })}
      {...(props.portalEnvironments === undefined
        ? {}
        : { portalEnvironments: props.portalEnvironments })}
      review={() => Promise.resolve({ ok: true, data: TEST_ONLY })}
      confirm={props.confirm ?? (() => Promise.resolve({ status: "idle" }))}
      lookup={() => Promise.resolve({ status: "idle" })}
      secureCookies={false}
    />,
  );
  await user.click(screen.getByRole("button", { name: t("forms.publish.next") }));
  await user.click(await screen.findByRole("checkbox", { name: "test" }));
  await user.click(screen.getByRole("button", { name: t("forms.publish.next") }));
  await screen.findByTestId("qcms-publish-review");
  return user;
}

describe("a draft that matches the last publish (issue #1579)", () => {
  it("starts from the newest version, still says so, and still offers the draft", () => {
    render(
      <PublishWizard
        formId="frm_intake"
        versions={[2, 1]}
        hasDraft
        canPublishDraft
        draft={DRAFT}
        changes={{ status: "read", base: DRAFT, draft: DRAFT, steps: [] }}
        review={() => Promise.resolve({ ok: true, data: TEST_ONLY })}
        confirm={() => Promise.resolve({ status: "idle" })}
        lookup={() => Promise.resolve({ status: "idle" })}
        secureCookies={false}
      />,
    );
    const version = screen.getByRole("radio", {
      name: new RegExp(t("forms.publish.source.version"), "u"),
    });
    const draft = screen.getByRole("radio", {
      name: new RegExp(t("forms.publish.source.draft"), "u"),
    });
    expect((version as HTMLInputElement).checked).toBe(true);
    expect((draft as HTMLInputElement).disabled).toBe(false);
    expect(screen.getByText(t("forms.publish.changes.none"))).toBeTruthy();
  });
});

describe("the review step of a draft publish", () => {
  it("reads back what freezing this draft captures", async () => {
    await toReview({});

    expect(screen.getByTestId("qcms-freeze-summary").textContent).toBe(
      t("forms.publish.freezes", {
        steps: tPlural("forms.publish.freezes.steps.one", "forms.publish.freezes.steps.other", 2),
        pins: tPlural("forms.publish.freezes.pins.one", "forms.publish.freezes.pins.other", 0),
        rules: tPlural("forms.publish.freezes.rules.one", "forms.publish.freezes.rules.other", 0),
      }),
    );
    expect(screen.getByText(t("forms.publish.immutable"))).toBeTruthy();
    expect(screen.queryByTestId("qcms-publish-provenance")).toBeNull();
  });

  it("marks an agent-assisted draft before it is frozen (ADR-25)", async () => {
    await toReview({ agentAssisted: true });

    expect(screen.getByTestId("qcms-publish-provenance")).toBeTruthy();
  });

  it("says nothing freezes for an existing version, which has nothing to freeze", async () => {
    const user = userEvent.setup();
    render(
      <PublishWizard
        formId="frm_intake"
        versions={[1]}
        hasDraft={false}
        canPublishDraft={false}
        draft={DRAFT}
        review={() =>
          Promise.resolve({
            ok: true,
            data: {
              ...TEST_ONLY,
              source: { kind: "version", version: 1, publishedBy: null, publishedByEmail: null },
            },
          })
        }
        confirm={() => Promise.resolve({ status: "idle" })}
        lookup={() => Promise.resolve({ status: "idle" })}
        secureCookies={false}
      />,
    );
    await user.click(screen.getByRole("button", { name: t("forms.publish.next") }));
    await user.click(await screen.findByRole("checkbox", { name: "test" }));
    await user.click(screen.getByRole("button", { name: t("forms.publish.next") }));
    await screen.findByTestId("qcms-publish-review");

    expect(screen.queryByTestId("qcms-freeze-summary")).toBeNull();
  });

  it("names how many issues refused the publish, and where the work list is", async () => {
    const user = await toReview({
      confirm: () =>
        Promise.resolve({
          status: "rejected",
          message: "The draft is not publishable.",
          issues: [
            { code: "STEP_WITHOUT_ITEMS", message: "A step has no items." },
            { code: "RULE_WITHOUT_TARGET", message: "A rule shows nothing." },
          ],
        }),
    });

    await user.click(screen.getByRole("button", { name: /^Publish to /u }));

    const rejected = await screen.findByTestId("qcms-publish-rejected");
    expect(rejected.textContent).toContain(
      t("forms.publish.wizardBlockedCount.other", { count: 2 }),
    );
    expect(
      screen.getByRole("link", { name: t("forms.publish.wizardBlockedLink") }).getAttribute("href"),
    ).toBe("/forms/frm_intake");
  });
});

describe("the destinations step of a draft publish", () => {
  it("offers no way to freeze a draft without making it live", async () => {
    const user = userEvent.setup();
    render(
      <PublishWizard
        formId="frm_intake"
        versions={[]}
        hasDraft
        canPublishDraft
        draft={DRAFT}
        review={() => Promise.resolve({ ok: true, data: TEST_ONLY })}
        confirm={() => Promise.resolve({ status: "idle" })}
        lookup={() => Promise.resolve({ status: "idle" })}
        secureCookies={false}
      />,
    );

    await user.click(screen.getByRole("button", { name: t("forms.publish.next") }));
    await screen.findByTestId("qcms-publish-destinations");

    expect(screen.queryByTestId("qcms-publish-only")).toBeNull();
    expect(screen.getByText(t("forms.publish.destinations.pickOne"))).toBeTruthy();
    expect(
      screen.getByRole("button", { name: t("forms.publish.next") }).hasAttribute("disabled"),
    ).toBe(true);
  });
});

describe("the recorded outcome's way into Operations", () => {
  it("makes the environment selection, then opens Operations on it", async () => {
    push.mockClear();
    document.cookie = `${ENVIRONMENT_COOKIE}=prod; Path=/`;
    const user = await toReview({
      confirm: () =>
        Promise.resolve({
          status: "done",
          version: 1,
          froze: true,
          releases: [{ environment: "test", version: 1, rollback: false }],
        }),
    });

    await user.click(screen.getByRole("button", { name: /^Publish to /u }));
    await screen.findByTestId("qcms-publish-result");
    await user.click(
      screen.getByRole("button", {
        name: t("forms.publish.result.operations", { environment: "test" }),
      }),
    );

    expect(document.cookie).toContain(`${ENVIRONMENT_COOKIE}=test`);
    expect(push).toHaveBeenCalledWith("/operations");
  });
});

describe("an environment the portal does not serve", () => {
  const published = () =>
    Promise.resolve({
      status: "done" as const,
      version: 1,
      froze: true,
      releases: [{ environment: "test", version: 1, rollback: false }],
    });
  const unserved = t("forms.publish.result.unserved", { environment: "test" });

  async function publishWith(portalEnvironments?: readonly string[]) {
    const user = await toReview({
      confirm: published,
      ...(portalEnvironments === undefined ? {} : { portalEnvironments }),
    });
    await user.click(screen.getByRole("button", { name: /^Publish to /u }));
    return screen.findByTestId("qcms-publish-result");
  }

  it("says its secure links do not open yet when the portal's list leaves it out", async () => {
    const result = await publishWith([]);
    expect(result.textContent).toContain(unserved);
  });

  it("says nothing once the portal serves it", async () => {
    const result = await publishWith(["test"]);
    expect(result.textContent).not.toContain(unserved);
  });

  it("says nothing when the admin is not told the portal's list", async () => {
    const result = await publishWith();
    expect(result.textContent).not.toContain(unserved);
  });
});

describe("a promotion's recorded source", () => {
  it("records an environment serving the version now, and never itself", async () => {
    const user = userEvent.setup();
    const confirm = vi
      .fn<Parameters<typeof PublishWizard>[0]["confirm"]>()
      .mockResolvedValue({ status: "done", version: 1, releases: [] });
    render(
      <PublishWizard
        formId="frm_intake"
        versions={[1]}
        hasDraft={false}
        canPublishDraft={false}
        draft={null}
        review={() =>
          Promise.resolve({
            ok: true,
            data: {
              source: { kind: "version", version: 1, publishedBy: null, publishedByEmail: null },
              workflowRevision: null,
              workflowSource: "default",
              productionFloor: true,
              targets: [
                {
                  environment: "prod",
                  currentVersion: null,
                  currentSequence: null,
                  closed: false,
                  evidence: [
                    {
                      environment: "prod",
                      version: 1,
                      sequence: 1,
                      releasedAt: "2026-10-01T00:00:00.000Z",
                    },
                    {
                      environment: "test",
                      version: 1,
                      sequence: 2,
                      releasedAt: "2026-10-02T00:00:00.000Z",
                    },
                  ],
                  promotableFrom: ["test"],
                  blockers: [],
                  twoPerson: { applies: false, refusedAsAuthor: false, heldForApproval: false },
                  protected: true,
                },
              ],
            },
          })
        }
        confirm={confirm}
        lookup={() => Promise.resolve({ status: "idle" })}
        secureCookies={false}
      />,
    );

    await user.click(screen.getByRole("button", { name: t("forms.publish.next") }));
    await user.click(await screen.findByRole("checkbox", { name: environmentLabel("prod") }));
    await user.click(screen.getByRole("button", { name: t("forms.publish.next") }));
    await user.click(await screen.findByRole("button", { name: /^Publish to /u }));

    await screen.findByTestId("qcms-publish-result");
    expect(confirm.mock.calls[0]?.[0].targets[0]).toMatchObject({
      environment: "prod",
      fromEnvironment: "test",
    });
  });
});
