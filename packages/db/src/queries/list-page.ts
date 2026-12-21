import { sql, type SQL } from "drizzle-orm";

/** One page of a list and the count of every row the filters matched. */
export interface ListPage<T> {
  readonly rows: T[];
  readonly total: number;
}

/** The page window a list query reads, already validated by its caller. */
export interface PageWindow {
  readonly limit: number;
  readonly offset: number;
}

/** A lower-cased needle as a substring of `text`, with no `LIKE` wildcard to escape. */
export function containsNeedle(text: SQL, needle: string): SQL {
  return sql`position(${needle} in lower(${text})) > 0`;
}

/** Whether any string member of a localized-text object holds the needle; any other shape holds nothing. */
export function localizedTextContains(value: SQL, needle: string): SQL {
  return sql`exists (
    select 1
    from jsonb_each(case when jsonb_typeof(${value}) = 'object' then ${value} else '{}'::jsonb end) as entry
    where jsonb_typeof(entry.value) = 'string'
      and ${containsNeedle(sql`entry.value #>> '{}'`, needle)}
  )`;
}

export function toDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}
