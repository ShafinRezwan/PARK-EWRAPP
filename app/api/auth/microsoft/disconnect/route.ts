// Remove the Outlook account association
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { pool } from "@/lib/db";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentUser();

    if (!user) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    const redirectUri =
      process.env.MICROSOFT_REDIRECT_URI;

    const origin = request.headers.get("origin");

    if (
      !redirectUri ||
      origin !== new URL(redirectUri).origin
    ) {
      return NextResponse.json(
        { error: "Invalid request origin" },
        { status: 403 }
      );
    }

    await pool.query(
      `DELETE FROM "MicrosoftAccount"
       WHERE "userId" = $1`,
      [user.id]
    );

    return NextResponse.json({
      success: true,
      connected: false,
    });
  } catch {
    return NextResponse.json(
      { error: "Unable to disconnect Outlook" },
      { status: 500 }
    );
  }
}