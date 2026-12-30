import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { CreateFormState } from "../../../../lib/forms/builder-state.ts";
import { messageForFormCode } from "../../../../lib/forms/errors.ts";
import { t } from "../../../../lib/i18n/index.ts";

import { CreateForm } from "./create-form.tsx";

function refusing(code: string) {
  return vi.fn((_state: CreateFormState, data: FormData): Promise<CreateFormState> => {
    const read = (name: string): string => {
      const raw = data.get(name);
      return typeof raw === "string" ? raw : "";
    };
    return Promise.resolve({
      status: "error",
      code,
      message: messageForFormCode(code),
      submitted: {
        slug: read("slug").trim(),
        title: read("title").trim(),
        defaultLocale: read("defaultLocale").trim(),
      },
    });
  });
}

function box(name: string): HTMLInputElement {
  return screen.getByRole("textbox", { name: new RegExp(`^${name}`, "u") });
}

describe("the New form fields", () => {
  it("fill the short name from the title, without moving focus or announcing it", async () => {
    const user = userEvent.setup();
    render(<CreateForm action={refusing("FORM_SLUG_TAKEN")} />);

    await user.type(box(t("forms.create.formTitle")), "Patient intake");

    expect(box(t("forms.create.slug")).value).toBe("patient-intake");
    expect(document.activeElement).toBe(box(t("forms.create.formTitle")));
    expect(screen.getByTestId("qcms-new-form-id").textContent).toContain("frm_patient_intake");
    expect(screen.getByTestId("qcms-new-form-id").closest("[aria-live]")).toBeNull();
  });

  it("put a taken short name's refusal on its field, keep every value and focus the field", async () => {
    const user = userEvent.setup();
    const action = refusing("FORM_SLUG_TAKEN");
    render(<CreateForm action={action} />);

    await user.type(box(t("forms.create.formTitle")), "Patient intake");
    await user.clear(box(t("forms.create.locale")));
    await user.type(box(t("forms.create.locale")), "fr");
    await user.click(screen.getByRole("button", { name: t("forms.create.submit") }));

    const short = box(t("forms.create.slug"));
    await waitFor(() => {
      expect(short.getAttribute("aria-invalid")).toBe("true");
    });
    expect(screen.getByText(t("forms.error.idTaken"))).toBeTruthy();
    expect(document.activeElement).toBe(short);
    expect(short.value).toBe("patient-intake");
    expect(box(t("forms.create.formTitle")).value).toBe("Patient intake");
    expect(box(t("forms.create.locale")).value).toBe("fr");
    expect(screen.queryByRole("alert")).toBeNull();

    await user.type(short, "-2");
    expect(short.getAttribute("aria-invalid")).toBeNull();
  });

  it("put a refused language on the language field", async () => {
    const user = userEvent.setup();
    render(<CreateForm action={refusing("INVALID_DEFAULT_LOCALE")} />);

    await user.type(box(t("forms.create.formTitle")), "Patient intake");
    await user.clear(box(t("forms.create.locale")));
    await user.type(box(t("forms.create.locale")), "french");
    await user.click(screen.getByRole("button", { name: t("forms.create.submit") }));

    const language = box(t("forms.create.locale"));
    await waitFor(() => {
      expect(language.getAttribute("aria-invalid")).toBe("true");
    });
    expect(document.activeElement).toBe(language);
  });

  it("say what the language code names, and only for a code the API stores", async () => {
    const user = userEvent.setup();
    render(<CreateForm action={refusing("FORM_SLUG_TAKEN")} />);
    const language = box(t("forms.create.locale"));
    const described = () =>
      document.getElementById(language.getAttribute("aria-describedby")?.split(" ")[0] ?? "")
        ?.textContent ?? "";

    expect(described()).toBe(t("forms.create.localeNamed", { language: "English" }));
    await user.clear(language);
    await user.type(language, "EN");
    expect(described()).toBe(t("forms.create.localeHint"));
  });

  it("show any other refusal for the whole form", async () => {
    const user = userEvent.setup();
    render(<CreateForm action={refusing("WORKSPACE_ARCHIVED")} />);

    await user.type(box(t("forms.create.formTitle")), "Patient intake");
    await user.click(screen.getByRole("button", { name: t("forms.create.submit") }));

    await waitFor(() => {
      expect(screen.getByText(messageForFormCode("WORKSPACE_ARCHIVED"))).toBeTruthy();
    });
    expect(box(t("forms.create.slug")).getAttribute("aria-invalid")).toBeNull();
  });
});
