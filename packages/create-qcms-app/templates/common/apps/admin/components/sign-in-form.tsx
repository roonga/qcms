"use client";

import { useCallback, useState } from "react";

import { Alert, Button, TextField } from "@/components/kit";
import { t } from "@/lib/i18n/en";

/**
 * The same form twice over. Without JavaScript the browser posts it and the handler
 * redirects, which is why the markup is a real `method="post"` form and the fields are
 * uncontrolled. With JavaScript the post is made here instead and a refusal stays on the
 * page, so the address the person typed is still in the field they typed it into: the
 * failure redirect carries no values by design (SEC-1, SEC-8), so the address cannot
 * travel back in a URL.
 */
export function SignInForm({
  action,
  emailLabel,
  passwordLabel,
  submitLabel,
  defaultEmail,
  defaultPassword,
}: {
  readonly action: string;
  readonly emailLabel: string;
  readonly passwordLabel: string;
  readonly submitLabel: string;
  readonly defaultEmail: string;
  readonly defaultPassword: string;
}) {
  const [refusal, setRefusal] = useState<"error" | "throttled" | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  const submit = useCallback((event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const body = new FormData(form);
    setBusy(true);
    setRefusal(undefined);
    const run = async (): Promise<void> => {
      try {
        const response = await fetch(form.action, {
          method: "POST",
          body,
          headers: { accept: "application/json" },
        });
        const answer = (await response.json().catch(() => undefined)) as
          | { ok?: unknown; next?: unknown; reason?: unknown }
          | undefined;
        if (answer?.ok === true && typeof answer.next === "string") {
          window.location.assign(answer.next);
          return;
        }
        setRefusal(answer?.reason === "throttled" ? "throttled" : "error");
      } catch {
        // A transport failure is not a judgement on the credential, so it reads as the
        // same opaque refusal rather than as a wrong password.
        setRefusal("error");
      }
      setBusy(false);
    };
    void run();
  }, []);

  return (
    <form method="post" action={action} onSubmit={submit} className="flex flex-col gap-4">
      {refusal !== undefined && (
        <Alert variant="error">{t(refusal === "throttled" ? "signIn.throttled" : "signIn.error")}</Alert>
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
        name="password"
        type="password"
        label={passwordLabel}
        autoComplete="current-password"
        defaultValue={defaultPassword}
        isRequired
      />
      <Button type="submit" variant="primary" size="md" isDisabled={busy}>
        {submitLabel}
      </Button>
    </form>
  );
}
