// Renders the PNG icons the web app manifest and iOS need from app/icon.svg.
// Run after changing the mark: node scripts/icons.mjs
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";

const root = path.resolve(import.meta.dirname, "..");
const svg = readFileSync(path.join(root, "app/icon.svg"), "utf8");
const mark = svg.slice(svg.indexOf("<g "), svg.lastIndexOf("</svg>"));
const ground = "#e6ebee";

// full-bleed tile: the platform cuts its own shape, so the mark sits inside the safe zone
const fullBleed = (s) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="${ground}"/><g transform="translate(50 50) scale(${s}) translate(-50 -50)">${mark}</g></svg>`;

const out = [
  ["public/icon-192.png", svg, 192],
  ["public/icon-512.png", svg, 512],
  ["public/icon-maskable-512.png", fullBleed(0.74), 512],
  ["app/apple-icon.png", fullBleed(0.86), 180],
];
for (const [file, source, size] of out) {
  const png = await sharp(Buffer.from(source), { density: 600 }).resize(size, size).png({ compressionLevel: 9 }).toBuffer();
  writeFileSync(path.join(root, file), png);
  console.log(`${file}  ${size}x${size}  ${png.length} bytes`);
}
