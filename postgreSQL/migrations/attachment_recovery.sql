BEGIN;

CREATE UNIQUE INDEX "Attachment_invoiceId_unique"
ON public."Attachment" ("invoiceId");

ALTER TABLE public."Attachment" ADD COLUMN "contentHash" TEXT;

COMMIT;