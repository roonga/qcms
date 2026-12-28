import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { messages } from "@/lib/i18n/en";

import ClaimPage, { generateMetadata } from "./page";

afterEach(cleanup);

const TOKEN = "a-token-this-screen-only-passes-through";

function hiddenFields(container: HTMLElement): Record<string, string> {
  const hidden = container.querySelectorAll<HTMLInputElement>('input[type="hidden"]');
  return Object.fromEntries([...hidden].map((input) => [input.name, input.value]));
}

describe("the claim screen's tab follows its heading (issue 1319)", () => {
  it.each([
    [{ purpose: "reset", use: "verify" }, "Set up two-step verification again"],
    [{ purpose: "reset", use: "set" }, "Set a new password"],
    [{ purpose: "reactivated", use: "set" }, "Set up your sign-in again"],
    [{ purpose: "account-created", use: "set" }, "Set up your sign-in"],
  ])("titles %o with its own heading", async (hint, heading) => {
    const meta = await generateMetadata({
      searchParams: Promise.resolve({ token: TOKEN, ...hint }),
    });

    expect(meta.title).toContain(heading);
  });

  it("keeps the refusal title when the link carried no token", async () => {
    const meta = await generateMetadata({ searchParams: Promise.resolve({}) });

    expect(meta.title).toContain(messages["claim.refusedTitle"]);
  });
});

describe("a link whose purpose and use cannot go together (issue 1319)", () => {
  it("draws one coherent state instead of reactivation copy over a kept-password field", async () => {
    render(
      await ClaimPage({
        searchParams: Promise.resolve({ token: TOKEN, purpose: "reactivated", use: "verify" }),
      }),
    );

    expect(screen.getByRole("heading", { name: messages["claim.title"] })).toBeTruthy();
    expect(screen.queryByLabelText(/current password/i)).toBeNull();
    expect(screen.getByLabelText(/^password/i)).toBeTruthy();
  });

  it("passes no hint on to the submit, so the API reads its own record", async () => {
    const { container } = render(
      await ClaimPage({
        searchParams: Promise.resolve({ token: TOKEN, purpose: "reactivated", use: "verify" }),
      }),
    );

    expect(hiddenFields(container)).toEqual({ token: TOKEN });
  });
});

describe("the claim screen asks what the link is for (issue 1319)", () => {
  it("asks for the kept password once on a factor-only reset", async () => {
    render(
      await ClaimPage({
        searchParams: Promise.resolve({ token: TOKEN, purpose: "reset", use: "verify" }),
      }),
    );

    expect(
      screen.getByRole("heading", { name: "Set up two-step verification again" }),
    ).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>(/current password/i).name).toBe(
      "currentPassword",
    );
    expect(screen.queryByLabelText(/confirm password/i)).toBeNull();
  });

  it("asks for a new password twice on a password reset", async () => {
    render(
      await ClaimPage({
        searchParams: Promise.resolve({ token: TOKEN, purpose: "reset", use: "set" }),
      }),
    );

    expect(screen.getByRole("heading", { name: "Set a new password" })).toBeTruthy();
    expect(screen.getByLabelText(/^password/i)).toBeTruthy();
    expect(screen.getByLabelText(/confirm password/i)).toBeTruthy();
    expect(screen.queryByLabelText(/current password/i)).toBeNull();
  });

  it("names the password rule where the password is chosen (issue 1088)", async () => {
    render(await ClaimPage({ searchParams: Promise.resolve({ token: TOKEN }) }));
    expect(screen.getByText(/at least 12 characters/i)).toBeTruthy();
  });

  it("echoes the link's own hint back, so the API can refuse a link drawn wrongly", async () => {
    const { container } = render(
      await ClaimPage({
        searchParams: Promise.resolve({ token: TOKEN, purpose: "reactivated", use: "set" }),
      }),
    );
    expect(hiddenFields(container)).toEqual({
      token: TOKEN,
      purpose: "reactivated",
      passwordUse: "set",
    });
  });

  /**
   * Links minted before the hint existed, and links whose hint was tampered into something
   * that does not parse, both land here. The screen asks for a new password, which is what
   * every link asked for before, and the API decides from its own record either way.
   */
  it("asks for a new password where the link carries no usable hint", async () => {
    for (const params of [
      { token: TOKEN },
      { token: TOKEN, purpose: "not-a-purpose", use: "set" },
      { token: TOKEN, purpose: "reset", use: "sideways" },
    ]) {
      const { container } = render(await ClaimPage({ searchParams: Promise.resolve(params) }));
      expect(screen.getAllByRole("heading", { name: messages["claim.title"] }).length).toBe(1);
      expect(screen.getAllByLabelText(/confirm password/i).length).toBe(1);
      expect(hiddenFields(container)).toEqual({ token: TOKEN });
      cleanup();
    }
  });

  it("still offers the form for a token it cannot judge, because judging it is the submit", async () => {
    const { container } = render(
      await ClaimPage({ searchParams: Promise.resolve({ token: "spent-or-unknown" }) }),
    );
    expect(container.querySelector("form")).toBeTruthy();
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
