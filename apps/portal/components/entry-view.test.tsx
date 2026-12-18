import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { EntryView } from "@/components/entry-view";

vi.mock("@/components/challenge-slot", () => ({
  ChallengeSlot: () => <div data-testid="challenge-slot" />,
}));
vi.mock("@/components/portal-shell", () => ({
  PortalShell: ({ children }: { readonly children: ReactNode }) => <main>{children}</main>,
}));
vi.mock("@/components/hydration-marker", () => ({ HydrationMarker: () => null }));

afterEach(() => {
  document.body.innerHTML = "";
});

describe("EntryView", () => {
  it("mounts the challenge widget on the entry page's start form", () => {
    render(<EntryView title="Invited" startAction="/f/survey/start" />);
    expect(screen.getByTestId("challenge-slot")).toBeDefined();
    expect(screen.getByRole("button", { name: "Start" })).toBeDefined();
  });

  it("mounts no challenge widget where the address carries a link token", () => {
    render(
      <EntryView
        title="In progress"
        startAction="/l/opaque-link/start-again"
        continueHref="/s/ses_1"
        challenge={false}
      />,
    );
    expect(screen.queryByTestId("challenge-slot")).toBeNull();
    expect(
      screen.getByRole("link", { name: "Continue where you left off" }).getAttribute("href"),
    ).toBe("/s/ses_1");
    expect(screen.getByRole("button", { name: "Start again" })).toBeDefined();
  });
});
