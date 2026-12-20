export const runtime = "nodejs";
import { NextRequest, NextResponse } from "next/server";
import path from "node:path";
import { mkdir, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { resourceController } from "@/server";
import { requireUserId } from "../_lib/auth";
import { safeErrorResponse, validateResourceFile } from "../_lib/security";

export async function GET(req: NextRequest) {
  try {
    const auth = requireUserId(req);
    if (!auth.ok) {
      return auth.response;
    }

    const result = await resourceController.getResources({
      headers: Object.fromEntries(req.headers.entries()),
      userId: auth.userId,
    });

    return NextResponse.json(result.body, { status: result.status });
  } catch (error) {
    return safeErrorResponse("GET /api/resources", error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = requireUserId(req);
    if (!auth.ok) {
      return auth.response;
    }

    const contentType = req.headers.get("content-type") || "";
    let title = "";
    let url = "";
    let description = "";
    let studyCircleId = "";
    let fileInfo: { filename: string; mimetype?: string } | undefined;

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      title = String(formData.get("title") ?? "").trim();
      url = String(formData.get("url") ?? "").trim();
      description = String(formData.get("description") ?? "").trim();
      studyCircleId = String(formData.get("studyCircleId") ?? "").trim();

      const file = formData.get("file");
      if (file instanceof File) {
        const validation = await validateResourceFile(file);
        if (!validation.ok) {
          return NextResponse.json({ error: validation.error }, { status: validation.status });
        }

        const filename = `${Date.now()}-${randomUUID()}-${validation.safeBaseName}${validation.ext}`;
        const uploadsDir = path.resolve(process.cwd(), "public", "uploads");
        const targetPath = path.resolve(uploadsDir, filename);

        if (!targetPath.startsWith(`${uploadsDir}${path.sep}`)) {
          return NextResponse.json({ error: "Invalid file path." }, { status: 400 });
        }

        await mkdir(uploadsDir, { recursive: true });
        await writeFile(targetPath, validation.buffer);
        fileInfo = { filename, mimetype: validation.mimeType };
      }
    } else {
      // Handle application/json
      const body = await req.json();
      title = String(body.title ?? "").trim();
      url = String(body.url ?? "").trim();
      description = String(body.description ?? "").trim();
      studyCircleId = String(body.studyCircleId ?? "").trim();
    }

    const result = await resourceController.createResource({
      body: {
        title,
        url: url || null,
        description: description || null,
        studyCircleId: studyCircleId || null,
      },
      file: fileInfo,
      headers: Object.fromEntries(req.headers.entries()),
      userId: auth.userId,
    });

    return NextResponse.json(result.body, { status: result.status });
  } catch (error) {
    return safeErrorResponse("POST /api/resources", error);
  }
}
