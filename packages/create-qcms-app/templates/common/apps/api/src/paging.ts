import { z } from "@hono/zod-openapi";

import { ApiError } from "./errors.js";

export const DEFAULT_PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 200;

/** The page and page size a paged admin list takes, spelt as a query string spells them. */
export const PageQueryParams = {
  page: z
    .string()
    .optional()
    .openapi({ param: { name: "page", in: "query" }, example: "1" }),
  pageSize: z
    .string()
    .optional()
    .openapi({ param: { name: "pageSize", in: "query" }, example: "50" }),
} as const;

/** The page fields every paged admin list answers with. */
export const PageEnvelope = {
  page: z.number().int().positive().openapi({ example: 1 }),
  pageSize: z.number().int().positive().openapi({ example: 50 }),
  total: z.number().int().nonnegative().openapi({ example: 3 }),
} as const;

const invalidQuery = (message: string): ApiError => new ApiError("INVALID_QUERY", 400, message);

/** No page is the first page; a page size above the cap is served at the cap. */
export function pageWindow(
  page: string | undefined,
  pageSize: string | undefined,
): { page: number; pageSize: number; limit: number; offset: number } {
  const p = page === undefined ? 1 : Number(page);
  const size = pageSize === undefined ? DEFAULT_PAGE_SIZE : Number(pageSize);
  if (!Number.isInteger(p) || p < 1) throw invalidQuery("page must be a positive integer");
  if (!Number.isInteger(size) || size < 1) {
    throw invalidQuery("pageSize must be a positive integer");
  }
  const clamped = Math.min(size, MAX_PAGE_SIZE);
  const offset = (p - 1) * clamped;
  if (!Number.isSafeInteger(offset)) throw invalidQuery("page is out of range");
  return { page: p, pageSize: clamped, limit: clamped, offset };
}
