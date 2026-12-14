import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { messages } from "@/lib/i18n/en";
import type { ClaimContext } from "@/lib/server/claim-context";

import ClaimPage from "./page";

let context: ClaimContext | undefined;

vi.mock("next/headers", () => ({ headers: () => Promise.resolve(new Headers()) }));

vi.mock("@/lib/server/claim-context", () => ({
  readClaimContext: () => Promise.resolve(context),
}));

beforeEach(() => {
  context = { purpose: "account-created", passwordUse: "set" };
});

afterEach(cleanup);

const TOKEN = "a-token-this-screen-only-passes-through";

describe("the claim screen asks what the link is for (issue 1319)", () => {
  it("asks for the kept password once on a factor-only reset", async () => {
    context = { purpose: "reset", passwordUse: "verify" };
    render(await ClaimPage({ searchParams: Promise.resolve({ token: TOKEN }) }));

    expect(screen.getByRole("heading", { name: "Set up your second factor again" })).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>(/current password/i).name).toBe(
      "currentPassword",
    );
    expect(screen.queryByLabelText(/confirm password/i)).toBeNull();
  });

  it("asks for a new password twice on a password reset", async () => {
    context = { purpose: "reset", passwordUse: "set" };
    render(await ClaimPage({ searchParams: Promise.resolve({ token: TOKEN }) }));

    expect(screen.getByRole("heading", { name: "Set a new password" })).toBeTruthy();
    expect(screen.getByLabelText(/^password/i)).toBeTruthy();
    expect(screen.getByLabelText(/confirm password/i)).toBeTruthy();
    expect(screen.queryByLabelText(/current password/i)).toBeNull();
  });

  it("names the password rule where the password is chosen (issue 1088)", async () => {
    render(await ClaimPage({ searchParams: Promise.resolve({ token: TOKEN }) }));
    expect(screen.getByText(/at least 12 characters/i)).toBeTruthy();
  });

  it("carries the token on, and nothing else of the link", async () => {
    const { container } = render(
      await ClaimPage({ searchParams: Promise.resolve({ token: TOKEN }) }),
    );
    const hidden = container.querySelectorAll<HTMLInputElement>('input[type="hidden"]');
    expect([...hidden].map((input) => input.name)).toEqual(["token"]);
    expect(hidden[0]?.value).toBe(TOKEN);
  });

  it("offers no form at all for a link the API would refuse", async () => {
    context = undefined;
    const { container } = render(
      await ClaimPage({ searchParams: Promise.resolve({ token: TOKEN }) }),
    );
    expect(container.querySelector("form")).toBeNull();
    expect(screen.getByRole("heading", { name: /cannot be used|link/i })).toBeTruthy();
  });

  it("says a spent link needs a resend when the kept password was wrong", async () => {
    render(await ClaimPage({ searchParams: Promise.resolve({ passwordIncorrect: "1" }) }));
    expect(screen.getByText(/the link has now been used/i)).toBeTruthy();
    expect(screen.getByRole("heading", { name: messages["claim.refusedTitle"] })).toBeTruthy();
    expect(screen.queryByText(messages["claim.useLinkAgain"])).toBeNull();
  });

  it("does invite a retry where the link survives the refusal", async () => {
    render(await ClaimPage({ searchParams: Promise.resolve({ throttled: "1" }) }));
    expect(screen.getByText(messages["claim.useLinkAgain"])).toBeTruthy();
  });
});
