
import { NextResponse } from "next/server";
import { randomUUID, createHash } from "node:crypto";
import { stat } from "node:fs/promises";

import { pool } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

import {
  MAX_ATTACHMENT_SIZE,
  getExtension,
  saveAttachment,
  deleteStoredFile,
  resolveStoredPath,
} from "@/lib/fileStorage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ id: string }>;
};

type AttachmentRow = {
  id: string;
  fileName: string;
  fileType: string;
  fileUrl: string;
  pathname: string;
  contentHash: string | null;
};

function matchesSignature(
  bytes: Uint8Array,
  type: string
): boolean {
  if (type === "application/pdf") {
    return (
      bytes.length >= 5 &&
      String.fromCharCode(...bytes.subarray(0, 5)) ===
        "%PDF-"
    );
  }

  if (type === "image/jpeg") {
    return (
      bytes.length >= 3 &&
      bytes[0] === 0xff &&
      bytes[1] === 0xd8 &&
      bytes[2] === 0xff
    );
  }

  if (type === "image/png") {
    const signature = [
      137, 80, 78, 71, 13, 10, 26, 10,
    ];

    return (
      bytes.length >= 8 &&
      signature.every(
        (value, index) => bytes[index] === value
      )
    );
  }

  if (type === "image/webp") {
    return (
      bytes.length >= 12 &&
      String.fromCharCode(...bytes.subarray(0, 4)) ===
        "RIFF" &&
      String.fromCharCode(...bytes.subarray(8, 12)) ===
        "WEBP"
    );
  }

  return false;
}

export async function POST(
  request: Request,
  { params }: Props
) {
  let savedAbsolutePath: string | null = null;
  let previousPathname: string | null = null;
  let commitAttempted = false;

  try {
    // 1. Authenticate employee.

    const user = await getCurrentUser();

    if (!user) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    const { id: reportId } = await params;

    // 2. Read uploaded file.

    const formData = await request.formData();

    const uploadedFile = formData.get("file");

    const invoiceId = String(
      formData.get("invoiceId") ?? ""
    ).trim();

    if (!(uploadedFile instanceof File)) {
      return NextResponse.json(
        { error: "No attachment was uploaded." },
        { status: 400 }
      );
    }

    if (!invoiceId) {
      return NextResponse.json(
        { error: "Invoice ID is required." },
        { status: 400 }
      );
    }

    // 3. Validate file type and size.

    const extension = getExtension(
      uploadedFile.type
    );

    if (!extension) {
      return NextResponse.json(
        {
          error:
            "Only PDF, JPG, PNG, and WEBP attachments are supported.",
        },
        { status: 400 }
      );
    }

    if (
      uploadedFile.size === 0 ||
      uploadedFile.size > MAX_ATTACHMENT_SIZE
    ) {
      return NextResponse.json(
        {
          error:
            "Attachment must be between 1 byte and 20 MB.",
        },
        { status: 413 }
      );
    }

    const fileBytes = Buffer.from(
      await uploadedFile.arrayBuffer()
    );

    if (
      !matchesSignature(
        fileBytes.subarray(0, 16),
        uploadedFile.type
      )
    ) {
      return NextResponse.json(
        {
          error:
            "Attachment content does not match its file type.",
        },
        { status: 400 }
      );
    }

    // 4. Generate a SHA-256 content hash.

    const contentHash = createHash("sha256")
      .update(fileBytes)
      .digest("hex");

    // 5. Start database transaction.

    const client = await pool.connect();

    let attachment: AttachmentRow;
    let reused = false;
    let replaced = false;

    try {
      await client.query("BEGIN");

      // Lock report first to coordinate with report edits.

      const reportResult = await client.query(
        `SELECT "id"
         FROM "ExtraWorkReport"
         WHERE "id" = $1
         FOR UPDATE`,
        [reportId]
      );

      if (!reportResult.rowCount) {
        await client.query("ROLLBACK");

        return NextResponse.json(
          { error: "Work report not found." },
          { status: 404 }
        );
      }

      // Verify and lock invoice.

      const invoiceResult = await client.query(
        `SELECT "id"
         FROM "EWRInvoiceRow"
         WHERE "id" = $1
           AND "reportId" = $2
         FOR UPDATE`,
        [invoiceId, reportId]
      );

      if (!invoiceResult.rowCount) {
        await client.query("ROLLBACK");

        return NextResponse.json(
          {
            error:
              "Invoice could not be found for this EWR.",
          },
          { status: 404 }
        );
      }

      // 6. Find the current attachment.

      const existingResult =
        await client.query<AttachmentRow>(
          `SELECT
             "id",
             "fileName",
             "fileType",
             "fileUrl",
             "pathname",
             "contentHash"
           FROM "Attachment"
           WHERE "invoiceId" = $1
             AND "reportId" = $2
           FOR UPDATE`,
          [invoiceId, reportId]
        );

      const existing = existingResult.rows[0];

      // 7. Check for an identical upload.

      let existingFileAvailable = false;

      if (
        existing &&
        existing.contentHash === contentHash &&
        existing.fileName === uploadedFile.name &&
        existing.fileType === uploadedFile.type
      ) {
        try {
          const fileInfo = await stat(
            resolveStoredPath(existing.pathname)
          );

          existingFileAvailable =
            fileInfo.isFile() &&
            fileInfo.size === uploadedFile.size;
        } catch {
          existingFileAvailable = false;
        }
      }

      if (existing && existingFileAvailable) {
        attachment = existing;
        reused = true;
      } else {
        // 8. Save the new file before changing the database.

        const saved = await saveAttachment(
          uploadedFile,
          reportId,
          invoiceId,
          extension
        );

        savedAbsolutePath = saved.absolutePath;

        if (existing) {
          // Replace the existing attachment.

          previousPathname = existing.pathname;

          const result =
            await client.query<AttachmentRow>(
              `UPDATE "Attachment"
               SET
                 "fileName" = $2,
                 "fileType" = $3,
                 "pathname" = $4,
                 "contentHash" = $5,
                 "uploadedAt" = NOW()
               WHERE "id" = $1
               RETURNING
                 "id",
                 "fileName",
                 "fileType",
                 "fileUrl",
                 "pathname",
                 "contentHash"`,
              [
                existing.id,
                uploadedFile.name,
                uploadedFile.type,
                saved.pathname,
                contentHash,
              ]
            );

          attachment = result.rows[0];
          replaced = true;
        } else {
          // Create a new attachment.

          const attachmentId = randomUUID();

          const fileUrl =
            `/api/attachments/${attachmentId}`;

          const result =
            await client.query<AttachmentRow>(
              `INSERT INTO "Attachment" (
                 "id",
                 "reportId",
                 "invoiceId",
                 "fileName",
                 "fileType",
                 "fileUrl",
                 "pathname",
                 "contentHash",
                 "uploadedAt"
               )
               VALUES (
                 $1, $2, $3, $4,
                 $5, $6, $7, $8, NOW()
               )
               RETURNING
                 "id",
                 "fileName",
                 "fileType",
                 "fileUrl",
                 "pathname",
                 "contentHash"`,
              [
                attachmentId,
                reportId,
                invoiceId,
                uploadedFile.name,
                uploadedFile.type,
                fileUrl,
                saved.pathname,
                contentHash,
              ]
            );

          attachment = result.rows[0];
        }
      }

      // 9. Commit before removing the old file.

      commitAttempted = true;

      await client.query("COMMIT");

      savedAbsolutePath = null;
    } catch (error) {
      await client
        .query("ROLLBACK")
        .catch(() => {});

      throw error;
    } finally {
      client.release();
    }

    // 10. Remove the old file after successful commit.

    if (previousPathname) {
      try {
        await deleteStoredFile(
          resolveStoredPath(previousPathname)
        );
      } catch (cleanupError) {
        console.error(
          "Unable to remove previous attachment:",
          cleanupError
        );
      }
    }

    // 11. Return attachment details.

    return NextResponse.json(
      {
        message: reused
          ? "Attachment already uploaded."
          : replaced
            ? "Invoice attachment replaced successfully."
            : "Invoice attachment uploaded successfully.",

        reused,
        replaced,
        attachment: {
          id: attachment.id,
          fileName: attachment.fileName,
          fileType: attachment.fileType,
          fileUrl: attachment.fileUrl,
          pathname: attachment.pathname,
        },
      },
      {
        status: reused || replaced ? 200 : 201,
      }
    );
  } catch (error) {
    // Remove a new file only when a commit was
    // never attempted.

    if (savedAbsolutePath && !commitAttempted) {
      try {
        await deleteStoredFile(savedAbsolutePath);
      } catch (cleanupError) {
        console.error(
          "Unable to clean up failed attachment upload:",
          cleanupError
        );
      }
    }

    console.error(
      "UPLOAD EWR ATTACHMENT ERROR:",
      error
    );

    return NextResponse.json(
      {
        error: commitAttempted
          ? "Attachment upload could not be confirmed. You may retry the same file."
          : "Unable to upload attachment.",
      },
      { status: 500 }
    );
  }
}
