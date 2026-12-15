import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { usePublishScreenSubject, useScreenSubject } from "./screen-subject.ts";

function Publisher({ name }: { readonly name: string }) {
  usePublishScreenSubject(name);
  return null;
}

function Reader() {
  return <span data-testid="subject">{useScreenSubject() ?? "none"}</span>;
}

const subject = (): string | null => screen.getByTestId("subject").textContent;

/* Every form and workspace screen publishes through this bridge, so a subject left behind would
   name the wrong screen on the next one rather than fall back to its id. */
describe("the subject a screen publishes to the dock", () => {
  it("reaches a reader in a separate tree, and changes with the screen", () => {
    const { rerender } = render(
      <>
        <Publisher name="Kitchen sink" />
        <Reader />
      </>,
    );
    expect(subject()).toBe("Kitchen sink");

    rerender(
      <>
        <Publisher name="Vehicle quote" />
        <Reader />
      </>,
    );
    expect(subject()).toBe("Vehicle quote");
  });

  it("is cleared when the screen that published it goes away", () => {
    const { rerender } = render(
      <>
        <Publisher name="Kitchen sink" />
        <Reader />
      </>,
    );
    expect(subject()).toBe("Kitchen sink");

    rerender(<Reader />);
    expect(subject(), "a screen with no subject of its own falls back to its id").toBe("none");
  });
});
