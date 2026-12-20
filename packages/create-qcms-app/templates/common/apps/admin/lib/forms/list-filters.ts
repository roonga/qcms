import { listPageNumber } from "../ops/paging.ts";
import {
  DEFAULT_FORM_SORT,
  FORM_AVAILABILITIES,
  FORM_SORTS,
  type FormAvailability,
  type FormSort,
} from "./types.ts";

// URL filters are request parameters only; the API owns narrowing and ordering, including results beyond one response.

export type SearchParam = string | string[] | undefined;

export interface FormListFilters {
  readonly status: FormAvailability | undefined;

  readonly sort: FormSort;

  readonly search: string;
  // Sort does not filter rows; clearing sort cannot recover an empty library.
  readonly isFiltered: boolean;

  readonly activeCount: number;

  readonly page: number;
}

function firstValue(raw: SearchParam): string | undefined {
  return Array.isArray(raw) ? raw[0] : raw;
}

function parseStatus(raw: SearchParam): FormAvailability | undefined {
  const value = firstValue(raw);
  return FORM_AVAILABILITIES.find((status) => status === value);
}

function parseSort(raw: SearchParam): FormSort {
  const value = firstValue(raw);
  return FORM_SORTS.find((sort) => sort === value) ?? DEFAULT_FORM_SORT;
}

export function readFormListFilters(
  params: Readonly<Record<string, SearchParam>>,
): FormListFilters {
  const status = parseStatus(params["status"]);
  const search = firstValue(params["q"]) ?? "";
  const activeCount = (status === undefined ? 0 : 1) + (search.trim() === "" ? 0 : 1);
  return {
    status,
    sort: parseSort(params["sort"]),
    search,
    isFiltered: activeCount > 0,
    activeCount,
    page: listPageNumber(firstValue(params["page"])),
  };
}

/** The list's address at another page, under the filters it was read with. */
export function formsPageHref(filters: FormListFilters, target: number): string {
  const query = new URLSearchParams();
  if (filters.search.trim() !== "") query.set("q", filters.search);
  if (filters.status !== undefined) query.set("status", filters.status);
  if (filters.sort !== DEFAULT_FORM_SORT) query.set("sort", filters.sort);
  query.set("page", String(target));
  return `/forms?${query.toString()}`;
}
