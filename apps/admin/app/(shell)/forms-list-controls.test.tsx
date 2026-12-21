import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const SESSION = {
  userId: "u_1",
  email: "admin@example.test",
  name: "Admin",
  role: "admin",
  twoFactorEnabled: true,
  token: "tok_test",
};

const FORM_ROW = {
  formId: "frm_intake",
  slug: "intake",
  defaultLocale: "en",
  status: "open" as const,
  workspaceId: "org_default_workspace",
  hasDraft: true,
  latestVersion: 1,
  publishedAt: "2026-02-01T00:00:00.000Z",
};

let formsResult: unknown = { ok: true, data: [FORM_ROW] };

/* The list reads answer one page; the tests set the rows and this wraps them as the API does. */
function asPage(key: "forms", result: unknown): unknown {
  const read = result as { ok: boolean; data?: readonly unknown[] };
  if (!read.ok || read.data === undefined) return result;
  return {
    ok: true,
    data: { [key]: read.data, page: 1, pageSize: 50, total: read.data.length },
  };
}

let askedFilters: unknown;

const listForms = vi.fn((_session: unknown, filters?: unknown) => {
  askedFilters = filters;
  return Promise.resolve(asPage("forms", formsResult));
});

vi.mock("@/lib/server/workspace-context", () => ({
  currentWorkspaceId: () => Promise.resolve("org_default_workspace"),
  currentWorkspaceContext: () =>
    Promise.resolve({
      choices: [{ workspaceId: "org_default_workspace", name: "Default workspace" }],
      current: { workspaceId: "org_default_workspace", name: "Default workspace" },
    }),
}));
vi.mock("@/lib/server/membership", () => ({
  readMyAccess: () => Promise.resolve({ ok: false, code: "http_503", message: "", issues: [] }),
}));
vi.mock("@/lib/server/session", () => ({
  requireAdminSession: () => Promise.resolve(SESSION),
}));
vi.mock("@/lib/server/forms", () => ({ listForms }));
vi.mock("@/lib/server/shell", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  shellAccess: () => Promise.resolve({ status: "unknown" }),
}));
vi.mock("@/lib/i18n/en", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    t: (key: string) => key,
    tPlural: (one: string, other: string, count: number) => (count === 1 ? one : other),
  };
});

vi.mock("./forms/forms-table", () => ({
  FormsTable: () => <div data-testid="qcms-forms-table-stub" />,
}));

async function renderForms(searchParams: Record<string, string | string[]> = {}): Promise<string> {
  const { default: Page } = await import("./forms/page.tsx");
  return renderToStaticMarkup(await Page({ searchParams: Promise.resolve(searchParams) }));
}

async function renderRail(searchParams: Record<string, string | string[]> = {}): Promise<string> {
  const { default: Rail } = await import("./@rail/forms/page.tsx");
  return renderToStaticMarkup(await Rail({ searchParams: Promise.resolve(searchParams) }));
}

function askedFor(): unknown {
  return askedFilters;
}

beforeAll(async () => {
  await import("./forms/page.tsx");
}, 60_000);

beforeEach(() => {
  formsResult = { ok: true, data: [FORM_ROW] };
  askedFilters = undefined;
  listForms.mockClear();
  listForms.mockImplementation((_session: unknown, filters?: unknown) => {
    askedFilters = filters;
    return Promise.resolve(asPage("forms", formsResult));
  });
});

describe("the form library sends its filters to the API rather than applying them (R2)", () => {
  it("passes the search term, the status filter and the sort key straight through", async () => {
    await renderForms({ q: "vehicle", status: "closed", sort: "published-desc" });

    expect(askedFor()).toEqual({
      search: "vehicle",
      status: "closed",
      sort: "published-desc",
      workspaceId: "org_default_workspace",
      page: 1,
    });
  });

  it("asks for the default order and no status when the URL names neither", async () => {
    await renderForms({});

    expect(askedFor()).toEqual({
      search: "",
      sort: "slug-asc",
      workspaceId: "org_default_workspace",
      page: 1,
    });
  });

  it("asks for the default order when the URL names one the API does not offer", async () => {
    await renderForms({ sort: "whatever" });

    expect(askedFor()).toMatchObject({ sort: "slug-asc" });
  });
});

describe("the form library reads one page at a time", () => {
  it("asks for the page the address names", async () => {
    await renderForms({ q: "vehicle", page: "3" });

    expect(listForms.mock.calls[0]?.[1]).toMatchObject({ search: "vehicle", page: 3 });
  });

  it("reads the last page again when the address names one past the end (issue 550)", async () => {
    formsResult = { ok: true, data: [FORM_ROW] };
    listForms.mockImplementation((_session: unknown, filters?: unknown) => {
      askedFilters = filters;
      return Promise.resolve({
        ok: true,
        data: { forms: [FORM_ROW], page: 1, pageSize: 50, total: 120 },
      });
    });

    await renderForms({ page: "9" });

    expect(listForms.mock.calls.map(([, filters]) => (filters as { page: number }).page)).toEqual([
      9, 3,
    ]);
  });

  it("names the whole total and links the next page under the applied filters", async () => {
    listForms.mockImplementation(() =>
      Promise.resolve({ ok: true, data: { forms: [FORM_ROW], page: 1, pageSize: 50, total: 120 } }),
    );

    const markup = await renderForms({ q: "vehicle", status: "open" });

    expect(markup).toContain("forms.total.other");
    expect(markup).toMatch(/data-testid="qcms-forms-paging"/u);
    expect(markup).toContain('href="/forms?q=vehicle&amp;status=open&amp;page=2"');
  });

  it("shows no pager when one page holds every form", async () => {
    const markup = await renderForms({});

    expect(markup).not.toContain("qcms-forms-paging");
  });
});

describe("the rail's Filters form is a native GET form whose values come back from the URL", () => {
  it("submits by navigation, so Apply needs no handler this screen hydrates", async () => {
    const markup = await renderRail();

    expect(markup).toMatch(/<form[^>]*method="get"/u);
    expect(markup).not.toMatch(/<form[^>]*\baction=/u);
  });

  it("is the search region the contract names, with no visible title of its own", async () => {
    const markup = await renderRail();

    expect(markup).toMatch(/<form[^>]*role="search"/u);
    expect(markup).toMatch(/<form[^>]*aria-label="filters.title"/u);
    expect(markup).toContain('data-testid="qcms-rail-filters"');
    expect(markup).not.toMatch(/<h[1-6]/u);
  });

  it("labels every control, in the ruled order", async () => {
    const markup = await renderRail();

    const order = ["forms.filter.search", "forms.filter.status", "forms.filter.sort"].map((key) =>
      markup.indexOf(key),
    );
    expect(order.every((at) => at >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("restores the search term into the field it came from", async () => {
    const markup = await renderRail({ q: "vehicle" });

    expect(markup).toMatch(/value="vehicle"/u);
  });

  it("offers exactly the four orders the API guarantees", async () => {
    const markup = await renderRail();

    for (const key of ["slug-asc", "slug-desc", "published-desc", "published-asc"]) {
      expect(markup).toContain(`forms.filter.sort.${key}`);
    }
  });

  it("counts the filters in force, and does not count the sort among them", async () => {
    expect(await renderRail({ sort: "published-asc" })).not.toContain("filters.active");
    expect(await renderRail({ q: "vehicle" })).toContain("filters.activeOne");
    expect(await renderRail({ q: "vehicle", status: "open" })).toContain("filters.active");
  });

  it("shows the clear link only once a filter is set", async () => {
    expect(await renderRail()).not.toContain("filters.clear");
    expect(await renderRail({ status: "open" })).toContain("filters.clear");
  });

  it("keeps the filters in the rail and the creating action in the content column", async () => {
    const rail = await renderRail();
    expect(rail).not.toContain("qcms-list-filters");
    expect(rail).not.toContain("data-rail-item");
    expect(rail).not.toContain('href="/forms/new"');

    const page = await renderForms({});
    expect(page).not.toContain('data-testid="qcms-rail-filters"');
    expect(page).not.toContain('data-testid="qcms-list-filters"');
    expect(page).toContain('href="/forms/new"');
  });
});

describe("the three list states, and the panel each one shows", () => {
  it("offers creating when an unfiltered library is empty", async () => {
    formsResult = { ok: true, data: [] };

    const markup = await renderForms({});

    expect(markup).toContain("forms.empty.title");
    expect(markup).not.toContain("forms.empty.filtered");
    expect(markup.match(/forms\.new/gu)).toHaveLength(1);
  });

  it("offers clearing when a filtered library is empty", async () => {
    formsResult = { ok: true, data: [] };

    const markup = await renderForms({ q: "no-such-form" });

    expect(markup).toContain("forms.empty.filtered");
    expect(markup).not.toContain("forms.empty.title");
    expect(markup.match(/forms\.filter\.clear/gu)).toHaveLength(1);
    expect(markup).toContain("forms.new");
  });

  it("still calls an empty library empty when only the sort is set", async () => {
    formsResult = { ok: true, data: [] };

    const markup = await renderForms({ sort: "published-asc" });

    expect(markup).toContain("forms.empty.title");
  });

  it("renders the table when a filter is on and rows came back", async () => {
    const markup = await renderForms({ status: "open" });

    expect(markup).toContain('data-testid="qcms-forms-table-stub"');
    expect(markup).not.toContain("forms.empty.");
  });

  it("renders no count and no table when the read fails", async () => {
    formsResult = { ok: false, message: "upstream said 503" };

    const markup = await renderForms({ q: "vehicle" });

    expect(markup).toContain("forms.error.listFailed");
    expect(markup).not.toContain('data-testid="qcms-forms-table-stub"');
    expect(markup).not.toContain("forms.empty.");
  });
});
