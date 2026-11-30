// Check whether the employee has connected Outlook

import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { pool } from "@/lib/db";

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

    const result = await pool.query(
      `SELECT "email", "createdAt", "updatedAt"
       FROM "MicrosoftAccount"
       WHERE "userId" = $1
       LIMIT 1`,
      [user.id]
    );

    const account = result.rows[0];

    return NextResponse.json(
      {
        connected: Boolean(account),
        email: account?.email ?? null,
        connectedAt: account?.createdAt ?? null,
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
  console.error("OUTLOOK STATUS ERROR:", error);

  return NextResponse.json(
    { error: "Unable to retrieve Outlook status" },
    { status: 500 }
  );
}
}