import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PublishWizard } from "./publish-wizard.tsx";
import type { PublishBlockers } from "../../lib/forms/publish-blockers.ts";
import type { DraftForm } from "../../lib/forms/types.ts";
import { t, tPlural } from "../../lib/i18n/en.ts";
import { unexpected } from "../../lib/ops/unexpected.ts";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh }) }));

const DRAFT: DraftForm = {
  formId: "frm_eoi",
  defaultLocale: "en",
  title: { en: "Expression of interest" },
  steps: [],
  rules: [],
};

const QUESTIONS: PublishBlockers = {
  questions: [
    { questionId: "q_eoi_email", version: 1, label: "Email address" },
    { questionId: "q_eoi_days", version: 2, label: "Days you can help" },
  ],
  issues: [],
};

function wizard(props: {
  readonly blockers?: PublishBlockers;
  readonly versions?: readonly number[];
  readonly publishQuestions?: Parameters<typeof PublishWizard>[0]["publishQuestions"];
  readonly review?: Parameters<typeof PublishWizard>[0]["review"];
}) {
  return render(
    <PublishWizard
      formId="frm_eoi"
      versions={props.versions ?? []}
      hasDraft
      canPublishDraft
      draft={DRAFT}
      blockers={props.blockers}
      publishQuestions={props.publishQuestions}
      review={props.review ?? (() => Promise.resolve({ ok: false }))}
      confirm={() => Promise.resolve({ status: "idle" })}
      lookup={() => Promise.resolve({ status: "idle" })}
      secureCookies={false}
    />,
  );
}

beforeEach(() => {
  refresh.mockClear();
});

describe("the first step of a draft the kernel refuses", () => {
  it("names each unpublished question as a link to its own screen, before any destination", () => {
    wizard({ blockers: QUESTIONS });

    expect(screen.getByTestId("qcms-publish-wizard").dataset["step"]).toBe("source");
    const panel = screen.getByTestId("qcms-publish-blockers");
    expect(within(panel).getByRole("heading").textContent).toBe(
      t("forms.publish.blockers.heading.other", { count: 2 }),
    );
    expect(
      within(panel)
        .getByRole("link", {
          name: t("forms.publish.blockers.question", { label: "Email address", version: 1 }),
        })
        .getAttribute("href"),
    ).toBe("/questions/q_eoi_email?v=1");
    expect(
      within(panel)
        .getByRole("link", {
          name: t("forms.publish.blockers.question", { label: "Days you can help", version: 2 }),
        })
        .getAttribute("href"),
    ).toBe("/questions/q_eoi_days?v=2");
  });

  it("offers no way on while the draft is blocked", async () => {
    const review = vi.fn(() => Promise.resolve({ ok: false as const }));
    const user = userEvent.setup();
    wizard({ blockers: QUESTIONS, review });

    const next = screen.getByRole("button", { name: t("forms.publish.next") });
    expect(next.hasAttribute("disabled")).toBe(true);
    await user.click(next);
    expect(review).not.toHaveBeenCalled();
  });

  it("lists every other refusal with the way to the builder", () => {
    wizard({
      blockers: {
        questions: [],
        issues: [{ key: "a", message: "A step has no items.", location: "on About you" }],
      },
    });

    const issues = screen.getByTestId("qcms-publish-blockers-issues");
    expect(issues.textContent).toContain("A step has no items.");
    expect(issues.textContent).toContain("on About you");
    expect(
      within(issues)
        .getByRole("link", { name: t("forms.publish.blockers.builderLink") })
        .getAttribute("href"),
    ).toBe("/forms/frm_eoi");
    expect(screen.queryByTestId("qcms-publish-blockers-questions")).toBeNull();
  });

  it("leaves an existing version publishable", async () => {
    const user = userEvent.setup();
    wizard({ blockers: QUESTIONS, versions: [1] });

    await user.click(screen.getByText(t("forms.publish.source.version"), { exact: true }));

    expect(screen.queryByTestId("qcms-publish-blockers")).toBeNull();
    expect(
      screen.getByRole("button", { name: t("forms.publish.next") }).hasAttribute("disabled"),
    ).toBe(false);
  });

  it("says nothing when the draft has no blocker", () => {
    wizard({});

    expect(screen.queryByTestId("qcms-publish-blockers")).toBeNull();
    expect(
      screen.getByRole("button", { name: t("forms.publish.next") }).hasAttribute("disabled"),
    ).toBe(false);
  });
});

describe("publishing the blocking questions from the wizard", () => {
  const act = tPlural(
    "forms.publish.blockers.publishQuestions.one",
    "forms.publish.blockers.publishQuestions.other",
    2,
  );

  it("offers no act where the page supplies none", () => {
    wizard({ blockers: QUESTIONS });

    expect(screen.queryByRole("button", { name: act })).toBeNull();
  });

  it("asks before publishing, naming the questions, and publishes nothing on Cancel", async () => {
    const publishQuestions = vi.fn(() =>
      Promise.resolve({ status: "done" as const, published: 2 }),
    );
    const user = userEvent.setup();
    wizard({ blockers: QUESTIONS, publishQuestions });

    await user.click(screen.getByRole("button", { name: act }));

    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.textContent).toContain(
      t("forms.publish.blockers.confirmTitle.other", { count: 2 }),
    );
    expect(dialog.textContent).toContain("Email address");
    expect(dialog.textContent).toContain("Days you can help");
    expect(publishQuestions).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("button", { name: t("forms.action.cancel") }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(publishQuestions).not.toHaveBeenCalled();
  });

  it("publishes on confirmation and re-reads the page", async () => {
    const publishQuestions = vi.fn(() =>
      Promise.resolve({ status: "done" as const, published: 2 }),
    );
    const user = userEvent.setup();
    wizard({ blockers: QUESTIONS, publishQuestions });

    await user.click(screen.getByRole("button", { name: act }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: act }));

    await vi.waitFor(() => {
      expect(refresh).toHaveBeenCalledTimes(1);
    });
    expect(publishQuestions).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("says how far it got when one question is refused", async () => {
    const user = userEvent.setup();
    wizard({
      blockers: QUESTIONS,
      publishQuestions: () =>
        Promise.resolve({ status: "error", published: 1, message: "You cannot publish this." }),
    });

    await user.click(screen.getByRole("button", { name: act }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: act }));

    const status = await screen.findByTestId("qcms-publish-blockers-status");
    await vi.waitFor(() => {
      expect(status.textContent).toBe(
        t("forms.publish.blockers.failed", { published: 1, message: "You cannot publish this." }),
      );
    });
  });

  it("says so when the publish never answers, and publishes nothing more", async () => {
    const user = userEvent.setup();
    wizard({ blockers: QUESTIONS, publishQuestions: () => Promise.reject(new Error("offline")) });

    await user.click(screen.getByRole("button", { name: act }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: act }));

    const status = await screen.findByTestId("qcms-publish-blockers-status");
    await vi.waitFor(() => {
      expect(status.textContent).toBe(
        t("forms.publish.blockers.failed", { published: 0, message: unexpected() }),
      );
    });
  });
});
