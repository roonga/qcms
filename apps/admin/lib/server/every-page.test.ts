import { describe, expect, it, vi } from "vitest";

import { EVERY_PAGE_SIZE, everyPage } from "./every-page.ts";

function rows(from: number, count: number): number[] {
  return Array.from({ length: count }, (_, index) => from + index);
}

describe("everyPage", () => {
  it("reads full pages until the total", async () => {
    const total = EVERY_PAGE_SIZE * 2;
    const readPage = vi.fn((page: number) =>
      Promise.resolve({
        ok: true as const,
        data: { rows: rows((page - 1) * EVERY_PAGE_SIZE, EVERY_PAGE_SIZE), total },
      }),
    );
    const result = await everyPage(readPage);
    expect(result.ok && result.data.length).toBe(total);
    expect(readPage).toHaveBeenCalledTimes(2);
  });

  it("stops on a short page even when the total says more", async () => {
    const readPage = vi.fn(() =>
      Promise.resolve({
        ok: true as const,
        data: { rows: rows(0, 3), total: 999 },
      }),
    );
    const result = await everyPage(readPage);
    expect(result.ok && result.data).toEqual([0, 1, 2]);
    expect(readPage).toHaveBeenCalledTimes(1);
  });

  it("stops when the answer carries no total", async () => {
    const readPage = vi.fn(() =>
      Promise.resolve({
        ok: true as const,
        data: { rows: rows(0, EVERY_PAGE_SIZE), total: undefined as unknown as number },
      }),
    );
    await everyPage(readPage);
    expect(readPage).toHaveBeenCalledTimes(1);
  });

  it("hands back a refused read as it came", async () => {
    const refused = { ok: false as const, status: 403 };
    expect(await everyPage(() => Promise.resolve(refused))).toBe(refused);
  });
});
