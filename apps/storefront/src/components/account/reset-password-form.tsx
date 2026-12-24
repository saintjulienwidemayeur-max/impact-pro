"use client";

import Link from "next/link";
import * as React from "react";
import { KeyRound, Loader2 } from "lucide-react";
import { useAuth } from "../auth-provider";
import { Button } from "../ui/button";
import { useLinkToken } from "./link-token";
import { PasswordField } from "./shared";
import { accountErrorMessage, accountFieldErrors, resetPassword } from "@/lib/account-api";

export function ResetPasswordForm() {
  const token = useLinkToken();
  const { refresh } = useAuth();
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [general, setGeneral] = React.useState<string | null>(null);
  const [done, setDone] = React.useState(false);
  const [pending, setPending] = React.useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const newPassword = data.get("newPassword")?.toString() ?? "";
    setGeneral(null);
    if (newPassword.length < 10) return setErrors({ newPassword: "10 caractères minimum." });
    if (newPassword !== data.get("confirm")?.toString()) return setErrors({ confirm: "Les deux mots de passe sont différents." });
    setErrors({});
    setPending(true);
    try {
      await resetPassword(token!, newPassword);
      setDone(true);
      void refresh();
    } catch (err) {
      const fields = accountFieldErrors(err);
      if (Object.keys(fields).length) setErrors(fields);
      else setGeneral(accountErrorMessage(err));
    } finally {
      setPending(false);
    }
  }

  if (token === undefined) return <div className="h-48 animate-pulse rounded-2xl bg-ip-mist" aria-busy="true" />;
  if (done) {
    return (
      <div role="status" className="space-y-4 text-sm">
        <p className="rounded-xl bg-ip-mist p-4">Votre mot de passe est changé. Tous vos appareils ont été déconnectés.</p>
        <Link href="/connexion" className="inline-flex h-11 items-center rounded-xl bg-ip-teal px-5 font-semibold text-white hover:bg-ip-teal-600">
          Se connecter
        </Link>
      </div>
    );
  }
  if (token === null) {
    return (
      <p role="alert" className="text-sm">
        Ce lien est incomplet.{" "}
        <Link href="/mot-de-passe-oublie" className="font-semibold text-ip-teal underline">
          Demander un nouveau lien
        </Link>
      </p>
    );
  }
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <PasswordField id="newPassword" name="newPassword" label="Nouveau mot de passe" autoComplete="new-password" required error={errors.newPassword} />
      <PasswordField id="confirm" name="confirm" label="Confirmez le mot de passe" autoComplete="new-password" required error={errors.confirm} />
      {general && (
        <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">
          {general}{" "}
          <Link href="/mot-de-passe-oublie" className="font-semibold underline">
            Demander un nouveau lien
          </Link>
        </p>
      )}
      <Button type="submit" variant="sun" size="lg" className="w-full" disabled={pending}>
        {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <KeyRound aria-hidden="true" />}
        Changer mon mot de passe
      </Button>
    </form>
  );
}
