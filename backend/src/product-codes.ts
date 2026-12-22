import type { FastifyInstance } from "fastify";
import sharp from "sharp";
import bwipjs from "bwip-js";
import { createRequire } from "node:module";
const {
  BinaryBitmap,
  HybridBinarizer,
  RGBLuminanceSource,
  QRCodeReader,
  MultiFormatOneDReader,
  DataMatrixReader,
  DecodeHintType,
  BarcodeFormat,
} = createRequire(import.meta.url)(
  "@zxing/library",
) as typeof import("@zxing/library");
import { z } from "zod";
import { authenticate, allow } from "./auth.js";
import { db } from "./db.js";
import { requireValue, ApiError } from "./security.js";
import { qrValue } from "./validation.js";

export const codeFormat = z.enum([
  "qrcode",
  "code128",
  "ean13",
  "ean8",
  "upca",
  "upce",
  "code39",
  "datamatrix",
]);
export const registeredCode = z
  .object({
    value: qrValue,
    type: z.enum(["qr", "barcode"]),
    format: codeFormat,
    reference: z
      .object({
        source: z.enum(["image", "values", "generated"]).optional(),
        filename: z.string().max(200).optional(),
        label: z.string().max(200).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
export function validateSymbol(value: string, type: string, format: string) {
  requireValue(
    (type === "qr") === (format === "qrcode"),
    "Choose a matching QR or barcode format.",
  );
  if (["ean13", "ean8", "upca"].includes(format)) {
    const length = format === "ean13" ? 13 : format === "ean8" ? 8 : 12;
    requireValue(
      new RegExp(`^[0-9]{${length}}$`).test(value),
      `Use the full ${length}-digit printed barcode value, including its check digit.`,
    );
    let sum = 0;
    for (
      let i = value.length - 2, weight = 3;
      i >= 0;
      i--, weight = weight === 3 ? 1 : 3
    )
      sum += Number(value[i]) * weight;
    requireValue(
      (10 - (sum % 10)) % 10 === Number(value.at(-1)),
      "The barcode check digit is invalid.",
    );
  }
  if (format === "upce")
    requireValue(
      /^[01][0-9]{7}$/.test(value),
      "Use the full 8-digit UPC-E value.",
    );
  if (format === "code128")
    requireValue(
      /^[\x20-\x7e]{1,120}$/.test(value),
      "Code 128 values must contain 1–120 printable ASCII characters.",
    );
  if (format === "code39")
    requireValue(
      /^[0-9A-Z .$/+%\-]{1,80}$/.test(value),
      "Use uppercase letters, digits and supported Code 39 punctuation.",
    );
}
export async function renderSymbol(value: string, format: string) {
  try {
    return await bwipjs.toBuffer({
      bcid: format,
      text: value,
      scale: 3,
      height: 15,
      includetext: format !== "qrcode" && format !== "datamatrix",
      padding: 10,
      backgroundcolor: "FFFFFF",
    });
  } catch {
    throw new ApiError(
      400,
      "This value cannot be rendered in the selected barcode format.",
    );
  }
}
export async function productCodeRoutes(app: FastifyInstance) {
  app.post(
    "/api/manufacturer/code-images",
    {
      preHandler: authenticate,
      config: { rateLimit: { max: 300, timeWindow: "1 minute" } },
    },
    async (req) => {
      allow(req, ["manufacturer"]);
      requireValue(
        await db.manufacturer.findFirst({
          where: { id: req.actor.id, status: "approved" },
        }),
        "Company approval is required.",
        403,
      );
      const file = await req.file();
      requireValue(
        file &&
          ["image/png", "image/jpeg", "image/webp"].includes(file.mimetype),
        "Choose a PNG, JPEG or WebP code image.",
      );
      const bytes = await file.toBuffer();
      let pixels;
      try {
        pixels = await sharp(bytes, { limitInputPixels: 16000000 })
          .rotate()
          .resize({
            width: 2400,
            height: 2400,
            fit: "inside",
            withoutEnlargement: true,
          })
          .flatten({ background: "white" })
          .greyscale()
          .raw()
          .toBuffer({ resolveWithObject: true });
      } catch {
        throw new ApiError(400, "This image could not be processed.");
      }
      const hints = new Map();
      hints.set(DecodeHintType.TRY_HARDER, true);
      hints.set(DecodeHintType.POSSIBLE_FORMATS, [
        BarcodeFormat.QR_CODE,
        BarcodeFormat.CODE_128,
        BarcodeFormat.EAN_13,
        BarcodeFormat.EAN_8,
        BarcodeFormat.UPC_A,
        BarcodeFormat.UPC_E,
        BarcodeFormat.CODE_39,
        BarcodeFormat.DATA_MATRIX,
      ]);
      const bitmap = new BinaryBitmap(
        new HybridBinarizer(
          new RGBLuminanceSource(
            new Uint8ClampedArray(pixels.data),
            pixels.info.width,
            pixels.info.height,
          ),
        ),
      );
      let decoded;
      for (const reader of [
        new QRCodeReader(),
        new MultiFormatOneDReader(hints),
        new DataMatrixReader(),
      ]) {
        try {
          decoded = reader.decode(bitmap, hints);
          break;
        } catch {
          /* Try the next supported format. */
        }
      }
      requireValue(
        decoded,
        "No readable QR code or supported barcode found. Use one clear symbol per image.",
      );
      const formats: Record<number, string> = {
        [BarcodeFormat.QR_CODE]: "qrcode",
        [BarcodeFormat.CODE_128]: "code128",
        [BarcodeFormat.EAN_13]: "ean13",
        [BarcodeFormat.EAN_8]: "ean8",
        [BarcodeFormat.UPC_A]: "upca",
        [BarcodeFormat.UPC_E]: "upce",
        [BarcodeFormat.CODE_39]: "code39",
        [BarcodeFormat.DATA_MATRIX]: "datamatrix",
      };
      const format = codeFormat.parse(formats[decoded.getBarcodeFormat()]);
      const value = qrValue.parse(decoded.getText());
      const type = format === "qrcode" ? "qr" : "barcode";
      validateSymbol(value, type, format);
      // Keep the decoded identifier and provenance; do not save the source image.
      return {
        value,
        type,
        format,
        reference: { source: "image", filename: file.filename.slice(0, 200) },
      };
    },
  );
  app.get(
    "/api/manufacturer/code-render",
    { preHandler: authenticate },
    async (req) => {
      allow(req, ["manufacturer", "admin", "monitor"]);
      const { value } = z.object({ value: qrValue }).parse(req.query);
      const code = await db.productCode.findUnique({
        where: { value },
        include: { batch: { include: { product: true } } },
      });
      requireValue(code, "Code not found.", 404);
      requireValue(
        req.actor.role === "admin" ||
          (req.actor.role === "manufacturer"
            ? code.batch.product.manufacturerId === req.actor.id
            : code.batch.agency === req.actor.organization),
        "Code not found.",
        404,
      );
      const image = await renderSymbol(code.value, code.format);
      return {
        dataUrl: `data:image/png;base64,${image.toString("base64")}`,
        format: code.format,
      };
    },
  );
}

export async function canonicalCodeValue(
  client: Pick<typeof db, "productCode">,
  raw: string,
): Promise<string | undefined> {
  const exact = await client.productCode.findUnique({
    where: { value: raw },
    select: { value: true },
  });
  if (exact) return exact.value;
  if (/^VS-[A-Z0-9-]+$/i.test(raw.trim())) {
    const legacy = await client.productCode.findUnique({
      where: { value: raw.trim().toUpperCase() },
      select: { value: true },
    });
    if (legacy) return legacy.value;
  }
  const equivalent = /^[0-9]{12}$/.test(raw)
    ? `0${raw}`
    : /^0[0-9]{12}$/.test(raw)
      ? raw.slice(1)
      : undefined;
  if (equivalent)
    return (
      await client.productCode.findFirst({
        where: {
          value: equivalent,
          type: "barcode",
          format: { in: ["upca", "ean13"] },
        },
        select: { value: true },
      })
    )?.value;
  return undefined;
}

export function retailEquivalent(value: string): string | undefined {
  return /^[0-9]{12}$/.test(value)
    ? `0${value}`
    : /^0[0-9]{12}$/.test(value)
      ? value.slice(1)
      : undefined;
}
