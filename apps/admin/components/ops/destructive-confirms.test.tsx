import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { SecureLinks } from "../forms/secure-links.tsx";
import { DeadLetters } from "./dead-letters.tsx";
import { EndpointProposals } from "./endpoint-proposals.tsx";
import { EraseDialog } from "./erase-dialog.tsx";
import { WebhookConfig } from "./webhook-config.tsx";
import { IDLE_REVOKE } from "../../lib/forms/builder-state.ts";
import { environmentLabel } from "../../lib/environment.ts";
import { t } from "../../lib/i18n/index.ts";
import type { DeadLetterItem, EndpointProposal, WebhookSummary } from "../../lib/ops/types.ts";

const SESSION = "ses_01jx4k9m2qabc123";
const URL_ONE = "https://hooks.example.test/intake";
const TEST = environmentLabel("test");

const HOOK: WebhookSummary = {
  webhookId: "whk_1",
  url: URL_ONE,
  active: true,
  deactivatedAt: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const DEAD: DeadLetterItem = {
  deliveryId: "dlv_1",
  eventId: "evt_1",
  eventType: "response.submitted",
  webhookId: "whk_1",
  formId: "form-1",
  url: URL_ONE,
  attempts: 5,
  lastError: "502 Bad Gateway",
  deadLetteredAt: "2026-01-02T00:00:00.000Z",
  createdAt: "2026-01-01T00:00:00.000Z",
};

const idle = () => Promise.resolve({ status: "idle" as const });

describe("the erasure confirmation", () => {
  function renderErase(): void {
    render(
      <EraseDialog
        sessionId={SESSION}
        environment="prod"
        isPending={false}
        onConfirm={() => undefined}
        onClose={() => undefined}
      />,
    );
  }

  it("names the environment in its title and on its button", () => {
    renderErase();
    const dialog = screen.getByRole("alertdialog");
    const production = environmentLabel("prod");
    expect(
      within(dialog).getByRole("heading", {
        name: t("ops.erase.title", { environment: production }),
      }),
    ).toBeTruthy();
    expect(
      within(dialog).getByRole("button", {
        name: t("ops.erase.confirm", { environment: production }),
      }),
    ).toBeTruthy();
  });

  it("highlights the last 8 characters and enables erasure on exactly those", async () => {
    const user = userEvent.setup();
    renderErase();
    const dialog = screen.getByRole("alertdialog");
    expect(within(dialog).getByTestId("qcms-erase-token").querySelector("mark")?.textContent).toBe(
      "2qabc123",
    );
    const button = within(dialog).getByRole("button", { name: /^Erase permanently/u });
    const box = within(dialog).getByRole("textbox", { name: t("ops.erase.confirmLabel") });

    await user.type(box, SESSION);
    expect(button.hasAttribute("disabled")).toBe(true);
    await user.clear(box);
    await user.type(box, "2qabc123");
    expect(button.hasAttribute("disabled")).toBe(false);
  });
});

describe("the webhook row actions and their confirms", () => {
  function renderHooks(): void {
    render(
      <WebhookConfig
        environment="test"
        webhooks={{ ok: true, data: [HOOK] }}
        create={idle}
        rotate={idle}
        deactivate={idle}
        reactivate={idle}
        retarget={idle}
      />,
    );
  }

  it("names the endpoint on every row button, visible text first", () => {
    renderHooks();
    for (const key of ["retarget", "rotate", "deactivate"] as const) {
      const button = screen.getByRole("button", {
        name: t(`ops.webhooks.${key}Row`, { url: URL_ONE }),
      });
      expect(button.querySelector('[aria-hidden="true"]')?.textContent).toBe(
        t(`ops.webhooks.${key}`),
      );
    }
    expect(screen.getByTestId("qcms-webhooks-scope").textContent).toBe(
      t("ops.webhooks.environmentScope", { environment: TEST }),
    );
  });

  it("names the endpoint and the environment in the rotate and deactivate confirms", async () => {
    const user = userEvent.setup();
    renderHooks();
    for (const key of ["rotate", "deactivate"] as const) {
      await user.click(
        screen.getByRole("button", { name: t(`ops.webhooks.${key}Row`, { url: URL_ONE }) }),
      );
      const dialog = await screen.findByRole("alertdialog");
      const confirm = key === "rotate" ? "confirmRotate" : "confirmDeactivate";
      expect(
        within(dialog).getByRole("heading", {
          name: t(`ops.webhooks.${key}Title`, { url: URL_ONE, environment: TEST }),
        }),
      ).toBeTruthy();
      expect(
        within(dialog).getByRole("button", {
          name: t(`ops.webhooks.${confirm}`, { environment: TEST }),
        }),
      ).toBeTruthy();
      await user.click(within(dialog).getByRole("button", { name: t("ops.common.cancel") }));
    }
  });

  it("asks for a new URL in an alertdialog that names the endpoint and environment", async () => {
    const user = userEvent.setup();
    renderHooks();
    await user.click(
      screen.getByRole("button", { name: t("ops.webhooks.retargetRow", { url: URL_ONE }) }),
    );
    const dialog = await screen.findByRole("alertdialog");
    expect(
      within(dialog).getByRole("heading", {
        name: t("ops.webhooks.retargetTitle", { url: URL_ONE, environment: TEST }),
      }),
    ).toBeTruthy();
    expect(
      within(dialog).getByRole("button", {
        name: t("ops.webhooks.confirmRetarget", { environment: TEST }),
      }),
    ).toBeTruthy();
  });

  it("names the environment in the empty state, and keeps adding an endpoint a plain dialog", async () => {
    const user = userEvent.setup();
    render(
      <WebhookConfig
        environment="test"
        webhooks={{ ok: true, data: [] }}
        create={idle}
        rotate={idle}
        deactivate={idle}
        reactivate={idle}
        retarget={idle}
      />,
    );
    const empty = screen.getByTestId("qcms-webhooks-empty");
    expect(empty.textContent).toContain(t("ops.webhooks.empty", { environment: TEST }));
    await user.click(within(empty).getByRole("button"));
    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});

describe("revoking a secure link", () => {
  it("names the link on its row button and the link and environment in the confirm", async () => {
    const user = userEvent.setup();
    render(
      <SecureLinks
        formId="frm_one"
        environment="test"
        links={{
          ok: true,
          data: [
            {
              linkId: "lnk_t1",
              environment: "test",
              state: "active",
              oneTime: false,
              expiresAt: "2027-01-01T00:00:00.000Z",
              consumedAt: null,
              revokedAt: null,
              createdAt: "2026-01-01T00:00:00.000Z",
            },
          ],
        }}
        availability="available"
        maxBatch={10}
        mint={() => Promise.resolve({ status: "minted" as const, links: [] })}
        revoke={() => Promise.resolve(IDLE_REVOKE)}
      />,
    );
    await user.click(
      screen.getByRole("button", { name: t("forms.links.revokeRow", { linkId: "lnk_t1" }) }),
    );
    const dialog = await screen.findByRole("alertdialog");
    expect(
      within(dialog).getByRole("heading", {
        name: t("forms.links.revokeTitle", { linkId: "lnk_t1", environment: TEST }),
      }),
    ).toBeTruthy();
    expect(
      within(dialog).getByRole("button", {
        name: t("forms.links.confirmRevoke", { environment: TEST }),
      }),
    ).toBeTruthy();
  });
});

describe("redelivering the whole dead-letter queue", () => {
  it("names the environment in the confirm and the queue", async () => {
    const user = userEvent.setup();
    render(
      <DeadLetters
        environment="test"
        deadLetters={{ ok: true, data: [DEAD] }}
        formNames={{}}
        redeliver={idle}
        redeliverAll={idle}
      />,
    );
    expect(screen.getByTestId("qcms-dead-letters-scope").textContent).toBe(
      t("ops.deadLetters.environmentScope", { environment: TEST }),
    );
    await user.click(screen.getByRole("button", { name: t("ops.deadLetters.redeliverAll") }));
    const dialog = await screen.findByRole("alertdialog");
    expect(
      within(dialog).getByRole("heading", {
        name: t("ops.deadLetters.redeliverAllTitle", { environment: TEST }),
      }),
    ).toBeTruthy();
    expect(
      within(dialog).getByRole("button", {
        name: t("ops.deadLetters.confirmRedeliverAll", { environment: TEST }),
      }),
    ).toBeTruthy();
  });
});

describe("confirming an endpoint change waiting for approval", () => {
  it("names the environment in its title and on its button", async () => {
    const user = userEvent.setup();
    const proposal: EndpointProposal = {
      proposalId: "wep_one",
      webhookId: "whk_1",
      environment: "test",
      kind: "deactivate",
      url: null,
      active: null,
      rotatesSecret: false,
      proposedBy: "au_alice",
      proposedAt: "2026-10-22T09:00:00.000Z",
      confirmedBy: null,
      confirmedAt: null,
      appliedAt: null,
    };
    render(
      <EndpointProposals
        proposals={{ ok: true, data: [proposal] }}
        confirm={idle}
        withdraw={idle}
      />,
    );
    await user.click(screen.getByRole("button", { name: t("ops.proposals.confirm") }));
    const dialog = await screen.findByRole("alertdialog");
    expect(
      within(dialog).getByRole("heading", {
        name: t("ops.proposals.confirmTitle", { environment: TEST }),
      }),
    ).toBeTruthy();
    expect(
      within(dialog).getByRole("button", {
        name: t("ops.proposals.confirmIn", { environment: TEST }),
      }),
    ).toBeTruthy();
  });
});
