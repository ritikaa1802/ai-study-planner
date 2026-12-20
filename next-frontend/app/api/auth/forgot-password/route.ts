export const runtime = "nodejs";
import { NextRequest, NextResponse } from "next/server";
import { authController } from "@/server";
import { safeErrorResponse } from "../../_lib/security";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const result = await authController.forgotPassword({
      body,
      headers: Object.fromEntries(req.headers.entries()),
    });

    return NextResponse.json(result.body, { status: result.status });
  } catch (error) {
    if (error instanceof SyntaxError) {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }
    return safeErrorResponse("POST /api/auth/forgot-password", error, 500, "Unable to process request right now. Please try again.");
  }
}
