"use client";

import Link from "next/link";
import * as React from "react";
import { useAuth } from "../auth-provider";
import { useLinkToken } from "./link-token";
import { accountErrorMessage, verifyEmail } from "@/lib/account-api";

export function VerifyEmailPanel() {
  const token = useLinkToken();
  const { refresh } = useAuth();
  const [result, setResult] = React.useState<{ ok: boolean; message: string } | null>(null);
  const started = React.useRef(false);

  React.useEffect(() => {
    if (token === undefined || started.current) return;
    started.current = true;
    if (!token) return setResult({ ok: false, message: "Ce lien est incomplet." });
    verifyEmail(token)
      .then(() => {
        setResult({ ok: true, message: "Votre adresse e-mail est confirmée. Merci !" });
        void refresh();
      })
      .catch((e) => setResult({ ok: false, message: accountErrorMessage(e) }));
  }, [token, refresh]);

  if (!result) return <p aria-busy="true" className="text-sm text-ip-muted">Vérification en cours…</p>;
  return (
    <div className="space-y-4 text-sm">
      <p role={result.ok ? "status" : "alert"} className={result.ok ? "rounded-xl bg-ip-mist p-4" : "rounded-xl bg-red-50 p-4 text-red-800"}>
        {result.message}
      </p>
      <Link href="/compte" className="inline-flex h-11 items-center rounded-xl bg-ip-teal px-5 font-semibold text-white hover:bg-ip-teal-600">
        Mon espace client
      </Link>
    </div>
  );
}
