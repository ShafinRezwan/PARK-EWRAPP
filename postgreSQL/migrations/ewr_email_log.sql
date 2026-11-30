
CREATE TABLE public."EWREmailLog" (
    "id" TEXT PRIMARY KEY,

    "reportId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,

    "senderEmail" TEXT NOT NULL,
    "recipients" TEXT[] NOT NULL,
    "cc" TEXT[] NOT NULL DEFAULT '{}',

    "subject" TEXT NOT NULL,
    "attachmentName" TEXT NOT NULL,
    "attachmentSize" INTEGER NOT NULL,

    "status" TEXT NOT NULL DEFAULT 'SENDING',
    "errorMessage" TEXT,

    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    "sentAt" TIMESTAMPTZ,

    CONSTRAINT "EWREmailLog_status_check"
        CHECK ("status" IN (
            'SENDING',
            'SENT',
            'FAILED',
            'UNKNOWN'
        )),

    CONSTRAINT "EWREmailLog_reportId_fkey"
        FOREIGN KEY ("reportId")
        REFERENCES public."ExtraWorkReport"("id")
        ON DELETE RESTRICT,

    CONSTRAINT "EWREmailLog_userId_fkey"
        FOREIGN KEY ("userId")
        REFERENCES public."User"("id")
        ON DELETE RESTRICT
);

CREATE INDEX "EWREmailLog_reportId_idx"
    ON public."EWREmailLog" ("reportId");

CREATE INDEX "EWREmailLog_userId_idx"
    ON public."EWREmailLog" ("userId");

CREATE UNIQUE INDEX "EWREmailLog_active_send_idx"
    ON public."EWREmailLog" ("reportId")
    WHERE "status" IN ('SENDING', 'UNKNOWN');