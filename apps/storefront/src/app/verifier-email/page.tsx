import type { Metadata } from "next";
import { VerifyEmailPanel } from "@/components/account/verify-email-panel";
import { AuthShell } from "@/components/account/shared";
import { PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "Vérification de l’e-mail", robots: { index: false, follow: false } };

export default function VerifyEmailPage() {
  return (
    <>
      <PageHeader title="Vérification de l’e-mail" crumbs={[{ label: "Connexion", href: "/connexion" }, { label: "Vérification de l’e-mail" }]} />
      <AuthShell title="Confirmation" subtitle="Nous vérifions votre adresse.">
        <VerifyEmailPanel />
      </AuthShell>
    </>
  );
}
