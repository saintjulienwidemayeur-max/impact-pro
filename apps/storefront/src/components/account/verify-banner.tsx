"use client";

import * as React from "react";
import { MailWarning } from "lucide-react";
import { Button } from "../ui/button";
import { accountErrorMessage, resendVerification } from "@/lib/account-api";

/** Shown in the account while the address is not confirmed. Nothing is blocked meanwhile. */
export function VerifyEmailBanner({ email }: { email: string }) {
  const [message, setMessage] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);

  async function send() {
    setPending(true);
    try {
      const r = await resendVerification();
      setMessage(
        r.alreadyVerified
          ? "Votre adresse est déjà confirmée."
          : r.sent
            ? "Message envoyé. Vérifiez aussi les courriers indésirables."
            : "Envoi impossible pour le moment. Réessayez dans quelques minutes.",
      );
    } catch (e) {
      setMessage(accountErrorMessage(e));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-ip-sun bg-ip-sun/15 p-4 text-sm" data-testid="verify-banner">
      <MailWarning className="size-5 shrink-0 text-ip-ink" aria-hidden="true" />
      <p className="min-w-0 flex-1" aria-live="polite">
        {message ?? (
          <>
            Confirmez votre adresse <strong>{email}</strong> avec le lien reçu par e-mail.
          </>
        )}
      </p>
      <Button variant="outline" onClick={() => void send()} disabled={pending}>
        Renvoyer le lien
      </Button>
    </div>
  );
}
