import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { t } from "../../lib/i18n/index.ts";
import { parseResponseQuery } from "../../lib/ops/response-filters.ts";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => undefined, refresh: () => undefined }),
}));

const { ResponseBrowser } = await import("./response-browser.tsx");

const PAGE = {
  ok: true as const,
  data: {
    responses: [
      {
        sessionId: "ses_one",
        formVersion: 1,
        submittedAt: "2026-08-01T10:00:00.000Z",
        accessMode: "anonymous" as const,
        flaggedReason: null,
        answers: {},
      },
    ],
    formVersions: [1],
    page: 1,
    pageSize: 50,
    total: 1,
  },
};

describe("bulk erase focus", { timeout: 30_000 }, () => {
  it("moves focus to the outcome after every erase, the same count twice included", async () => {
    const user = userEvent.setup();
    const erase = vi.fn(() => Promise.resolve({ status: "erased" as const, count: 1 }));
    const parsed = parseResponseQuery({});
    render(
      <ResponseBrowser
        environment="prod"
        formId="frm_one"
        versions={[1]}
        filters={parsed.applied}
        hasFilters={parsed.hasFilters}
        page={PAGE}
        bulkErase={{ identifier: "intake", erase }}
      />,
    );

    for (const round of [1, 2]) {
      await user.click(
        screen.getByRole("checkbox", { name: t("ops.bulkErase.select", { sessionId: "ses_one" }) }),
      );
      await user.click(screen.getByRole("button", { name: t("ops.bulkErase.open") }));
      await user.type(screen.getByRole("textbox", { name: /short name/u }), "intake");
      await user.click(screen.getByRole("button", { name: /^Erase 1 response permanently/u }));
      await waitFor(() => {
        expect(erase).toHaveBeenCalledTimes(round);
        expect(document.activeElement).toBe(
          screen.getByTestId("qcms-bulk-erase-done").closest('[tabindex="-1"]'),
        );
      });
    }
  });
});
