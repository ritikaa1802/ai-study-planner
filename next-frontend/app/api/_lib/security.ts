import crypto from "node:crypto";
import path from "node:path";
import { NextResponse } from "next/server";

export type UploadValidationResult =
  | { ok: true; ext: string; mimeType: string; buffer: Buffer; safeBaseName: string }
  | { ok: false; status: number; error: string };

const PDF_MAX_BYTES = 20 * 1024 * 1024; // 20 MB
const DOC_MAX_BYTES = 20 * 1024 * 1024; // 20 MB
const IMAGE_MAX_BYTES = 10 * 1024 * 1024; // 10 MB
const VIDEO_MAX_BYTES = 50 * 1024 * 1024; // 50 MB
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024; // 2 MB

const PDF_MAGIC = Buffer.from("%PDF-", "ascii");
const ZIP_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG_MAGIC = Buffer.from([0xff, 0xd8, 0xff]);
const WEBM_MAGIC = Buffer.from([0x1a, 0x45, 0xdf, 0xa3]);

interface AllowedRule {
  extensions: string[];
  mimeTypes: string[];
  maxBytes: number;
  canonicalMime: string;
  checkContent: (buffer: Buffer) => boolean;
}

const isJpeg = (buf: Buffer) => buf.length >= 3 && buf.subarray(0, 3).equals(JPEG_MAGIC);
const isPng = (buf: Buffer) => buf.length >= 8 && buf.subarray(0, 8).equals(PNG_MAGIC);
const isWebp = (buf: Buffer) =>
  buf.length >= 12 &&
  buf.subarray(0, 4).toString("ascii") === "RIFF" &&
  buf.subarray(8, 12).toString("ascii") === "WEBP";
const isPdf = (buf: Buffer) => buf.length >= 5 && buf.subarray(0, 5).equals(PDF_MAGIC);
const isOoxml = (buf: Buffer) =>
  buf.length >= 4 &&
  buf.subarray(0, 4).equals(ZIP_MAGIC) &&
  buf.includes(Buffer.from("[Content_Types].xml", "ascii"));
const isMp4 = (buf: Buffer) => buf.length >= 12 && buf.subarray(4, 8).toString("ascii") === "ftyp";
const isWebm = (buf: Buffer) => buf.length >= 4 && buf.subarray(0, 4).equals(WEBM_MAGIC);
const isSafePlainText = (buf: Buffer) => {
  if (buf.length === 0) return false;
  // Reject null bytes (binary disguised as .txt)
  if (buf.includes(0x00)) return false;
  const sample = buf.subarray(0, 512).toString("utf8").trimStart().toLowerCase();
  if (
    sample.startsWith("<!doctype html") ||
    sample.startsWith("<html") ||
    sample.startsWith("<script") ||
    sample.startsWith("<svg") ||
    sample.startsWith("<?xml")
  ) {
    return false;
  }
  return true;
};

const RESOURCE_RULES: AllowedRule[] = [
  {
    extensions: [".pdf"],
    mimeTypes: ["application/pdf"],
    maxBytes: PDF_MAX_BYTES,
    canonicalMime: "application/pdf",
    checkContent: isPdf,
  },
  {
    extensions: [".docx"],
    mimeTypes: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
    maxBytes: DOC_MAX_BYTES,
    canonicalMime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    checkContent: (buf) => isOoxml(buf) && buf.includes(Buffer.from("word/", "ascii")),
  },
  {
    extensions: [".pptx"],
    mimeTypes: ["application/vnd.openxmlformats-officedocument.presentationml.presentation"],
    maxBytes: DOC_MAX_BYTES,
    canonicalMime: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    checkContent: (buf) => isOoxml(buf) && buf.includes(Buffer.from("ppt/", "ascii")),
  },
  {
    extensions: [".txt"],
    mimeTypes: ["text/plain"],
    maxBytes: DOC_MAX_BYTES,
    canonicalMime: "text/plain",
    checkContent: isSafePlainText,
  },
  {
    extensions: [".jpg", ".jpeg"],
    mimeTypes: ["image/jpeg"],
    maxBytes: IMAGE_MAX_BYTES,
    canonicalMime: "image/jpeg",
    checkContent: isJpeg,
  },
  {
    extensions: [".png"],
    mimeTypes: ["image/png"],
    maxBytes: IMAGE_MAX_BYTES,
    canonicalMime: "image/png",
    checkContent: isPng,
  },
  {
    extensions: [".webp"],
    mimeTypes: ["image/webp"],
    maxBytes: IMAGE_MAX_BYTES,
    canonicalMime: "image/webp",
    checkContent: isWebp,
  },
  {
    extensions: [".mp4"],
    mimeTypes: ["video/mp4"],
    maxBytes: VIDEO_MAX_BYTES,
    canonicalMime: "video/mp4",
    checkContent: isMp4,
  },
  {
    extensions: [".webm"],
    mimeTypes: ["video/webm"],
    maxBytes: VIDEO_MAX_BYTES,
    canonicalMime: "video/webm",
    checkContent: isWebm,
  },
];

const AVATAR_RULES: AllowedRule[] = [
  {
    extensions: [".jpg", ".jpeg"],
    mimeTypes: ["image/jpeg"],
    maxBytes: AVATAR_MAX_BYTES,
    canonicalMime: "image/jpeg",
    checkContent: isJpeg,
  },
  {
    extensions: [".png"],
    mimeTypes: ["image/png"],
    maxBytes: AVATAR_MAX_BYTES,
    canonicalMime: "image/png",
    checkContent: isPng,
  },
  {
    extensions: [".webp"],
    mimeTypes: ["image/webp"],
    maxBytes: AVATAR_MAX_BYTES,
    canonicalMime: "image/webp",
    checkContent: isWebp,
  },
];

export function sanitizeBaseFilename(originalName: string): string {
  // Use basename after normalizing both POSIX and Windows separators to prevent traversal
  const normalized = originalName.replace(/\\/g, "/");
  const base = path.posix.basename(normalized);
  const ext = path.posix.extname(base);
  const rawStem = base.slice(0, base.length - ext.length);
  const cleaned = rawStem
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);

  return cleaned || "file";
}

function normalizeMime(mime: string | undefined): string {
  return (mime || "").split(";")[0].trim().toLowerCase();
}

function getNormalizedExtension(originalName: string): string {
  const normalized = originalName.replace(/\\/g, "/");
  const base = path.posix.basename(normalized);
  return path.posix.extname(base).toLowerCase();
}

export async function validateResourceFile(file: File): Promise<UploadValidationResult> {
  const originalName = file.name || "";
  if (originalName.includes("\0")) {
    return { ok: false, status: 400, error: "Invalid filename." };
  }

  const ext = getNormalizedExtension(originalName);
  const mime = normalizeMime(file.type);

  const rule = RESOURCE_RULES.find((r) => r.extensions.includes(ext));
  if (!rule || !rule.mimeTypes.includes(mime)) {
    return {
      ok: false,
      status: 415,
      error: "Unsupported file type. Allowed: PDF, DOCX, PPTX, TXT, JPG, PNG, WebP, MP4, WebM.",
    };
  }

  if (file.size <= 0) {
    return { ok: false, status: 400, error: "Uploaded file is empty." };
  }

  if (file.size > rule.maxBytes) {
    const limitMb = Math.round(rule.maxBytes / (1024 * 1024));
    return { ok: false, status: 413, error: `File too large. Maximum size for ${ext} files is ${limitMb}MB.` };
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  if (!rule.checkContent(buffer)) {
    return {
      ok: false,
      status: 400,
      error: "File content does not match the declared file type.",
    };
  }

  return {
    ok: true,
    ext,
    mimeType: rule.canonicalMime,
    buffer,
    safeBaseName: sanitizeBaseFilename(originalName),
  };
}

export async function validateAvatarFile(file: File): Promise<UploadValidationResult> {
  const originalName = file.name || "";
  if (originalName.includes("\0")) {
    return { ok: false, status: 400, error: "Invalid filename." };
  }

  const ext = getNormalizedExtension(originalName);
  const mime = normalizeMime(file.type);

  // Match primarily by MIME type; if an extension is present it must also match the allowed image rule.
  const rule = AVATAR_RULES.find((r) => r.mimeTypes.includes(mime));
  if (!rule || (ext && !rule.extensions.includes(ext))) {
    return {
      ok: false,
      status: 415,
      error: "Only JPEG, PNG, and WebP images are allowed.",
    };
  }

  if (file.size <= 0) {
    return { ok: false, status: 400, error: "Uploaded image is empty." };
  }

  if (file.size > AVATAR_MAX_BYTES) {
    return { ok: false, status: 413, error: "Image is too large. Max size is 2MB." };
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  if (!rule.checkContent(buffer)) {
    return {
      ok: false,
      status: 400,
      error: "Image content does not match the declared image format.",
    };
  }

  return {
    ok: true,
    ext: rule.extensions[0],
    mimeType: rule.canonicalMime,
    buffer,
    safeBaseName: sanitizeBaseFilename(originalName),
  };
}

export function verifyBearerSecret(authHeader: string | null, expectedSecret: string): boolean {
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return false;
  }

  const provided = authHeader.slice("Bearer ".length).trim();
  if (!provided) {
    return false;
  }

  const providedHash = crypto.createHash("sha256").update(provided, "utf8").digest();
  const expectedHash = crypto.createHash("sha256").update(expectedSecret, "utf8").digest();
  return crypto.timingSafeEqual(providedHash, expectedHash);
}

export function safeErrorResponse(
  context: string,
  error: unknown,
  status = 500,
  publicMessage = "Internal server error"
): NextResponse {
  const errObj = error as { name?: string; code?: string } | null;
  console.error(`[API Error] ${context}`, {
    name: errObj?.name ?? "UnknownError",
    ...(errObj?.code ? { code: errObj.code } : {}),
  });

  return NextResponse.json({ error: publicMessage }, { status });
}
