"use client";

import { Archive, ArrowLeft, Download, FileText, Inbox, MailPlus, MailWarning, Paperclip, RefreshCw, Send, Star, Trash2 } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";
import { Gate } from "@/components/gate";
import { AppBar } from "@/components/mail/app-bar";
import { Composer } from "@/components/mail/composer";
import { MailboxesDialog } from "@/components/mail/mailboxes-dialog";
import type { MailDetail, MailRow, MailStatus } from "@/components/mail/types";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { Card, ErrorState, PageHeader, Pagination, Skeleton } from "@/components/ui/kit";
import { api, ApiError, del, patch, post } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { dateFr } from "@/lib/format";
import { useDebounced, useFetch } from "@/lib/hooks";
import { cn } from "@/lib/utils";

const FOLDERS = [
  { id: "INBOX", label: "Réception", icon: Inbox },
  { id: "STARRED", label: "Suivis", icon: Star },
  { id: "SENT", label: "Envoyés", icon: Send },
  { id: "DRAFT", label: "Brouillons", icon: FileText },
  { id: "ARCHIVE", label: "Archives", icon: Archive },
  { id: "TRASH", label: "Corbeille", icon: Trash2 },
] as const;

export default function MailPage() {
  return (
    <Gate perm="mail.read">
      <Page />
    </Gate>
  );
}

function Page() {
  const status = useFetch<MailStatus>("/admin/mail/status");
  // 404 = the mail module is not deployed: same message as "not configured".
  const missing = status.error?.status === 404;

  return (
    <>
      <PageHeader title="Messagerie" subtitle="Envoyer et recevoir les e-mails sans quitter l'administration." />
      {status.error && !missing ? (
        <ErrorState message={status.error.message} onRetry={status.reload} />
      ) : !status.data && !status.error ? (
        <Skeleton className="h-48" />
      ) : status.data?.configured ? (
        <Mailbox status={status.data} reloadStatus={status.reload} />
      ) : (
        <Setup reload={status.reload} />
      )}
    </>
  );
}

function Setup({ reload }: { reload: () => void }) {
  const code = "rounded bg-ip-mist px-1";
  return (
    <Card data-testid="mail-not-configured-page" className="max-w-3xl">
      <div className="flex items-start gap-3">
        <MailWarning className="mt-1 size-8 shrink-0 text-ip-sun" aria-hidden="true" />
        <div>
          <h2 className="font-heading text-xl font-bold">Messagerie non configurée</h2>
          <p className="mt-1 text-sm text-ip-muted">La messagerie passe par Brevo. Il reste à la relier (guide : docs/mail.md).</p>
          <ol className="mt-4 list-decimal space-y-2 pl-5 text-sm">
            <li>Dans Brevo, authentifiez le domaine d&apos;Impact Pro et créez une clé API.</li>
            <li>
              Ajoutez au service les variables <code className={code}>BREVO_API_KEY</code>, <code className={code}>MAIL_DOMAIN</code> et <code className={code}>MAIL_INBOUND_TOKEN</code>.
            </li>
            <li>Pour recevoir : enregistrements MX du sous-domaine « reply » vers Brevo, puis le webhook « inbound ».</li>
          </ol>
          <Button variant="outline" size="sm" className="mt-5" onClick={reload}>
            Vérifier à nouveau
          </Button>
        </div>
      </div>
    </Card>
  );
}

function Mailbox({ status, reloadStatus }: { status: MailStatus; reloadStatus: () => void }) {
  const { can } = useAuth();
  const canSend = can("mail.send");
  const mailboxes = status.mailboxes ?? [];
  const [folder, setFolder] = React.useState<string>("INBOX");
  const [mailboxId, setMailboxId] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [unread, setUnread] = React.useState(false);
  const [page, setPage] = React.useState(1);
  const [openId, setOpenId] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState<MailDetail | null>(null);
  const [managing, setManaging] = React.useState(false);
  const q = useDebounced(search);

  const rows = useFetch<MailRow[]>("/admin/mail/messages", { folder, mailboxId, q, page, unread: unread ? "true" : undefined });
  const open = useFetch<MailDetail>(openId ? `/admin/mail/messages/${openId}` : null);
  const message = openId && open.data?.id === openId ? open.data : null;

  const reload = () => {
    rows.reload();
    reloadStatus();
  };
  const reloadRef = React.useRef(reload);
  React.useEffect(() => {
    reloadRef.current = reload;
  });
  React.useEffect(() => {
    const t = window.setInterval(() => reloadRef.current(), 30_000);
    return () => window.clearInterval(t);
  }, []);

  const run = async (action: () => Promise<unknown>) => {
    try {
      await action();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Action impossible.");
    }
  };

  const select = (row: MailRow) =>
    run(async () => {
      if (row.folder === "DRAFT") {
        setDraft((await api<MailDetail>(`/admin/mail/messages/${row.id}`)).data);
        return;
      }
      if (!row.isRead) {
        await patch(`/admin/mail/messages/${row.id}`, { isRead: true });
        reload();
      }
      setOpenId(row.id);
    });

  const compose = (body: Record<string, unknown>) => run(async () => setDraft(await post<MailDetail>("/admin/mail/drafts", body)));
  const signatureOf = (id?: string | null) => {
    const s = (mailboxes.find((b) => b.id === id) ?? mailboxes[0])?.signature;
    return s ? `\n\n-- \n${s}` : "";
  };
  const quote = (m: MailDetail) => `\n\nLe ${dateFr(m.date, true)}, ${m.fromAddress} a écrit :\n${(m.text ?? "").split("\n").map((l) => `> ${l}`).join("\n")}`;

  const reply = (m: MailDetail, all: boolean) => {
    const own = new Set(mailboxes.map((b) => b.address));
    const to = m.direction === "IN" ? [m.fromAddress] : m.to;
    const cc = all ? [...(m.direction === "IN" ? m.to : []), ...m.cc].filter((a) => !own.has(a) && !to.includes(a) && !a.includes("@reply.")) : [];
    return compose({
      replyToId: m.id,
      to,
      cc,
      subject: /^re\s*:/i.test(m.subject) ? m.subject : `Re: ${m.subject}`,
      text: `${signatureOf(m.mailboxId)}${quote(m)}`,
    });
  };
  const forward = (m: MailDetail) => compose({ forwardOfId: m.id, subject: `Tr: ${m.subject}`, text: `${signatureOf(m.mailboxId)}${quote(m)}` });

  const act = (action: () => Promise<unknown>, done: string, leave = true) =>
    run(async () => {
      await action();
      toast.success(done);
      if (leave) setOpenId(null);
      else open.reload();
      reload();
    });

  return (
    <div data-testid="mail-configured">
      <AppBar />
      {!status.receiving && (
        <Card className="mb-4 border-ip-sun text-sm">La réception n&apos;est pas encore activée : ajoutez MAIL_INBOUND_TOKEN et le webhook Brevo (docs/mail.md).</Card>
      )}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {canSend && (
          <Button variant="teal" onClick={() => compose({ text: signatureOf(mailboxId) })} data-testid="mail-compose">
            <MailPlus /> Nouveau message
          </Button>
        )}
        <Select aria-label="Boîte" className="w-auto" value={mailboxId} onChange={(e) => { setMailboxId(e.target.value); setPage(1); setOpenId(null); }}>
          <option value="">Toutes les boîtes</option>
          {mailboxes.map((b) => (
            <option key={b.id} value={b.id}>
              {b.address}
            </option>
          ))}
        </Select>
        <Input aria-label="Rechercher" className="w-full sm:w-64" placeholder="Nom, adresse, objet" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        <label className="flex items-center gap-1.5 text-sm">
          <input type="checkbox" checked={unread} onChange={(e) => { setUnread(e.target.checked); setPage(1); }} /> Non lus
        </label>
        <Button variant="ghost" size="sm" onClick={reload} aria-label="Actualiser">
          <RefreshCw />
        </Button>
        {can("users.manage") && (
          <Button variant="ghost" size="sm" onClick={() => setManaging(true)}>
            Nouvelle adresse / signatures
          </Button>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-[11rem_minmax(0,22rem)_minmax(0,1fr)]">
        <nav aria-label="Dossiers" className="flex gap-1 overflow-x-auto lg:flex-col">
          {FOLDERS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              aria-current={folder === id ? "page" : undefined}
              onClick={() => { setFolder(id); setPage(1); setOpenId(null); }}
              className={cn("flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium", folder === id ? "bg-ip-teal text-white" : "hover:bg-white")}
            >
              <Icon className="size-4" aria-hidden="true" /> {label}
              <span className="ml-auto text-xs font-bold">{id === "INBOX" ? status.unread || "" : id === "DRAFT" ? status.drafts || "" : ""}</span>
            </button>
          ))}
        </nav>

        <div className={cn(openId && "hidden lg:block")}>
          {rows.error ? (
            <ErrorState message={rows.error.message} onRetry={rows.reload} />
          ) : !rows.data ? (
            <Skeleton className="h-64" />
          ) : rows.data.length === 0 ? (
            <Card className="text-sm text-ip-muted">Aucun message.</Card>
          ) : (
            <ul className="overflow-hidden rounded-2xl border border-ip-line bg-white">
              {rows.data.map((r) => (
                <li key={r.id} className="border-b border-ip-line last:border-0">
                  <button type="button" onClick={() => select(r)} className={cn("block w-full px-3 py-2.5 text-left hover:bg-ip-mist", openId === r.id && "bg-ip-mist")}>
                    <span className="flex items-center justify-between gap-2 text-sm">
                      <span className={cn("truncate", !r.isRead && "font-bold")}>{r.direction === "IN" ? r.fromName || r.fromAddress : `À : ${r.to.join(", ") || "…"}`}</span>
                      <span className="shrink-0 text-xs text-ip-muted">{dateFr(r.date)}</span>
                    </span>
                    <span className={cn("flex items-center gap-1 text-sm", !r.isRead && "font-semibold")}>
                      {r.starred && <Star className="size-3.5 shrink-0 fill-ip-sun text-ip-sun" aria-label="Suivi" />}
                      <span className="truncate">{r.subject || "(sans objet)"}</span>
                      {!!r.attachmentCount && <Paperclip className="ml-auto size-3.5 shrink-0" aria-label="Pièce jointe" />}
                    </span>
                    <span className="block truncate text-xs text-ip-muted">{r.snippet}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <Pagination meta={rows.meta} onPage={setPage} />
        </div>

        <div className={cn(!openId && "hidden lg:block")}>
          {!openId ? (
            <Card className="text-sm text-ip-muted">Choisissez un message.</Card>
          ) : open.error ? (
            <ErrorState message={open.error.message} onRetry={open.reload} />
          ) : !message ? (
            <Skeleton className="h-64" />
          ) : (
            <Card>
              <Button variant="ghost" size="sm" className="mb-2 lg:hidden" onClick={() => setOpenId(null)}>
                <ArrowLeft /> Retour
              </Button>
              <h2 className="font-heading text-xl font-bold">{message.subject || "(sans objet)"}</h2>
              <p className="mt-1 text-sm">
                <strong>{message.fromName || message.fromAddress}</strong> &lt;{message.fromAddress}&gt;
              </p>
              <p className="text-xs text-ip-muted">
                À : {message.to.join(", ")}
                {message.cc.length ? ` · Cc : ${message.cc.join(", ")}` : ""} · {dateFr(message.date, true)}
              </p>
              {message.customer && (
                <Link href={`/clients/${message.customer.id}`} className="text-xs font-semibold text-ip-teal underline">
                  Fiche client : {message.customer.fullName}
                </Link>
              )}
              {canSend && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button size="sm" variant="teal" onClick={() => reply(message, false)}>Répondre</Button>
                  <Button size="sm" variant="outline" onClick={() => reply(message, true)}>Répondre à tous</Button>
                  <Button size="sm" variant="outline" onClick={() => forward(message)}>Transférer</Button>
                  <Button size="sm" variant="ghost" onClick={() => act(() => patch(`/admin/mail/messages/${message.id}`, { starred: !message.starred }), message.starred ? "Retiré des suivis." : "Ajouté aux suivis.", false)}>
                    {message.starred ? "Ne plus suivre" : "Suivre"}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => act(() => patch(`/admin/mail/messages/${message.id}`, { isRead: false }), "Marqué non lu.")}>Non lu</Button>
                  {(message.folder === "INBOX" || message.folder === "SENT") && (
                    <Button size="sm" variant="ghost" onClick={() => act(() => post(`/admin/mail/messages/${message.id}/archive`), "Archivé.")}>Archiver</Button>
                  )}
                  {(message.folder === "ARCHIVE" || message.folder === "TRASH") && (
                    <Button size="sm" variant="ghost" onClick={() => act(() => post(`/admin/mail/messages/${message.id}/restore`), "Restauré.")}>Restaurer</Button>
                  )}
                  {message.folder === "TRASH" ? (
                    <Button size="sm" variant="ink" onClick={() => act(() => del(`/admin/mail/messages/${message.id}`), "Supprimé définitivement.")}>Supprimer définitivement</Button>
                  ) : (
                    <Button size="sm" variant="ghost" onClick={() => act(() => post(`/admin/mail/messages/${message.id}/trash`), "Mis à la corbeille.")}>Corbeille</Button>
                  )}
                </div>
              )}
              <Body message={message} />
              {message.attachments.length > 0 && (
                <ul className="mt-3 flex flex-wrap gap-2">
                  {message.attachments.map((a) => (
                    <li key={a.id}>
                      <a href={`/api/v1/admin/mail/attachments/${a.id}`} className="inline-flex items-center gap-1 rounded-full bg-ip-mist px-3 py-1 text-sm font-medium">
                        <Download className="size-4" aria-hidden="true" /> {a.filename}
                      </a>
                    </li>
                  ))}
                </ul>
              )}
              {message.thread.length > 0 && (
                <div className="mt-5 border-t border-ip-line pt-3">
                  <h3 className="mb-1 text-sm font-semibold">Même conversation</h3>
                  <ul className="space-y-1">
                    {message.thread.map((t) => (
                      <li key={t.id}>
                        <button type="button" onClick={() => setOpenId(t.id)} className="w-full truncate text-left text-sm hover:underline">
                          {dateFr(t.date, true)} · {t.direction === "IN" ? t.fromName || t.fromAddress : "Impact Pro"} — {t.snippet}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Card>
          )}
        </div>
      </div>

      {draft && <Composer key={draft.id} draft={draft} mailboxes={mailboxes} onClose={() => { setDraft(null); reload(); }} />}
      {managing && <MailboxesDialog mailboxes={mailboxes} onClose={() => setManaging(false)} onSaved={reloadStatus} />}
    </div>
  );
}

/** HTML from strangers is shown in a sandbox: no scripts, no remote content (tracking pixels included). */
function Body({ message }: { message: MailDetail }) {
  if (!message.html) return <pre className="mt-4 whitespace-pre-wrap break-words font-sans text-sm">{message.text}</pre>;
  const csp = "default-src 'none'; style-src 'unsafe-inline'; img-src data:";
  return (
    <iframe
      title="Contenu du message"
      sandbox="allow-popups allow-popups-to-escape-sandbox"
      referrerPolicy="no-referrer"
      srcDoc={`<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><base target="_blank">${message.html}`}
      className="mt-4 h-[26rem] w-full rounded-xl border border-ip-line bg-white"
    />
  );
}
