import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { EnvironmentScope } from "./environment-scope.tsx";
import { EnvironmentSwitcher } from "./environment-switcher.tsx";
import { FormActions } from "./forms/form-actions.tsx";
import { FormAvailability } from "./ops/form-availability.tsx";
import { ResponseActions } from "./ops/response-actions.tsx";
import { ResponseDetail } from "./ops/response-detail.tsx";
import { ENVIRONMENT_COOKIE } from "../lib/environment.ts";
import { environmentLabel } from "../lib/environment.ts";
import { t } from "../lib/i18n/index.ts";
import type { ResponseDetail as ResponseDetailData } from "../lib/ops/types.ts";

const refresh = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

const SWITCHED = t("environment.switched", { shown: "prod", current: "test" });

function formAvailability(
  setStatus = () => Promise.resolve({ status: "error", message: SWITCHED }),
) {
  return (
    <FormAvailability
      slug="intake"
      status="open"
      setStatus={setStatus as () => Promise<{ status: "error"; message: string }>}
      environment="prod"
    />
  );
}

// One control waits on the switcher, one does not.
function environmentBoundControls() {
  return (
    <>
      <FormActions formId="form-1" />
      {formAvailability()}
    </>
  );
}

function setCookie(value: string): void {
  document.cookie = `${ENVIRONMENT_COOKIE}=${value}; Path=/`;
}

function becomeVisible(): void {
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

beforeEach(() => {
  refresh.mockClear();
});

afterEach(() => {
  document.cookie = `${ENVIRONMENT_COOKIE}=; Path=/; Max-Age=0`;
});

describe("returning to a tab", () => {
  it("re-reads the page when another tab switched the environment", () => {
    setCookie("prod");
    render(
      <EnvironmentScope selection="prod" unknown={false}>
        {null}
      </EnvironmentScope>,
    );

    setCookie("test");
    becomeVisible();

    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("leaves the page alone when the selection is what it was rendered from", () => {
    setCookie("test");
    render(
      <EnvironmentScope selection="test" unknown={false}>
        {null}
      </EnvironmentScope>,
    );

    becomeVisible();

    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("an unknown environment", () => {
  it("disables close, and leaves the way to the publish wizard alone", () => {
    render(
      <EnvironmentScope selection="test" unknown>
        {environmentBoundControls()}
      </EnvironmentScope>,
    );

    const close = screen.getByRole("button", {
      name: t("forms.lifecycle.close", { environment: environmentLabel("prod") }),
    });

    expect(close.hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("link", { name: t("forms.versions.publishEntry") })).toBeTruthy();
  });

  it("leaves everything enabled outside the unknown state", () => {
    render(
      <EnvironmentScope selection="prod" unknown={false}>
        {formAvailability()}
      </EnvironmentScope>,
    );

    const close = screen.getByRole("button", {
      name: t("forms.lifecycle.close", { environment: environmentLabel("prod") }),
    });
    expect(close.hasAttribute("disabled")).toBe(false);
  });
});

describe("a refusal because another tab switched", { timeout: 30_000 }, () => {
  it("is said inside the close dialog, which stays open", async () => {
    const user = userEvent.setup();
    render(formAvailability());

    await user.click(
      screen.getByRole("button", {
        name: t("forms.lifecycle.close", { environment: environmentLabel("prod") }),
      }),
    );
    const dialog = await screen.findByRole("alertdialog");
    await user.click(
      within(dialog).getByRole("button", {
        name: t("forms.lifecycle.confirmClose", { environment: environmentLabel("prod") }),
      }),
    );

    expect(
      await within(dialog).findByText(t("forms.lifecycle.failed", { message: SWITCHED })),
    ).toBeTruthy();
  });

  it("is said inside the erase dialog", async () => {
    const detail: ResponseDetailData = {
      sessionId: "ses_01HQ",
      formId: "form-1",
      formVersion: 3,
      submittedAt: "2026-01-01T00:00:00.000Z",
      accessMode: "anonymous",
      flaggedReason: null,
      contentHash: "sha256:0000",
      answers: {},
      ledger: [],
    };
    const user = userEvent.setup();
    render(
      <>
        <ResponseActions />
        <ResponseDetail
          detail={detail}
          pins={[]}
          labels={new Map()}
          labelsFailed={false}
          linksHref="/forms/form-1/links"
          environment="prod"
          erase={() => Promise.resolve({ status: "error", message: SWITCHED })}
          unflag={() => Promise.resolve({ status: "error" })}
        />
      </>,
    );

    await user.click(screen.getByRole("button", { name: t("ops.detail.moreActions") }));
    await user.click(await screen.findByRole("menuitem", { name: t("ops.erase.button") }));
    const dialog = await screen.findByTestId("qcms-erase-dialog");
    await user.type(
      within(dialog).getByRole("textbox", { name: t("ops.erase.confirmLabel") }),
      detail.sessionId.slice(-8),
    );
    await user.click(within(dialog).getByRole("button", { name: /^Erase permanently/u }));

    expect(
      await within(dialog).findByText(t("ops.erase.failed", { message: SWITCHED })),
    ).toBeTruthy();
    expect(screen.queryByTestId("qcms-tombstone")).toBeNull();
  });
});

describe("the switcher after a re-read", () => {
  it("shows the selection the server re-rendered, not the one it was mounted with", () => {
    const { rerender } = render(
      <EnvironmentSwitcher environments={["prod", "test"]} selected="prod" secureCookies={false} />,
    );
    const control = screen.getByTestId("qcms-environment-switcher");
    expect(control.getAttribute("data-environment")).toBe("prod");

    rerender(
      <EnvironmentSwitcher environments={["prod", "test"]} selected="test" secureCookies={false} />,
    );

    expect(control.getAttribute("data-environment")).toBe("test");
    expect(
      screen.getByRole("button", {
        name: t("environment.trigger", { environment: environmentLabel("test") }),
      }),
    ).toBeTruthy();
  });
});
