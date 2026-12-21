import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { CspNonceMeta } from "./csp-nonce-meta";

describe("the csp-nonce meta tag", () => {
  it("keeps the document's nonce when a refreshed layout brings another", () => {
    const { rerender } = render(<CspNonceMeta nonce="first" />);
    rerender(<CspNonceMeta nonce="second" />);

    const metas = document.querySelectorAll('meta[property="csp-nonce"]');
    expect([...metas].map((meta) => meta.getAttribute("nonce"))).toEqual(["first"]);
  });
});
