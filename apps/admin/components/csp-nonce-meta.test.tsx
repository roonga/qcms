import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { CspNonceMeta } from "./csp-nonce-meta";

describe("the csp-nonce meta tag", () => {
  it("keeps the document's nonce when a refreshed layout brings another", () => {
    const { container, rerender } = render(<CspNonceMeta nonce="first" />);
    rerender(<CspNonceMeta nonce="second" />);

    const meta = container.querySelector('meta[property="csp-nonce"]');
    expect(meta?.getAttribute("nonce")).toBe("first");
  });
});
