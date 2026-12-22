import type { FastifyInstance } from "fastify";
import sharp from "sharp";
import { authenticate, allow } from "./auth.js";
import { ApiError, requireValue } from "./security.js";
import { saveUpload } from "./file-storage.js";
import { photoUrl } from "./state.js";
export async function companyDocumentRoutes(app: FastifyInstance) {
  app.post(
    "/api/manufacturer/documents",
    {
      preHandler: authenticate,
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
    },
    async (req) => {
      allow(req, ["manufacturer"]);
      const file = await req.file({
        limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 0 },
      });
      requireValue(file, "Attach one PDF or image.");
      requireValue(
        ["application/pdf", "image/jpeg", "image/png", "image/webp"].includes(
          file.mimetype,
        ),
        "Use a PDF, JPEG, PNG or WebP file.",
      );
      let bytes = await file.toBuffer();
      let mimeType = "application/pdf";
      if (file.mimetype === "application/pdf") {
        requireValue(
          bytes.subarray(0, 5).toString() === "%PDF-" &&
            bytes.subarray(-1024).includes(Buffer.from("%%EOF")),
          "Upload a valid PDF document.",
        );
      } else {
        try {
          const image = sharp(bytes, { limitInputPixels: 20000000 });
          const metadata = await image.metadata();
          requireValue(
            ["jpeg", "png", "webp"].includes(metadata.format || ""),
            "Use a JPEG, PNG or WebP image.",
          );
          bytes = await image
            .rotate()
            .resize({
              width: 2000,
              height: 2000,
              fit: "inside",
              withoutEnlargement: true,
            })
            .jpeg({ quality: 85 })
            .toBuffer();
        } catch {
          throw new ApiError(400, "The document image cannot be processed.");
        }
        mimeType = "image/jpeg";
      }
      const filename =
        file.filename.replace(/[\/\\\r\n\x00-\x1f]/g, "_").slice(0, 160) ||
        "Supporting document";
      const photo = await saveUpload(req.actor.id, bytes, {
        kind: "document",
        mimeType,
        filename,
      });
      return { photoId: photo.id, url: photoUrl(photo.id), filename, mimeType };
    },
  );
}
