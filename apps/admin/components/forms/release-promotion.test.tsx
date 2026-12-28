import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { PublishWizard } from "./publish-wizard.tsx";
import { ReleasePanel } from "./release-panel.tsx";
import { VersionHistory } from "./version-history.tsx";
import { environmentLabel } from "../../lib/environment.ts";
import { availabilityText } from "../../lib/forms/availability.ts";
import type { ReleaseReview, ReviewTarget } from "../../lib/forms/release-candidate.ts";
import type { ReleaseRecord } from "../../lib/forms/releases.ts";
import { t } from "../../lib/i18n/en.ts";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

function row(environment: string, version: number, sequence: number): ReleaseRecord {
  return {
    formId: "frm_intake",
    environment,
    version,
    sequence,
    fromEnvironment: null,
    releasedBy: "usr_alice",
    releasedByEmail: null,
    releasedAt: "2026-10-01T00:00:00.000Z",
    approvedBy: null,
    approvedByEmail: null,
    replacedVersion: null,
    rollback: false,
    closed: false,
  };
}

// Newest first: test served v2, then went back to v1; dev serves v2 now.
const HISTORY: readonly ReleaseRecord[] = [row("test", 1, 2), row("dev", 2, 1), row("test", 2, 1)];

const RULE_OFF = { required: false, viewer: "au_viewer", authorOf: {} } as const;

function panel(selectedEnvironment: string) {
  return (
    <ReleasePanel
      releases={HISTORY}
      versions={[2, 1]}
      environments={["dev", "test", "prod"]}
      selectedEnvironment={selectedEnvironment}
      release={() => Promise.resolve({ status: "idle" })}
      twoPerson={RULE_OFF}
    />
  );
}

async function openDialog(selectedEnvironment: string): Promise<HTMLElement> {
  const user = userEvent.setup();
  render(panel(selectedEnvironment));
  await user.click(screen.getByRole("button", { name: t("forms.releases.action") }));
  return screen.findByRole("alertdialog");
}

describe("the release dialog's sources", () => {
  it("offers only environments serving the version now, and starts on one", async () => {
    const user = userEvent.setup();
    const dialog = await openDialog("prod");
    const trigger = within(dialog)
      .getAllByRole("button")
      .find((button) => button.textContent.includes("dev"));
    if (trigger === undefined) throw new Error("the source picker is missing");
    expect(trigger.textContent).toContain("dev");

    await user.click(trigger);
    const options = (await screen.findAllByRole("option")).map((option) => option.textContent);
    expect(options).toEqual([t("forms.releases.fromNone"), "dev"]);
  });

  it("disables Confirm for the version already live there", async () => {
    const dialog = await openDialog("dev");
    const confirm = within(dialog).getByRole("button", {
      name: t("forms.releases.confirm", { environment: "dev" }),
    });
    expect(
      confirm.hasAttribute("disabled") || confirm.getAttribute("aria-disabled") === "true",
    ).toBe(true);
  });

  it("warns of a rollback only for a version that environment served before", async () => {
    const dialog = await openDialog("test");
    expect(within(dialog).getByTestId("qcms-release-rollback-warning").textContent).toContain(
      t("forms.releases.rollbackWarning", { environment: "test", version: 2, current: 1 }),
    );
  });

  it("does not call an older version a rollback where it was never live", async () => {
    const dialog = await openDialog("prod");
    expect(within(dialog).queryByTestId("qcms-release-rollback-warning")).toBeNull();
  });
});

function target(environment: string, overrides: Partial<ReviewTarget> = {}): ReviewTarget {
  return {
    environment,
    currentVersion: null,
    currentSequence: null,
    closed: false,
    evidence: [],
    promotableFrom: [],
    blockers: [],
    twoPerson: { applies: false, refusedAsAuthor: false, heldForApproval: false },
    protected: environment === "prod",
    ...overrides,
  };
}

function review(targets: readonly ReviewTarget[]): ReleaseReview {
  return {
    source: { kind: "version", version: 2, publishedBy: null, publishedByEmail: null },
    workflowRevision: null,
    workflowSource: "default",
    productionFloor: true,
    targets,
  };
}

function wizard(input: {
  readonly targets: readonly ReviewTarget[];
  readonly confirm: Parameters<typeof PublishWizard>[0]["confirm"];
  readonly workingEnvironment?: string;
}) {
  return (
    <PublishWizard
      formId="frm_intake"
      versions={[2, 1]}
      hasDraft
      canPublishDraft
      draft={null}
      review={() => Promise.resolve({ ok: true, data: review(input.targets) })}
      confirm={input.confirm}
      lookup={() => Promise.resolve({ status: "idle" })}
      secureCookies={false}
      prefill={{ version: 2, from: "test", to: "prod" }}
      workingEnvironment={input.workingEnvironment}
    />
  );
}

describe("a promotion started from a live row", () => {
  it("opens on the destination, records the named serving source, and says where it lands", async () => {
    const user = userEvent.setup();
    const confirm = vi
      .fn<Parameters<typeof PublishWizard>[0]["confirm"]>()
      .mockResolvedValue({ status: "done", version: 2, releases: [] });
    render(
      wizard({
        targets: [
          target("test", {
            currentVersion: 2,
            blockers: [{ code: "ALREADY_RELEASED", requiresAnyOf: [] }],
          }),
          target("prod", { promotableFrom: ["dev", "test"] }),
        ],
        confirm,
        workingEnvironment: "test",
      }),
    );

    const prod = await screen.findByRole("checkbox", { name: environmentLabel("prod") });
    expect((prod as HTMLInputElement).checked).toBe(true);
    await user.click(screen.getByRole("button", { name: t("forms.publish.next") }));

    expect(screen.getByTestId("qcms-publish-from").textContent).toBe(
      t("forms.publish.review.source", { version: 2, environment: "test" }),
    );
    expect(screen.getByTestId("qcms-publish-elsewhere").textContent).toContain(
      t("forms.publish.review.otherEnvironment", {
        current: "test",
        environments: environmentLabel("prod"),
      }),
    );

    await user.click(screen.getByRole("button", { name: /^Publish to /u }));
    await screen.findByTestId("qcms-publish-result");
    expect(confirm.mock.calls[0]?.[0].targets).toEqual([
      { environment: "prod", expectedSequence: null, fromEnvironment: "test" },
    ]);
  });

  it("records no source where no environment serves the version any more", async () => {
    const user = userEvent.setup();
    const confirm = vi
      .fn<Parameters<typeof PublishWizard>[0]["confirm"]>()
      .mockResolvedValue({ status: "done", version: 2, releases: [] });
    render(
      wizard({
        targets: [
          target("prod", {
            evidence: [
              { environment: "test", version: 2, sequence: 1, releasedAt: "2026-10-01T00:00:00Z" },
            ],
          }),
        ],
        confirm,
        workingEnvironment: "prod",
      }),
    );

    await screen.findByRole("checkbox", { name: environmentLabel("prod") });
    await user.click(screen.getByRole("button", { name: t("forms.publish.next") }));
    expect(screen.queryByTestId("qcms-publish-from")).toBeNull();
    expect(screen.queryByTestId("qcms-publish-elsewhere")).toBeNull();

    await user.click(screen.getByRole("button", { name: /^Publish to /u }));
    await screen.findByTestId("qcms-publish-result");
    expect(confirm.mock.calls[0]?.[0].targets).toEqual([
      { environment: "prod", expectedSequence: null },
    ]);
  });
});

describe("a promotion link naming a destination the review refuses", () => {
  it("leaves every destination unchosen rather than checking a blocked one", async () => {
    render(
      wizard({
        targets: [
          target("test", { promotableFrom: [] }),
          target("prod", {
            promotableFrom: ["test"],
            blockers: [{ code: "TEST_RELEASE_REQUIRED", requiresAnyOf: ["test"] }],
          }),
        ],
        confirm: vi.fn<Parameters<typeof PublishWizard>[0]["confirm"]>(),
        workingEnvironment: "prod",
      }),
    );

    await screen.findByTestId("qcms-publish-destinations");
    for (const checkbox of screen.getAllByRole("checkbox")) {
      expect((checkbox as HTMLInputElement).checked).toBe(false);
    }
  });
});

describe("a version table whose release read failed", () => {
  it("says could not be read in both release columns instead of Nowhere", () => {
    render(
      <VersionHistory
        formId="frm_intake"
        versions={[
          {
            version: 1,
            publishedAt: "2026-10-01T00:00:00.000Z",
            compilerVersion: "0.4.0",
            a2uiSpecVersion: "1.0.0",
            semanticsVersion: "1",
            publishedBy: null,
            publishedByEmail: null,
          },
        ]}
        definitionsByVersion={{}}
        releasesUnread
      />,
    );
    const row = screen.getByRole("row", { name: /version 1\b/u });
    expect(within(row).getAllByText(t("forms.releases.unread"))).toHaveLength(2);
    expect(within(row).queryByText(t("forms.history.releasedNowhere"))).toBeNull();
    expect(within(row).queryByText(t("forms.versions.availableNowhere"))).toBeNull();
  });
});

describe("availability beside the live version", () => {
  it("names the version for Open and Closed, and stands alone for Not live", () => {
    expect(availabilityText("open", 3)).toBe("Open, v3 live");
    expect(availabilityText("closed", 1)).toContain(t("forms.status.closed"));
    expect(availabilityText("unreleased", null)).toBe(t("forms.status.unreleased"));
    expect(availabilityText("open", undefined)).toBe(t("forms.status.open"));
  });
});
