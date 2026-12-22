import { randomUUID } from "node:crypto";
import { mkdir, writeFile, readFile, unlink } from "node:fs/promises";
import path from "node:path";
import { v2 as cloudinary } from "cloudinary";
import { config, uploadDir } from "./config.js";
import { ApiError } from "./security.js";
import { db } from "./db.js";

cloudinary.config({
  cloud_name: config.CLOUDINARY_CLOUD_NAME,
  api_key: config.CLOUDINARY_API_KEY,
  api_secret: config.CLOUDINARY_API_SECRET,
  secure: true,
});
export async function saveUpload(
  userId: string,
  buffer: Buffer,
  options: { kind?: string; mimeType?: string; filename?: string } = {},
) {
  const kind = options.kind || "image";
  const mimeType = options.mimeType || "image/jpeg";
  const extension = mimeType === "application/pdf" ? "pdf" : "jpg";
  let storageKey = `${randomUUID()}.${extension}`;
  let cloudId: string | undefined;
  if (config.PHOTO_STORAGE === "cloudinary") {
    const publicId = `verysure/${kind === "document" ? "documents" : "images"}/${storageKey}`;
    try {
      const uploaded = await new Promise<{ public_id: string }>(
        (resolve, reject) => {
          const stream = cloudinary.uploader.upload_stream(
            {
              public_id: publicId,
              resource_type: "raw",
              type: "authenticated",
              overwrite: false,
              timeout: 20000,
            },
            (error, result) =>
              error || !result
                ? reject(error || new Error("Upload failed"))
                : resolve(result),
          );
          stream.on("error", reject);
          stream.end(buffer);
        },
      );
      cloudId = uploaded.public_id;
      storageKey = `cloudinary:${cloudId}`;
    } catch {
      throw new ApiError(
        502,
        "The file could not be uploaded. Please try again.",
      );
    }
  } else if (config.PHOTO_STORAGE === "local") {
    await mkdir(uploadDir, { recursive: true });
    await writeFile(path.join(uploadDir, storageKey), buffer, { flag: "wx" });
  }
  try {
    return await db.photo.create({
      data: {
        userId,
        storageKey,
        kind,
        mimeType,
        filename: options.filename,
        ...(config.PHOTO_STORAGE === "database"
          ? { data: new Uint8Array(buffer) }
          : {}),
      },
    });
  } catch (error) {
    if (cloudId)
      await cloudinary.uploader
        .destroy(cloudId, { resource_type: "raw", type: "authenticated" })
        .catch(() => {});
    else if (config.PHOTO_STORAGE === "local")
      await unlink(path.join(uploadDir, storageKey)).catch(() => {});
    throw error;
  }
}
export async function readUpload(photo: {
  data: Uint8Array | null;
  storageKey: string;
}) {
  if (photo.data) return Buffer.from(photo.data);
  if (!photo.storageKey.startsWith("cloudinary:"))
    return readFile(path.join(uploadDir, photo.storageKey));
  const link = cloudinary.utils.private_download_url(
    photo.storageKey.slice("cloudinary:".length),
    "",
    {
      resource_type: "raw",
      type: "authenticated",
      expires_at: Math.floor(Date.now() / 1000) + 60,
    },
  );
  try {
    const response = await fetch(link, { signal: AbortSignal.timeout(20000) });
    if (!response.ok) throw new Error("Download failed");
    const data = Buffer.from(await response.arrayBuffer());
    if (data.length > 10 * 1024 * 1024) throw new Error("File too large");
    return data;
  } catch {
    throw new ApiError(
      502,
      "The file is temporarily unavailable. Please try again.",
    );
  }
}
