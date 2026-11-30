//redirects users to microsoft sign in

import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { randomBytes } from "node:crypto";
import { getCurrentUser } from "@/lib/auth";
import { encrypt } from "@/lib/encryption";
import {
  createMicrosoftClient,
  getMicrosoftConfig,
  microsoftCrypto,
  MICROSOFT_SCOPES,
} from "@/lib/microsoft";

export const runtime = "nodejs";

export async function GET() {
  try {
    const user = await getCurrentUser();

    if (!user) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    const config = getMicrosoftConfig();
    const client = createMicrosoftClient();

    const state = randomBytes(32).toString("hex");

    const { verifier, challenge } =
      await microsoftCrypto.generatePkceCodes();

    const cookieStore = await cookies();

    const sessionToken =
      cookieStore.get("ewr_session")?.value;

    if (!sessionToken) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    const oauthData = encrypt(
      JSON.stringify({
        state,
        verifier,
        userId: user.id,
        sessionToken,
        expiresAt: Date.now() + 10 * 60 * 1000,
      })
    );

    cookieStore.set("microsoft_oauth", oauthData, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/api/auth/microsoft/callback",
      maxAge: 600,
    });

    const authUrl = await client.getAuthCodeUrl({
      scopes: MICROSOFT_SCOPES,
      redirectUri: config.redirectUri,
      state,
      codeChallenge: challenge,
      codeChallengeMethod: "S256",
      loginHint: user.email,
      prompt: "select_account",
    });

    return NextResponse.redirect(authUrl);
  } catch {
    return NextResponse.json(
      { error: "Unable to connect to Microsoft" },
      { status: 500 }
    );
  }
}