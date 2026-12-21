/** The API's largest page, so a whole-list read costs as few requests as it can. */
export const EVERY_PAGE_SIZE = 200;

/**
 * Every row of a paged list, read a page at a time until the total is reached. Rows added
 * or removed between two reads can shift a row across a boundary; a caller naming things
 * by id tolerates that.
 */
export async function everyPage<T, F extends { readonly ok: false }>(
  readPage: (
    page: number,
  ) => Promise<
    | { readonly ok: true; readonly data: { readonly rows: readonly T[]; readonly total: number } }
    | F
  >,
): Promise<{ readonly ok: true; readonly data: readonly T[] } | F> {
  const rows: T[] = [];
  for (let page = 1; ; page += 1) {
    const result = await readPage(page);
    if (!result.ok) return result;
    rows.push(...result.data.rows);
    if (result.data.rows.length === 0 || rows.length >= result.data.total) {
      return { ok: true, data: rows };
    }
  }
}
