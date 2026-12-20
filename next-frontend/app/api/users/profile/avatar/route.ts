export const runtime = "nodejs";
import { NextRequest, NextResponse } from "next/server";
import { userController } from "@/server";
import { requireUserId } from "../../../_lib/auth";
import { safeErrorResponse, validateAvatarFile } from "../../../_lib/security";

export async function POST(req: NextRequest) {
  try {
    const auth = requireUserId(req);
    if (!auth.ok) {
      return auth.response;
    }

    const formData = await req.formData();
    const file = formData.get("photo");

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Please upload an image file" }, { status: 400 });
    }

    const validation = await validateAvatarFile(file);
    if (!validation.ok) {
      return NextResponse.json({ error: validation.error }, { status: validation.status });
    }

    const base64 = validation.buffer.toString("base64");
    const avatarDataUrl = `data:${validation.mimeType};base64,${base64}`;

    const result = await userController.updateProfile({
      headers: Object.fromEntries(req.headers.entries()),
      userId: auth.userId,
      body: { avatar: avatarDataUrl },
    });

    return NextResponse.json(result.body, { status: result.status });
  } catch (error) {
    return safeErrorResponse("POST /api/users/profile/avatar", error);
  }
}
