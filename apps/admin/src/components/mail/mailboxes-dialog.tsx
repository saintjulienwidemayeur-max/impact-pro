"use client";

import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Dialog } from "@/components/ui/kit";
import { ApiError, post, put } from "@/lib/api";
import type { Mailbox } from "./types";

/** Addresses and their signatures (administrators only). */
export function MailboxesDialog({ mailboxes, onClose, onSaved }: { mailboxes: Mailbox[]; onClose: () => void; onSaved: () => void }) {
  const [editing, setEditing] = React.useState<Mailbox | null>(null);
  const [name, setName] = React.useState("");
  const [localPart, setLocalPart] = React.useState("");
  const [signature, setSignature] = React.useState("");

  const edit = (b: Mailbox | null) => {
    setEditing(b);
    setName(b?.name ?? "");
    setSignature(b?.signature ?? "");
    setLocalPart("");
  };

  const activate = async () => {
    try {
      const { domains, refused } = await post<{ domains: string[]; refused: string | null }>("/admin/mail/activate");
      toast.success(`Réception activée pour ${domains.join(" et ")}.`);
      if (refused) toast.error(`Le domaine principal n'est pas activé. ${refused}`, { duration: 30_000 });
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Action impossible.");
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editing) await put(`/admin/mail/mailboxes/${editing.id}`, { name, signature });
      else await post("/admin/mail/mailboxes", { name, localPart, signature });
      toast.success("Boîte enregistrée.");
      edit(null);
      onSaved();
    } catch (err) {
      toast.error(err instanceof ApiError ? (Object.values(err.fieldErrors())[0] ?? err.message) : "Action impossible.");
    }
  };

  return (
    <Dialog open onClose={onClose} title="Boîtes e-mail">
      <ul className="mb-4 divide-y divide-ip-line text-sm">
        {mailboxes.map((b) => (
          <li key={b.id} className="flex items-center justify-between gap-3 py-2">
            <span>
              <strong>{b.name}</strong> — {b.address}
            </span>
            <Button variant="ghost" size="sm" onClick={() => edit(b)}>
              Modifier
            </Button>
          </li>
        ))}
      </ul>
      <div className="mb-4 rounded-xl bg-ip-mist p-3 text-sm">
        <p className="mb-2">Quand le domaine est prêt chez Brevo et GoDaddy, activez la réception (à refaire sans risque).</p>
        <Button variant="outline" size="sm" onClick={activate}>
          Activer la réception
        </Button>
      </div>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <h3 className="font-semibold">{editing ? `Modifier ${editing.address}` : "Ajouter une adresse"}</h3>
        <Field id="b-name" label="Nom" required>
          <Input id="b-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required />
        </Field>
        {!editing && (
          <Field id="b-local" label="Adresse (avant le @)" hint="Exemple : ventes" required>
            <Input id="b-local" value={localPart} onChange={(e) => setLocalPart(e.target.value)} maxLength={64} required />
          </Field>
        )}
        <Field id="b-sign" label="Signature">
          <Textarea id="b-sign" value={signature} onChange={(e) => setSignature(e.target.value)} rows={4} maxLength={1000} />
        </Field>
        <div className="flex justify-end gap-2">
          {editing && (
            <Button type="button" variant="ghost" onClick={() => edit(null)}>
              Annuler
            </Button>
          )}
          <Button type="submit" variant="teal">
            Enregistrer
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
