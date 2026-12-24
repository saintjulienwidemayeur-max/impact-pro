import type { Metadata } from "next";
import Link from "next/link";
import { KeyRound, Mail, MessageCircle } from "lucide-react";
import { ForgotPasswordForm } from "@/components/account/forgot-password-form";
import { PageHeader } from "@/components/page-header";
import { site, whatsappHref } from "@/lib/site";

export const metadata: Metadata = { title: "Mot de passe oublié", robots: { index: false, follow: false } };

export default function ForgotPasswordPage() {
  return (
    <>
      <PageHeader title="Mot de passe oublié" crumbs={[{ label: "Connexion", href: "/connexion" }, { label: "Mot de passe oublié" }]} />
      <div className="container-ip py-10">
        <div className="mx-auto max-w-xl rounded-[var(--radius-card)] border border-ip-line bg-white p-6 sm:p-8">
          <KeyRound className="size-10 text-ip-teal" aria-hidden="true" />
          <h2 className="mt-3 text-2xl font-bold">Nous vous aidons à retrouver l&apos;accès</h2>
          <p className="mt-2 text-sm text-ip-muted">Entrez votre e-mail : nous vous envoyons un lien pour choisir un nouveau mot de passe.</p>
          <ForgotPasswordForm />
          <p className="mt-6 text-sm font-semibold">Vous ne recevez rien ? Contactez-nous.</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <Link href="/contact" className="inline-flex h-11 items-center gap-2 rounded-xl bg-ip-teal px-5 text-sm font-semibold text-white hover:bg-ip-teal-600">
              <Mail className="size-4" aria-hidden="true" /> Nous écrire
            </Link>
            <a
              href={whatsappHref("Bonjour Impact Pro, j'ai oublié le mot de passe de mon compte.")}
              className="inline-flex h-11 items-center gap-2 rounded-xl border-2 border-ip-teal px-5 text-sm font-semibold text-ip-teal hover:bg-ip-teal hover:text-white"
            >
              <MessageCircle className="size-4" aria-hidden="true" /> WhatsApp
            </a>
          </div>
          <p className="mt-6 text-xs text-ip-muted">
            {site.email} · {site.phoneDisplay}
          </p>
          <p className="mt-4 text-sm">
            <Link href="/connexion" className="font-semibold text-ip-teal underline-offset-2 hover:underline">
              ← Retour à la connexion
            </Link>
          </p>
        </div>
      </div>
    </>
  );
}
