
import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";

import { pool } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import {
  sendOutlookEmail,
  OutlookSendError,
} from "@/lib/microsoftGraph";

export const runtime = "nodejs";

const MAX_PDF_SIZE = 2.5 * 1024 * 1024;

type Props = {
  params: Promise<{ id: string }>;
};

const emailSchema = z.object({
  to: z.array(z.string().email()).min(1).max(50),
  cc: z.array(z.string().email()).max(50),
  subject: z.string().trim().min(1).max(255),
  body: z.string().max(20000),
  confirmResend: z.boolean().default(false),
});

type ReportRow = {
  id: string;
  ewrNumber: string;
  jobNumber: string;
  status: string;
};

export async function POST(
  request: Request,
  { params }: Props
) {
  let emailLogId: string | null = null;
  let graphAccepted = false;

  try {
    // Authenticate the employee.

    const user = await getCurrentUser();

    if (!user) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    // Protect against cross-origin requests.

    const origin = request.headers.get("origin");
    const redirectUri = process.env.MICROSOFT_REDIRECT_URI;

    if (
      !redirectUri ||
      origin !== new URL(redirectUri).origin
    ) {
      return NextResponse.json(
        { error: "Invalid request origin." },
        { status: 403 }
      );
    }

    const { id } = await params;

    // Receive email details and PDF.

    const formData = await request.formData();

    let emailData: unknown;

    try {
      emailData = JSON.parse(
        String(formData.get("email"))
      );
    } catch {
      return NextResponse.json(
        { error: "Invalid email details." },
        { status: 400 }
      );
    }

    const validation = emailSchema.safeParse(emailData);

    if (!validation.success) {
      return NextResponse.json(
        { error: "Invalid recipients, subject or message." },
        { status: 400 }
      );
    }

    const {
    to,
    cc,
    subject,
    body,
    confirmResend,
    } = validation.data;

    const pdf = formData.get("pdf");

    if (!(pdf instanceof File)) {
      return NextResponse.json(
        { error: "EWR PDF attachment is required." },
        { status: 400 }
      );
    }

    if (
      pdf.type !== "application/pdf" ||
      pdf.size === 0
    ) {
      return NextResponse.json(
        { error: "Invalid PDF attachment." },
        { status: 400 }
      );
    }

    if (pdf.size > MAX_PDF_SIZE) {
      return NextResponse.json(
        {
          error:
            "The combined PDF exceeds the current 2.5 MB email attachment limit.",
        },
        { status: 413 }
      );
    }

    const pdfBuffer = Buffer.from(
      await pdf.arrayBuffer()
    );

    if (
      pdfBuffer.subarray(0, 5).toString() !== "%PDF-"
    ) {
      return NextResponse.json(
        { error: "The attachment is not a valid PDF." },
        { status: 400 }
      );
    }

    // Verify the connected Outlook account.

    const accountResult = await pool.query<{
      email: string;
    }>(
      `SELECT "email"
       FROM "MicrosoftAccount"
       WHERE "userId" = $1
       LIMIT 1`,
      [user.id]
    );

    const account = accountResult.rows[0];

    if (!account) {
      return NextResponse.json(
        { error: "Please connect your Outlook account." },
        { status: 409 }
      );
    }

    // Reserve an email submission in PostgreSQL.

    const client = await pool.connect();

    let attachmentName = "";

    try {
      await client.query("BEGIN");

      const reportResult = await client.query<ReportRow>(
        `SELECT
           r."id",
           r."ewrNumber",
           r."status",
           j."jobNumber"
         FROM "ExtraWorkReport" r
         JOIN "Job" j ON j."id" = r."jobId"
         WHERE r."id" = $1
         FOR UPDATE OF r`,
        [id]
      );

      const report = reportResult.rows[0];

      if (!report) {
        await client.query("ROLLBACK");

        return NextResponse.json(
          { error: "Work report not found." },
          { status: 404 }
        );
      }

      // Check previous email submissions.

const existing = await client.query<{
  id: string;
  status: string;
}>(
  `SELECT "id", "status"
   FROM "EWREmailLog"
   WHERE "reportId" = $1
     AND "status" IN (
       'SENDING', 'UNKNOWN', 'SENT'
     )
   ORDER BY
     CASE "status"
       WHEN 'SENDING' THEN 1
       WHEN 'UNKNOWN' THEN 2
       WHEN 'SENT' THEN 3
     END,
     "createdAt" DESC
   LIMIT 1`,
  [id]
);

const previousAttempt = existing.rows[0];

// Prevent simultaneous email submissions.

if (previousAttempt?.status === "SENDING") {
  await client.query("ROLLBACK");

  return NextResponse.json(
    {
      success: false,
      accepted: false,
      error:
        "An email submission is already in progress or awaiting confirmation.",
      outcome: "SENDING",
      retryable: false,
      emailLogId: previousAttempt.id,
    },
    { status: 409 }
  );
}

// Require explicit confirmation before resending.

if (previousAttempt && !confirmResend) {
  await client.query("ROLLBACK");

  const message =
    previousAttempt.status === "UNKNOWN"
      ? "A previous email submission could not be confirmed. Check Outlook Sent Items before resending. The recipient may receive another copy."
      : "This EWR has previously been emailed. Would you like to send it again?";

  return NextResponse.json(
    {
      success: false,
      accepted: false,
      error: message,
      outcome: previousAttempt.status,
      requiresConfirmation: true,
      retryable: true,
      emailLogId: previousAttempt.id,
    },
    { status: 409 }
  );
}

// A confirmed resend creates a new email log.
// Previous email records are preserved.


      attachmentName =
        `EWR-${report.jobNumber}-${report.ewrNumber}.pdf`
          .replace(/[^a-zA-Z0-9._-]/g, "-");

      const newLogId = randomUUID();

      await client.query(
        `INSERT INTO "EWREmailLog" (
           "id",
           "reportId",
           "userId",
           "senderEmail",
           "recipients",
           "cc",
           "subject",
           "attachmentName",
           "attachmentSize",
           "status"
         )
         VALUES (
           $1, $2, $3, $4, $5,
           $6, $7, $8, $9, 'SENDING'
         )`,
        [
          newLogId,
          id,
          user.id,
          account.email,
          to,
          cc,
          subject,
          attachmentName,
          pdf.size,
        ]
      );

      await client.query("COMMIT");

      emailLogId = newLogId;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }

    // Submit the email through Microsoft Graph.

    await sendOutlookEmail({
      userId: user.id,
      to,
      cc,
      subject,
      body,
      attachments: [
        {
          name: attachmentName,
          contentType: "application/pdf",
          contentBytes: pdfBuffer.toString("base64"),
        },
      ],
    });

    graphAccepted = true;

    // Record acceptance and update the report.

    const updateClient = await pool.connect();

    try {
      await updateClient.query("BEGIN");

      await updateClient.query(
        `UPDATE "EWREmailLog"
         SET "status" = 'SENT',
             "sentAt" = NOW(),
             "errorMessage" = NULL
         WHERE "id" = $1`,
        [emailLogId]
      );

      await updateClient.query(
        `UPDATE "ExtraWorkReport"
         SET "status" = 'SENT'::"ReportStatus",
             "updatedAt" = NOW()
         WHERE "id" = $1
           AND "status" IN (
             'DRAFT',
             'NEEDS_REVISION'
           )`,
        [id]
      );

      await updateClient.query("COMMIT");
    } catch (error) {
      await updateClient.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      updateClient.release();
    }

    return NextResponse.json({
      success: true,
      accepted: true,
      message: "EWR email submitted successfully.",
      reportId: id,
      emailLogId,
    });
  } catch (error) {
    const outcome =
      graphAccepted
        ? "UNKNOWN"
        : error instanceof OutlookSendError
          ? error.outcome
          : "UNKNOWN";

    const message = graphAccepted
      ? "Microsoft accepted the email, but the database update could not be confirmed. Do not resend."
      : error instanceof OutlookSendError
        ? error.message
        : "Unable to complete the email submission.";

    if (emailLogId) {
      await pool.query(
        `UPDATE "EWREmailLog"
         SET "status" = $2,
             "errorMessage" = $3
         WHERE "id" = $1
           AND "status" = 'SENDING'`,
        [emailLogId, outcome, message]
      ).catch(() => {
        console.error("Unable to update EWR email log.");
      });
    }

    console.error("EWR SEND ERROR:", {
      emailLogId,
      outcome,
      graphAccepted,
    });

    return NextResponse.json(
  {
    success: false,
    accepted: graphAccepted,
    error: message,
    outcome,
    retryable: outcome === "FAILED",
    emailLogId,
  },
  {
    status: outcome === "FAILED" ? 502 : 503,
  }
);
  }
}
