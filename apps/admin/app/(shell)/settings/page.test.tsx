import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import SettingsPage from "./page";

let session = {
  userId: "au_me",
  token: "st_me",
  email: "me@qcms.test",
  name: "Me",
  twoFactorEnabled: true,
  mustChangePassword: false,
  role: null,
};

vi.mock("@/lib/server/session", () => ({
  requireAdminSession: () => Promise.resolve(session),
}));

beforeEach(() => {
  session = { ...session, twoFactorEnabled: true };
});

afterEach(cleanup);

function formActions(container: HTMLElement): string[] {
  return [...container.querySelectorAll("form")].map((form) => form.getAttribute("action") ?? "");
}

describe("My account on one page (issues 1321, 1088)", () => {
  it("draws every section as a heading of its own", async () => {
    render(await SettingsPage({ searchParams: Promise.resolve({}) }));
    for (const heading of ["My account", "Change password", "Sessions"]) {
      expect(screen.getByRole("heading", { name: heading }), heading).toBeTruthy();
    }
  });

  it("sends each act to its own route, and ends other sessions from one button", async () => {
    const { container } = render(await SettingsPage({ searchParams: Promise.resolve({}) }));
    expect(formActions(container)).toEqual([
      "/settings/password",
      "/settings/two-factor/replace",
      "/settings/recovery-codes",
      "/settings/sessions/revoke-others",
    ]);
    expect(screen.getByRole("button", { name: "Sign out other sessions" })).toBeTruthy();
    expect(screen.getByText("Signs this account out everywhere except here.")).toBeTruthy();
  });

  it("names the password rule where the password is chosen", async () => {
    render(await SettingsPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByText(/at least 12 characters/i)).toBeTruthy();
  });

  it("takes the password to replace the second factor, and says what it costs and when", async () => {
    render(await SettingsPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole("button", { name: "Change authenticator app" })).toBeTruthy();
    // Not "stops working as soon as you confirm": the app in use keeps working until a code
    // from the new one is entered, and the panel has to say so or the copy is the old lie.
    expect(screen.getByText(/keeps working until you enter a code from the new one/i)).toBeTruthy();
  });

  it("says the replacement stood when only the new recovery codes were refused", async () => {
    render(await SettingsPage({ searchParams: Promise.resolve({ codesAfterReplace: "1" }) }));
    const said = screen.getByText(/Your new authenticator app is in place/i);
    expect(said).toBeTruthy();
    // The retry is right there, and the generic refusal does not also appear beside it.
    expect(screen.getByRole("button", { name: "Generate new recovery codes" })).toBeTruthy();
    expect(screen.queryByText(/Those details did not match/i)).toBeNull();
  });

  it("says to come back in a moment when the codes call was throttled, not that the password was wrong", async () => {
    render(
      await SettingsPage({ searchParams: Promise.resolve({ codesAfterReplace: "throttled" }) }),
    );
    expect(screen.getByText(/Your new authenticator app is in place/i)).toBeTruthy();
    expect(screen.getByText(/Too many requests came in just then/i)).toBeTruthy();
    // The account's password was never in question here, so the panel must not say it was.
    expect(screen.queryByText(/password did not match/i)).toBeNull();
  });

  it("summarises the account and links to the panels below it", async () => {
    render(await SettingsPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole("link", { name: "Change your password" })).toHaveProperty(
      "hash",
      "#change-password",
    );
    expect(screen.getByRole("link", { name: "Manage two-step verification" })).toHaveProperty(
      "hash",
      "#two-factor",
    );
  });

  it("offers nothing to replace or regenerate on an account with no factor", async () => {
    session = { ...session, twoFactorEnabled: false };
    const { container } = render(await SettingsPage({ searchParams: Promise.resolve({}) }));
    expect(formActions(container)).toEqual([
      "/settings/password",
      "/settings/sessions/revoke-others",
    ]);
  });

  it("confirms the sign-out and keeps every refusal opaque", async () => {
    render(await SettingsPage({ searchParams: Promise.resolve({ sessionsSignedOut: "1" }) }));
    expect(screen.getByText("This account was signed out everywhere except here.")).toBeTruthy();

    cleanup();
    render(await SettingsPage({ searchParams: Promise.resolve({ factorError: "1" }) }));
    expect(screen.getByText("Those details did not match. Please try again.")).toBeTruthy();
  });
});
