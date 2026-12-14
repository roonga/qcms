"use client";

import { useCallback, useState } from "react";
import type { FormEvent } from "react";

import { Alert, Button, TextField } from "@/components/kit";
import { t } from "@/lib/i18n/en";

/**
 * A real `method="post"` form with uncontrolled fields, which is what a submit made before
 * this component hydrates reaches, and the same post made here once it has, so a refusal
 * stays on the page with the address still in the field it was typed into.
 */
export function SignInForm({
  action,
  serverError,
  emailLabel,
  passwordLabel,
  submitLabel,
  defaultEmail,
  defaultPassword,
}: {
  readonly action: string;
  readonly serverError: string | undefined;
  readonly emailLabel: string;
  readonly passwordLabel: string;
  readonly submitLabel: string;
  readonly defaultEmail: string;
  readonly defaultPassword: string;
}) {
  const [refusal, setRefusal] = useState<"error" | "throttled" | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const submit = useCallback((event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const body = new FormData(form);
    setBusy(true);
    setRefusal(undefined);

    // A refused attempt empties the password field and takes focus back to it: the address
    // is what the account keeps, the password is what it retypes. Remounting is how, because
    // the kit renders a controlled input and would write its own value back over the DOM.
    const refuse = (reason: "error" | "throttled"): void => {
      setAttempt((made) => made + 1);
      setRefusal(reason);
    };

    const run = async (): Promise<void> => {
      try {
        const response = await fetch(form.action, {
          method: "POST",
          body,
          headers: { accept: "application/json" },
        });
        const answer = (await response.json().catch(() => undefined)) as
          { ok?: unknown; next?: unknown; reason?: unknown } | undefined;
        if (answer?.ok === true && typeof answer.next === "string") {
          window.location.assign(answer.next);
          return;
        }
        refuse(answer?.reason === "throttled" ? "throttled" : "error");
      } catch {
        // A transport failure is not a judgement on the credential, so it reads as the
        // same opaque refusal rather than as a wrong password.
        refuse("error");
      }
      setBusy(false);
    };
    void run();
  }, []);

  return (
    <form method="post" action={action} onSubmit={submit} className="flex flex-col gap-4">
      {refusal !== undefined && (
        <Alert variant="error">
          {t(refusal === "throttled" ? "signIn.throttled" : "signIn.error")}
        </Alert>
      )}
      {/* What a submit made before this form hydrated was answered with. It stands until an
          attempt is made here, which replaces it rather than stacking under it. */}
      {refusal === undefined && attempt === 0 && serverError !== undefined && (
        <div tabIndex={-1} autoFocus>
          <Alert variant="error">{serverError}</Alert>
        </div>
      )}
      <TextField
        name="email"
        type="email"
        label={emailLabel}
        autoComplete="username"
        defaultValue={defaultEmail}
        isRequired
      />
      <TextField
        key={attempt}
        name="password"
        type="password"
        label={passwordLabel}
        autoComplete="current-password"
        defaultValue={attempt === 0 ? defaultPassword : ""}
        autoFocus={attempt > 0}
        isRequired
      />
      <Button type="submit" variant="primary" size="md" isDisabled={busy}>
        {submitLabel}
      </Button>
    </form>
  );
}
