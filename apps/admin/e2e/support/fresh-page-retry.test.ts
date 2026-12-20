import { describe, expect, it } from "vitest";

import { retryOnFreshPage } from "./fresh-page-retry";

interface FakePage {
  closed: boolean;
  crashed: boolean;
  close: () => Promise<void>;
}

function fakePages(): { opened: FakePage[]; open: () => Promise<FakePage> } {
  const opened: FakePage[] = [];
  return {
    opened,
    open: () => {
      const page: FakePage = {
        closed: false,
        crashed: false,
        close: () => {
          page.closed = true;
          return Promise.resolve();
        },
      };
      opened.push(page);
      return Promise.resolve(page);
    },
  };
}

describe("retryOnFreshPage", () => {
  it("replaces a crashed page rather than retrying on it", async () => {
    const pages = fakePages();
    let calls = 0;
    const result = await retryOnFreshPage(
      pages.open,
      (page) => {
        calls += 1;
        if (page.crashed) return Promise.reject(new Error("reused a crashed page"));
        if (calls === 1) {
          page.crashed = true;
          return Promise.reject(new Error("Target crashed"));
        }
        return Promise.resolve();
      },
      60_000,
    );

    expect(result).toEqual({ ok: true });
    expect(pages.opened).toHaveLength(2);
    expect(pages.opened.every((page) => page.closed)).toBe(true);
  });

  it("reports the last failure once the budget runs out", async () => {
    const pages = fakePages();
    let clock = 0;
    const result = await retryOnFreshPage(
      pages.open,
      () => {
        clock += 50;
        return Promise.reject(new Error("still compiling"));
      },
      100,
      () => clock,
    );

    expect(result.ok).toBe(false);
    expect(pages.opened).toHaveLength(2);
  });
});
