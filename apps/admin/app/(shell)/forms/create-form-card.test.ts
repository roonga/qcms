import { beforeEach, describe, expect, it, vi } from "vitest";

const createForm = vi.fn<(...args: readonly unknown[]) => Promise<unknown>>(() =>
  Promise.resolve({ ok: true, data: { formId: "frm_intake" } }),
);

vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/server/session", () => ({
  requireAdminSession: () => Promise.resolve({ token: "test" }),
}));
vi.mock("@/lib/server/forms", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  createForm: (...args: readonly unknown[]) => createForm(...args),
}));

const { createFormForCardAction } = await import("./actions.ts");

describe("creating a form from an assistant card", () => {
  beforeEach(() => {
    createForm.mockClear();
  });

  it("sends the title exactly as the card showed it, so the API's digest matches", async () => {
    await createFormForCardAction({ slug: "intake", defaultLocale: "en", title: "  Intake  " });
    expect(createForm.mock.calls[0]?.[1]).toMatchObject({ title: "  Intake  " });
  });

  it("sends no title when the card's title is blank", async () => {
    await createFormForCardAction({ slug: "intake", defaultLocale: "en", title: "   " });
    expect(createForm.mock.calls[0]?.[1]).not.toHaveProperty("title");
  });
});
