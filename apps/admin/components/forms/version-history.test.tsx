import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import type { FormVersionSummary } from "@/lib/forms/types";
import { t } from "@/lib/i18n";

vi.mock("next/link", () => ({
  default: ({ children, href, ...rest }: { children: ReactNode; href: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const { VersionHistory } = await import("./version-history.tsx");

function version(
  n: number,
  publishedBy: string | null,
  publishedByEmail: string | null = null,
): FormVersionSummary {
  return {
    version: n,
    publishedAt: `2026-08-0${String(n)}T10:00:00.000Z`,
    compilerVersion: `1.2.${String(n)}`,
    a2uiSpecVersion: "0.9.0",
    semanticsVersion: "4",
    publishedBy,
    publishedByEmail,
  };
}

const VERSIONS: readonly FormVersionSummary[] = [
  version(3, "usr_author"),
  version(2, "usr_gone"),
  version(1, null),
];

function renderHistory(accountNames?: Readonly<Record<string, string>>) {
  return render(
    <VersionHistory
      formId="frm_alpha"
      versions={VERSIONS}
      definitionsByVersion={{}}
      {...(accountNames === undefined ? {} : { accountNames })}
    />,
  );
}

function column(heading: string): readonly string[] {
  const table = screen.getByRole("table");
  const at = within(table)
    .getAllByRole("columnheader")
    .findIndex((cell) => cell.textContent === heading);
  expect(at, `${heading} is a column`).toBeGreaterThan(-1);
  return within(table)
    .getAllByRole("row")
    .slice(1)
    .map((row) => row.children[at]?.textContent ?? "");
}

describe("who published each version", () => {
  it("is the account's name where the screen has read one, and never an id where it has not", () => {
    renderHistory({ usr_author: "author@qcms.test" });
    expect(column(t("forms.versions.publishedBy"))).toEqual([
      "author@qcms.test",
      t("forms.account.notFound"),
      t("forms.versions.publisherUnknown"),
    ]);
  });

  it("is the freezer's own address where the API sent one", () => {
    render(
      <VersionHistory
        formId="frm_alpha"
        versions={[version(2, "usr_freezer", "freezer@qcms.test"), version(1, "usr_gone")]}
        definitionsByVersion={{}}
      />,
    );
    expect(column(t("forms.versions.publishedBy"))).toEqual([
      "freezer@qcms.test",
      t("forms.account.notFound"),
    ]);
  });

  it("says the account was not found for every version when no names were read", () => {
    renderHistory();
    expect(column(t("forms.versions.publishedBy"))).toEqual([
      t("forms.account.notFound"),
      t("forms.account.notFound"),
      t("forms.versions.publisherUnknown"),
    ]);
  });
});

describe("what each version was built with", () => {
  it("is one column that names the compiler, the A2UI spec and the semantics together", () => {
    renderHistory();
    expect(column(t("forms.history.column.build"))).toEqual(
      VERSIONS.map((entry) =>
        t("forms.history.build", {
          compilerVersion: entry.compilerVersion,
          a2uiSpecVersion: entry.a2uiSpecVersion,
          semanticsVersion: entry.semanticsVersion,
        }),
      ),
    );
    expect(screen.getAllByRole("columnheader").map((cell) => cell.textContent)).not.toContain(
      "Compiler",
    );
  });
});

describe("comparing two versions", () => {
  it("has nothing to clear until a version is chosen", () => {
    renderHistory();
    const clear = screen.getByRole("button", { name: t("forms.history.clearCompare") });
    expect(clear.hasAttribute("disabled")).toBe(true);
    expect(screen.getByText(t("forms.history.compareNone"))).toBeTruthy();
  });

  it("counts one changed line in the singular", () => {
    const { container } = render(
      <VersionHistory
        formId="frm_alpha"
        versions={VERSIONS}
        definitionsByVersion={{ "1": { title: "Old" }, "2": { title: "New" } }}
      />,
    );
    const [older, newer] = container.querySelectorAll("select");
    fireEvent.change(older as HTMLSelectElement, { target: { value: "1" } });
    fireEvent.change(newer as HTMLSelectElement, { target: { value: "2" } });
    expect(screen.getByText("1 line added, 1 line removed.")).toBeTruthy();
  });

  it("can be cleared once either side is chosen, and has nothing to clear again after", () => {
    const { container } = renderHistory();
    const [older] = container.querySelectorAll("select");
    expect(older).toBeDefined();
    fireEvent.change(older as HTMLSelectElement, { target: { value: "2" } });

    const clear = screen.getByRole("button", { name: t("forms.history.clearCompare") });
    expect(clear.hasAttribute("disabled")).toBe(false);

    fireEvent.click(clear);
    expect(
      screen
        .getByRole("button", { name: t("forms.history.clearCompare") })
        .hasAttribute("disabled"),
    ).toBe(true);
  });
});
