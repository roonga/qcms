/** A page that can be thrown away, so a test can stand in for a Playwright page. */
export interface Disposable {
  close(): Promise<void>;
}

/**
 * Runs `attempt` on a fresh page until it succeeds or `budgetMs` runs out. A crashed page stays
 * crashed, so retrying on it would only spend the budget.
 */
export async function retryOnFreshPage<P extends Disposable>(
  open: () => Promise<P>,
  attempt: (page: P) => Promise<void>,
  budgetMs: number,
  now: () => number = Date.now,
): Promise<{ readonly ok: true } | { readonly ok: false; readonly last: unknown }> {
  const started = now();
  let last: unknown;
  while (now() - started < budgetMs) {
    const page = await open();
    try {
      await attempt(page);
      return { ok: true };
    } catch (error) {
      last = error;
    } finally {
      await page.close().catch(() => undefined);
    }
  }
  return { ok: false, last };
}
