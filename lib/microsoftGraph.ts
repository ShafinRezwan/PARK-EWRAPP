import "server-only";

import { pool } from "@/lib/db";
import { encrypt, decrypt } from "@/lib/encryption";
import { createMicrosoftClient } from "@/lib/microsoft";

type MicrosoftAccountRow = {
  id: string;
  email: string;
  homeAccountId: string;
  encryptedTokenCache: string;
};

export async function getMicrosoftAccessToken(
  userId: string
): Promise<string> {
  const db = await pool.connect();

  try {
    await db.query("BEGIN");

    const result = await db.query<MicrosoftAccountRow>(
      `SELECT
        "id",
        "email",
        "homeAccountId",
        "encryptedTokenCache"
      FROM "MicrosoftAccount"
      WHERE "userId" = $1
      FOR UPDATE`,
      [userId]
    );

    const account = result.rows[0];

    if (!account) {
      throw new Error("Outlook account is not connected.");
    }

    const client = createMicrosoftClient();
    const tokenCache = client.getTokenCache();

    tokenCache.deserialize(
      decrypt(account.encryptedTokenCache)
    );

    const microsoftAccount =
      await tokenCache.getAccountByHomeId(
        account.homeAccountId
      );

    if (!microsoftAccount) {
      throw new Error("Please reconnect your Outlook account.");
    }

    const tokenResult = await client.acquireTokenSilent({
      account: microsoftAccount,
      scopes: ["User.Read", "Mail.Send"],
    });

    if (!tokenResult?.accessToken) {
      throw new Error("Unable to obtain Microsoft access token.");
    }

    await db.query(
      `UPDATE "MicrosoftAccount"
       SET "encryptedTokenCache" = $1,
           "updatedAt" = NOW()
       WHERE "id" = $2`,
      [
        encrypt(tokenCache.serialize()),
        account.id,
      ]
    );

    await db.query("COMMIT");

    return tokenResult.accessToken;
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {
    db.release();
  }
}

export type EmailAttachment = {
  name: string;
  contentType: string;
  contentBytes: string;
};

export type SendOutlookEmailInput = {
  userId: string;
  to: string[];
  cc?: string[];
  subject: string;
  body: string;
  attachments?: EmailAttachment[];
};

export class OutlookSendError extends Error {
  constructor(
    message: string,
    public readonly outcome: "FAILED" | "UNKNOWN"
  ) {
    super(message);
    this.name = "OutlookSendError";
  }
}


export async function sendOutlookEmail({
  userId,
  to,
  cc = [],
  subject,
  body,
  attachments = [],
}: SendOutlookEmailInput) {
  let accessToken: string;

  try {
    accessToken = await getMicrosoftAccessToken(userId);
  } catch {
    throw new OutlookSendError(
      "Unable to authenticate with Outlook. Please reconnect your account.",
      "FAILED"
    );
  }

  let response: Response;

  try {
    response = await fetch(
      "https://graph.microsoft.com/v1.0/me/sendMail",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          message: {
            subject,
            body: {
              contentType: "Text",
              content: body,
            },
            toRecipients: to.map((address) => ({
              emailAddress: { address },
            })),
            ccRecipients: cc.map((address) => ({
              emailAddress: { address },
            })),
            attachments: attachments.map((attachment) => ({
              "@odata.type":
                "#microsoft.graph.fileAttachment",
              name: attachment.name,
              contentType: attachment.contentType,
              contentBytes: attachment.contentBytes,
            })),
          },
          saveToSentItems: true,
        }),
        signal: AbortSignal.timeout(30000),
      }
    );
  } catch {
    throw new OutlookSendError(
      "The email submission could not be confirmed. Check Outlook Sent Items before attempting to resend.",
      "UNKNOWN"
    );
  }

  if (response.status !== 202) {
    const outcome =
      response.status >= 500 ||
      response.status === 408 ||
      response.ok
        ? "UNKNOWN"
        : "FAILED";

    throw new OutlookSendError(
      `Microsoft Graph email request returned status ${response.status}.`,
      outcome
    );
  }

  return {
    accepted: true,
  };
}
