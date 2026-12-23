-- CreateEnum
CREATE TYPE "MailFolder" AS ENUM ('INBOX', 'SENT', 'DRAFT', 'ARCHIVE', 'TRASH', 'DELETED');

-- CreateEnum
CREATE TYPE "MailDirection" AS ENUM ('IN', 'OUT');

-- CreateTable
CREATE TABLE "Mailbox" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "localPart" TEXT NOT NULL,
    "signature" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Mailbox_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MailMessage" (
    "id" TEXT NOT NULL,
    "folder" "MailFolder" NOT NULL,
    "direction" "MailDirection" NOT NULL,
    "prevFolder" "MailFolder",
    "fromAddress" TEXT NOT NULL,
    "fromName" TEXT,
    "to" TEXT[],
    "cc" TEXT[],
    "bcc" TEXT[],
    "subject" TEXT NOT NULL DEFAULT '',
    "text" TEXT,
    "html" TEXT,
    "snippet" TEXT NOT NULL DEFAULT '',
    "messageId" TEXT,
    "inReplyTo" TEXT,
    "providerId" TEXT,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "starred" BOOLEAN NOT NULL DEFAULT false,
    "threadKey" TEXT NOT NULL,
    "mailboxId" TEXT,
    "sending" BOOLEAN NOT NULL DEFAULT false,
    "customerId" TEXT,
    "authorId" TEXT,
    "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MailMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MailAttachment" (
    "id" TEXT NOT NULL,
    "mailId" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "content" BYTEA,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MailAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Mailbox_localPart_key" ON "Mailbox"("localPart");

-- CreateIndex
CREATE UNIQUE INDEX "MailMessage_providerId_key" ON "MailMessage"("providerId");

-- CreateIndex
CREATE INDEX "MailMessage_folder_date_idx" ON "MailMessage"("folder", "date");

-- CreateIndex
CREATE INDEX "MailMessage_customerId_idx" ON "MailMessage"("customerId");

-- CreateIndex
CREATE INDEX "MailMessage_threadKey_idx" ON "MailMessage"("threadKey");

-- CreateIndex
CREATE INDEX "MailMessage_messageId_idx" ON "MailMessage"("messageId");

-- CreateIndex
CREATE INDEX "MailAttachment_mailId_idx" ON "MailAttachment"("mailId");

-- AddForeignKey
ALTER TABLE "MailMessage" ADD CONSTRAINT "MailMessage_mailboxId_fkey" FOREIGN KEY ("mailboxId") REFERENCES "Mailbox"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MailAttachment" ADD CONSTRAINT "MailAttachment_mailId_fkey" FOREIGN KEY ("mailId") REFERENCES "MailMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;
