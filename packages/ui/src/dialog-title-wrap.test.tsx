import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Dialog } from "./components/a2ui/dialog/index.ts";

const LONG_URL = `https://hooks.example.com/${"segment-without-any-break/".repeat(12)}intake`;

describe("a dialog title holding an unbreakable value", () => {
  it("may shrink below its content and wrap anywhere, so a long URL cannot widen the dialog", () => {
    render(<Dialog isOpen title={`Point ${LONG_URL} somewhere else in Production`} />);
    const heading = screen.getByRole("heading", { name: /^Point https:/u });
    expect(heading.className.split(" ")).toEqual(
      expect.arrayContaining(["min-w-0", "[overflow-wrap:anywhere]"]),
    );
  });
});
