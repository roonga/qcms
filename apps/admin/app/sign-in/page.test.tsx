import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CONVERSATION_STORAGE_KEY } from "@/lib/agent/conversation-state";

import SignInPage from "./page";

vi.mock("@/lib/server/session", () => ({
  currentAdminSession: () => Promise.resolve(undefined),
  SHELL_HOME_PATH: "/",
}));

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  window.sessionStorage.clear();
});

describe("sign-in credential prefill", () => {
  it.each([undefined, "false", "true"])("gates passwords with the dev flag %s", async (flag) => {
    vi.stubEnv("QCMS_DEV_LOGIN_PREFILL", flag);
    render(
      await SignInPage({
        searchParams: Promise.resolve({ email: "dev@qcms.test", password: "dev-test-password" }),
      }),
    );

    expect(screen.getByLabelText<HTMLInputElement>(/email/i).value).toBe("dev@qcms.test");
    expect(screen.getByLabelText<HTMLInputElement>(/password/i).value).toBe(
      flag === "true" ? "dev-test-password" : "",
    );
  });
});

describe("the assistant conversation a session left in this tab", () => {
  it("is dropped by the sign-in screen, which every ended session arrives at", async () => {
    window.sessionStorage.setItem(
      CONVERSATION_STORAGE_KEY,
      JSON.stringify({ user: "u_previous", turns: [{ role: "user", content: "a private draft" }] }),
    );

    render(await SignInPage({ searchParams: Promise.resolve({}) }));

    expect(window.sessionStorage.getItem(CONVERSATION_STORAGE_KEY)).toBeNull();
  });
});

describe("a refused sign-in (issue 1088)", () => {
  it("stays on the page, keeps the address and says only what every refusal says", async () => {
    const refuse = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ ok: false, reason: "error" }), { status: 401 }),
      );
    vi.stubGlobal("fetch", refuse);
    render(await SignInPage({ searchParams: Promise.resolve({}) }));

    const email = screen.getByLabelText<HTMLInputElement>(/email/i);
    const password = screen.getByLabelText<HTMLInputElement>(/password/i);
    await userEvent.type(email, "someone@qcms.test");
    await userEvent.type(password, "not-the-password-either");
    await userEvent.click(screen.getByRole("button", { name: /sign in/i }));

    expect(await screen.findByText("Those details did not match. Please try again.")).toBeTruthy();
    // The whole point: the address is still where it was typed.
    expect(email.value).toBe("someone@qcms.test");
    // The password is not: the field is remounted empty and takes focus, which is the retry.
    const retry = screen.getByLabelText<HTMLInputElement>(/password/i);
    expect(retry.value).toBe("");
    expect(document.activeElement).toBe(retry);
    expect(refuse).toHaveBeenCalledTimes(1);
  });

  it("replaces the answer a pre-hydration submit got rather than stacking under it", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ ok: false, reason: "error" }), { status: 401 }),
        ),
    );
    // What a submit made before the form hydrated is answered with: a value-free redirect.
    render(await SignInPage({ searchParams: Promise.resolve({ error: "1" }) }));
    expect(screen.getAllByRole("alert")).toHaveLength(1);

    await userEvent.type(screen.getByLabelText(/email/i), "someone@qcms.test");
    await userEvent.type(screen.getByLabelText(/password/i), "not-the-password-either");
    await userEvent.click(screen.getByRole("button", { name: /sign in/i }));

    expect(await screen.findByText("Those details did not match. Please try again.")).toBeTruthy();
    expect(screen.getAllByRole("alert")).toHaveLength(1);
  });

  it("reads a throttle as a throttle, not as a wrong password", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ ok: false, reason: "throttled" }), { status: 401 }),
        ),
    );
    render(await SignInPage({ searchParams: Promise.resolve({}) }));

    await userEvent.type(screen.getByLabelText(/email/i), "someone@qcms.test");
    await userEvent.type(screen.getByLabelText(/password/i), "not-the-password-either");
    await userEvent.click(screen.getByRole("button", { name: /sign in/i }));

    expect(await screen.findByText("Too many attempts. Please try again later.")).toBeTruthy();
  });

  it("says the same thing when the request never arrives", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    render(await SignInPage({ searchParams: Promise.resolve({}) }));

    await userEvent.type(screen.getByLabelText(/email/i), "someone@qcms.test");
    await userEvent.type(screen.getByLabelText(/password/i), "not-the-password-either");
    await userEvent.click(screen.getByRole("button", { name: /sign in/i }));

    expect(await screen.findByText("Those details did not match. Please try again.")).toBeTruthy();
  });

  it("is still a real form post, which is what a submit before hydration reaches", async () => {
    const { container } = render(await SignInPage({ searchParams: Promise.resolve({}) }));
    const form = container.querySelector("form");
    expect(form?.getAttribute("method")).toBe("post");
    expect(form?.getAttribute("action")).toBe("/sign-in/submit");
  });
});
