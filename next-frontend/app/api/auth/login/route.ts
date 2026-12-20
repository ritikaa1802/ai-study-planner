export const runtime = "nodejs";
import { NextRequest, NextResponse } from "next/server";
import { safeErrorResponse } from "../../_lib/security";

export async function POST(req: NextRequest) {
  try {
    const { authController } = await import("@/server");
    const body = await req.json();
    const result = await authController.login({
      body,
      headers: Object.fromEntries(req.headers.entries()),
    });

    return NextResponse.json(result.body, { status: result.status });
  } catch (error) {
    if (error instanceof SyntaxError) {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }
    return safeErrorResponse("POST /api/auth/login", error, 500, "Unable to sign in right now. Please try again.");
  }
}
