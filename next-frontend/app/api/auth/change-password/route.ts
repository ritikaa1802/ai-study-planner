export const runtime = "nodejs";
import { NextRequest, NextResponse } from "next/server";
import { authController } from "@/server";
import { requireUserId } from "../../_lib/auth";
import { safeErrorResponse } from "../../_lib/security";

export async function POST(req: NextRequest) {
  try {
    const auth = requireUserId(req);
    if (!auth.ok) {
      return auth.response;
    }

    const body = await req.json();
    const result = await authController.changePassword({
      body,
      headers: Object.fromEntries(req.headers.entries()),
      userId: auth.userId,
    });

    return NextResponse.json(result.body, { status: result.status });
  } catch (error) {
    if (error instanceof SyntaxError) {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }
    return safeErrorResponse("POST /api/auth/change-password", error, 500, "Unable to change password right now. Please try again.");
  }
}
