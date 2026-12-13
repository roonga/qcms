import { describe, expect, it } from "vitest";

import { prefillFrom } from "./publish-prefill.ts";

describe("a promotion link's query", () => {
  it("prefills a published version and two well-formed environment names", () => {
    expect(prefillFrom({ version: "2", from: "test", to: "prod" }, [2, 1])).toEqual({
      version: 2,
      from: "test",
      to: "prod",
    });
  });

  it("opens the wizard plain for a version that was never published", () => {
    expect(prefillFrom({ version: "9", from: "test", to: "prod" }, [2, 1])).toBeUndefined();
    expect(prefillFrom({ version: "two" }, [2, 1])).toBeUndefined();
    expect(prefillFrom({ version: ["2", "1"] }, [2, 1])).toBeUndefined();
    expect(prefillFrom({}, [2, 1])).toBeUndefined();
  });

  it("drops a forged environment name rather than passing it on", () => {
    expect(prefillFrom({ version: "1", from: "Test", to: "prod;drop" }, [1])).toEqual({
      version: 1,
      from: undefined,
      to: undefined,
    });
    expect(prefillFrom({ version: "1", to: ["prod", "test"] }, [1])).toEqual({
      version: 1,
      from: undefined,
      to: undefined,
    });
  });
});
