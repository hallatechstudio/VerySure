import sharp from "sharp";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
const asset = (name) =>
  fileURLToPath(new URL(`../assets/${name}`, import.meta.url));
const source = await readFile(asset("logo-mark.svg"));
// Raster exports keep the shared mark compatible with native Image and Expo
// launch icons; the editable SVG remains the source of truth.
await sharp(source).resize(1024, 1024).png().toFile(asset("logo-mark.png"));
const foreground = await sharp(source).resize(600, 600).png().toBuffer();
await sharp({
  create: { width: 1024, height: 1024, channels: 4, background: "#00000000" },
})
  .composite([{ input: foreground, left: 212, top: 212 }])
  .png()
  .toFile(asset("adaptive-icon.png"));
const launcher = await sharp(source).resize(760, 760).png().toBuffer();
await sharp({
  create: { width: 1024, height: 1024, channels: 3, background: "#FAF7F1" },
})
  .composite([{ input: launcher, left: 132, top: 132 }])
  .png()
  .toFile(asset("icon.png"));
await sharp(source).resize(64, 64).png().toFile(asset("favicon.png"));
console.log(
  "Generated primary-red logo mark, launcher icon, adaptive foreground and favicon.",
);
