"use client";

import { Loader2, Paperclip, X } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Dialog } from "@/components/ui/kit";
import { ApiError, del, post, put, readCsrfCookie } from "@/lib/api";
import type { Mailbox, MailDetail } from "./types";

const list = (v: string) => v.split(/[,;\s]+/).filter(Boolean);
const errorText = (e: unknown) => (e instanceof ApiError ? (Object.values(e.fieldErrors())[0] ?? e.message) : "Action impossible.");

/** Edits a server-side draft: it is saved before an attachment, on close and before sending. */
export function Composer({ draft, mailboxes, onClose }: { draft: MailDetail; mailboxes: Mailbox[]; onClose: () => void }) {
  const [mailboxId, setMailboxId] = React.useState(draft.mailboxId ?? mailboxes[0]?.id ?? "");
  const [to, setTo] = React.useState(draft.to.join(", "));
  const [cc, setCc] = React.useState(draft.cc.join(", "));
  const [bcc, setBcc] = React.useState(draft.bcc.join(", "));
  const [subject, setSubject] = React.useState(draft.subject);
  const [text, setText] = React.useState(draft.text ?? "");
  const [files, setFiles] = React.useState(draft.attachments);
  const [busy, setBusy] = React.useState(false);

  const save = () => put(`/admin/mail/drafts/${draft.id}`, { mailboxId, to: list(to), cc: list(cc), bcc: list(bcc), subject, text });

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await action();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const attach = (file: File) =>
    run(async () => {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch(`/api/v1/admin/mail/drafts/${draft.id}/attachments`, {
        method: "POST",
        headers: { "x-csrf-token": readCsrfCookie() ?? "" },
        credentials: "same-origin",
        body: form,
      });
      if (!res.ok) throw new ApiError(res.status === 413 ? "Fichier trop grand (10 Mo maximum)." : "Le fichier n'a pas pu être joint.", res.status);
      setFiles(((await res.json()) as { data: MailDetail }).data.attachments);
    });

  const send = () =>
    run(async () => {
      await save();
      await post(`/admin/mail/drafts/${draft.id}/send`);
      toast.success("Message envoyé.");
      onClose();
    });

  // Closing keeps the draft in « Brouillons ».
  const close = () =>
    run(async () => {
      try {
        await save();
      } finally {
        onClose();
      }
    });

  return (
    <Dialog
      open
      wide
      onClose={close}
      title="Nouveau message"
      testId="mail-composer"
      footer={
        <>
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() =>
              run(async () => {
                await del(`/admin/mail/messages/${draft.id}`);
                onClose();
              })
            }
          >
            Supprimer le brouillon
          </Button>
          <Button variant="teal" disabled={busy || !to.trim()} onClick={send} data-testid="mail-send">
            {busy && <Loader2 className="animate-spin" />} Envoyer
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field id="m-from" label="De">
          <Select id="m-from" value={mailboxId} onChange={(e) => setMailboxId(e.target.value)}>
            {mailboxes.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} — {b.address}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="m-to" label="À" required>
          <Input id="m-to" value={to} onChange={(e) => setTo(e.target.value)} placeholder="client@exemple.com" />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="m-cc" label="Cc">
            <Input id="m-cc" value={cc} onChange={(e) => setCc(e.target.value)} />
          </Field>
          <Field id="m-bcc" label="Cci">
            <Input id="m-bcc" value={bcc} onChange={(e) => setBcc(e.target.value)} />
          </Field>
        </div>
        <Field id="m-subject" label="Objet">
          <Input id="m-subject" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={250} />
        </Field>
        <Field id="m-text" label="Message">
          <Textarea id="m-text" value={text} onChange={(e) => setText(e.target.value)} rows={10} />
        </Field>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label className="inline-flex cursor-pointer items-center gap-1 font-semibold text-ip-teal">
            <Paperclip className="size-4" aria-hidden="true" /> Joindre un fichier
            <input
              type="file"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void attach(f);
                e.target.value = "";
              }}
            />
          </label>
          {files.map((f) => (
            <span key={f.id} className="inline-flex items-center gap-1 rounded-full bg-ip-mist px-3 py-1">
              {f.filename}
              <button
                type="button"
                aria-label={`Retirer ${f.filename}`}
                onClick={() => run(async () => setFiles((await del<MailDetail>(`/admin/mail/drafts/${draft.id}/attachments/${f.id}`)).attachments))}
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      </div>
    </Dialog>
  );
}
