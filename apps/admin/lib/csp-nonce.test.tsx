import { afterEach, describe, expect, it } from "vitest";

import { codeMirrorCspNonce } from "./csp-nonce";

afterEach(() => {
  document.head.replaceChildren();
});

describe("the condition JSON editor's nonce", () => {
  it("is given on the document's first editor only", () => {
    const meta = document.createElement("meta");
    meta.setAttribute("property", "csp-nonce");
    meta.nonce = "n1";
    document.head.append(meta);

    expect(codeMirrorCspNonce()).toBe("n1");
    expect(codeMirrorCspNonce()).toBe("");
  });
});
