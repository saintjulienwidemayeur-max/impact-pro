import type { Metadata } from "next";
import { ResetPasswordForm } from "@/components/account/reset-password-form";
import { AuthShell } from "@/components/account/shared";
import { PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "Nouveau mot de passe", robots: { index: false, follow: false } };

export default function ResetPasswordPage() {
  return (
    <>
      <PageHeader title="Nouveau mot de passe" crumbs={[{ label: "Connexion", href: "/connexion" }, { label: "Nouveau mot de passe" }]} />
      <AuthShell title="Choisir un mot de passe" subtitle="10 caractères minimum.">
        <ResetPasswordForm />
      </AuthShell>
    </>
  );
}
