"use client";

import * as React from "react";
import { Loader2, Send } from "lucide-react";
import { Button } from "../ui/button";
import { Field, Input } from "../ui/field";
import { accountErrorMessage, requestPasswordReset } from "@/lib/account-api";

export function ForgotPasswordForm() {
  const [error, setError] = React.useState<string | null>(null);
  const [sentTo, setSentTo] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = new FormData(e.currentTarget).get("email")?.toString().trim() ?? "";
    if (!/^\S+@\S+\.\S+$/.test(email)) return setError("Entrez une adresse e-mail valide.");
    setError(null);
    setPending(true);
    try {
      await requestPasswordReset(email);
      setSentTo(email);
    } catch (err) {
      setError(accountErrorMessage(err));
    } finally {
      setPending(false);
    }
  }

  if (sentTo) {
    return (
      <p role="status" className="mt-5 rounded-xl bg-ip-mist p-4 text-sm" data-testid="reset-sent">
        Si un compte existe pour <strong>{sentTo}</strong>, un lien vient d&apos;y être envoyé. Il est valable 1 heure. Pensez à vérifier les courriers indésirables.
      </p>
    );
  }
  return (
    <form onSubmit={onSubmit} noValidate className="mt-5 space-y-4" data-testid="forgot-form">
      <Field id="email" label="E-mail de votre compte" required error={error ?? undefined}>
        <Input id="email" name="email" type="email" autoComplete="email" inputMode="email" autoCapitalize="none" aria-invalid={Boolean(error)} aria-describedby="email-msg" />
      </Field>
      <Button type="submit" variant="sun" size="lg" className="w-full" disabled={pending}>
        {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Send aria-hidden="true" />}
        Recevoir le lien
      </Button>
    </form>
  );
}
