export interface Mailbox {
  id: string;
  name: string;
  address: string;
  signature: string;
}

export interface MailStatus {
  configured: boolean;
  receiving?: boolean;
  unread?: number;
  drafts?: number;
  mailboxes?: Mailbox[];
}

export interface MailRow {
  id: string;
  folder: string;
  direction: "IN" | "OUT";
  fromAddress: string;
  fromName: string | null;
  to: string[];
  subject: string;
  snippet: string;
  isRead: boolean;
  starred: boolean;
  date: string;
  attachmentCount?: number;
}

export interface MailDetail extends MailRow {
  cc: string[];
  bcc: string[];
  text: string | null;
  html: string | null;
  mailboxId: string | null;
  attachments: { id: string; filename: string; size: number }[];
  customer: { id: string; fullName: string } | null;
  thread: { id: string; direction: "IN" | "OUT"; fromAddress: string; fromName: string | null; date: string; snippet: string; subject: string }[];
}
