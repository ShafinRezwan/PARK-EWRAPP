// Complete authentication and link Outlook to the existing EWR account

import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { randomUUID } from "node:crypto";
import { getCurrentUser } from "@/lib/auth";
import { pool } from "@/lib/db";
import { encrypt, decrypt } from "@/lib/encryption";
import {
  createMicrosoftClient,
  getMicrosoftConfig,
  MICROSOFT_SCOPES,
} from "@/lib/microsoft";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const cookieStore = await cookies();

  const oauthCookie =
    cookieStore.get("microsoft_oauth")?.value;

  cookieStore.set("microsoft_oauth", "", {
    path: "/api/auth/microsoft/callback",
    maxAge: 0,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
  });

  try {
    const user = await getCurrentUser();

    if (!user || !oauthCookie) {
      return NextResponse.json(
        { error: "Invalid authentication session" },
        { status: 401 }
      );
    }

    const config = getMicrosoftConfig();

    const oauthData = JSON.parse(
      decrypt(oauthCookie)
    );

    const code =
      request.nextUrl.searchParams.get("code");

    const state =
      request.nextUrl.searchParams.get("state");

    const sessionToken =
      cookieStore.get("ewr_session")?.value;

    if (
      !code ||
      !state ||
      state !== oauthData.state ||
      oauthData.userId !== user.id ||
      oauthData.sessionToken !== sessionToken ||
      Date.now() > oauthData.expiresAt
    ) {
      return NextResponse.json(
        { error: "Invalid or expired OAuth request" },
        { status: 400 }
      );
    }

    const client = createMicrosoftClient();

    const result = await client.acquireTokenByCode({
      code,
      scopes: MICROSOFT_SCOPES,
      redirectUri: config.redirectUri,
      codeVerifier: oauthData.verifier,
    });

    if (!result?.account) {
      throw new Error("Microsoft account not found");
    }

    const account = result.account;

    if (
      account.tenantId.toLowerCase() !==
      config.tenantId.toLowerCase()
    ) {
      return NextResponse.json(
        { error: "Invalid Microsoft organization" },
        { status: 403 }
      );
    }

    const microsoftEmail = account.username
      .trim()
      .toLowerCase();

    const ewrEmail = user.email
      .trim()
      .toLowerCase();

    if (microsoftEmail !== ewrEmail) {
      return NextResponse.json(
        {
          error:
            "Your Microsoft account must match your EWR email address",
        },
        { status: 403 }
      );
    }

    const tokenCache =
      client.getTokenCache().serialize();

    await pool.query(
      `INSERT INTO "MicrosoftAccount" (
        "id",
        "userId",
        "microsoftObjectId",
        "tenantId",
        "email",
        "homeAccountId",
        "encryptedTokenCache",
        "createdAt",
        "updatedAt"
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), NOW())
      ON CONFLICT ("userId")
      DO UPDATE SET
        "microsoftObjectId" = EXCLUDED."microsoftObjectId",
        "tenantId" = EXCLUDED."tenantId",
        "email" = EXCLUDED."email",
        "homeAccountId" = EXCLUDED."homeAccountId",
        "encryptedTokenCache" = EXCLUDED."encryptedTokenCache",
        "updatedAt" = NOW()`,
      [
        randomUUID(),
        user.id,
        account.localAccountId,
        account.tenantId,
        microsoftEmail,
        account.homeAccountId,
        encrypt(tokenCache),
      ]
    );

    return NextResponse.redirect(
     new URL(
  "/dashboard?outlook=connected",
  config.redirectUri
));
  } catch (error) {
  const err = error as Error & {
    errorCode?: string;
    subError?: string;
    code?: string;
  };

  console.error("MICROSOFT CALLBACK ERROR:", {
    name: err.name,
    message: err.message,
    errorCode: err.errorCode,
    subError: err.subError,
    code: err.code,
  });

  return NextResponse.json(
    { error: "Microsoft account connection failed" },
    { status: 500 }
  );
}
}