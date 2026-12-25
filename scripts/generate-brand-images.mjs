#!/usr/bin/env node
// Draws the PNG icons and the link preview images from app/icon.svg, the fonts
// in app/fonts and the landing page texts. Run it after changing one of them
// and commit the result:
//
//   node scripts/generate-brand-images.mjs
//
// Needs the Playwright Chromium (`npx playwright install chromium`).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "@playwright/test";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(resolve(root, path));
const dataUri = (type, content) => `data:${type};base64,${Buffer.from(content).toString("base64")}`;

// Fills the whole square, and stays inside the circle that some systems cut out of it.
const icon = read("app/icon.svg").toString();
const sans = dataUri("font/woff2", read("app/fonts/archivo-latin.woff2"));
const narrow = dataUri("font/woff2", read("app/fonts/archivo-narrow-latin.woff2"));

const ICONS = [
  ["public/icons/icon-192.png", 192, icon],
  ["public/icons/icon-512.png", 512, icon],
  ["public/icons/icon-maskable-192.png", 192, icon],
  ["public/icons/icon-maskable-512.png", 512, icon],
  ["app/apple-icon.png", 180, icon],
];

const linkPreview = (locale) => {
  const { landing, invoices } = JSON.parse(read(`lib/i18n/locales/${locale}.json`));
  const { example } = landing;
  const line = (name, date, paid) =>
    `<li${paid ? ' class="paid"' : ""}><i></i><span>${invoices.timeline[name]}</span><time>${date}</time></li>`;
  return `<!doctype html><html lang="${locale}"><style>
    @font-face { font-family: Archivo; src: url(${sans}); font-weight: 400 700; }
    @font-face { font-family: "Archivo Narrow Cut"; src: url(${narrow}); font-weight: 700; }
    * { box-sizing: border-box; margin: 0; }
    body { width: 1200px; height: 630px; padding: 64px 150px 0 64px; background: linear-gradient(to right, #fff 1070px, #1b45ae 1070px 1071px, #fbdfe4 1071px 1135px, #1b45ae 1135px 1136px, #fbeeb4 1136px);
      color: #14182b; font: 500 24px/1.4 Archivo; }
    .name { display: flex; align-items: center; gap: 14px; font-size: 30px; font-weight: 700; }
    .name img { width: 48px; }
    h1 { margin-top: 44px; font: 700 84px/1 "Archivo Narrow Cut"; letter-spacing: -0.025em; text-wrap: balance; }
    ul { display: flex; gap: 40px; margin-top: 52px; padding: 18px 0 0; border-top: 3px solid #1b45ae; list-style: none; font-variant-numeric: tabular-nums; }
    li { display: flex; align-items: center; gap: 12px; }
    li i { width: 18px; height: 18px; border: 2.5px solid #1b45ae; }
    time { color: #1b45ae; }
    li:last-child { margin-left: auto; }
    .paid, .paid time { color: #0b5f3f; } .paid i { border-color: #0b5f3f; background: #0b5f3f; }
  </style><body>
    <div class="name"><img src="${dataUri("image/svg+xml", icon)}">InvoSmart</div><h1>${landing.title}</h1>
    <ul>${line("EMAILED", example.sentOn)}${line("REMINDED", example.remindedOn)}${line("PAID", example.paidOn, true)}<li><time>${example.badge}</time></li></ul>
  </body></html>`;
};

const browser = await chromium.launch();
const page = await browser.newPage();

const draw = async (path, width, height, html) => {
  await page.setViewportSize({ width, height });
  await page.setContent(html);
  await page.evaluate(() => document.fonts.ready);
  const target = resolve(root, path);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, await page.screenshot({ omitBackground: true }));
  console.log(`${path} ${width}x${height}`);
};

for (const [path, size, svg] of ICONS) {
  await draw(path, size, size, `<style>body{margin:0}img{display:block;width:${size}px}</style><img src="${dataUri("image/svg+xml", svg)}">`);
}
for (const locale of ["en", "id"]) await draw(`public/og/${locale}.png`, 1200, 630, linkPreview(locale));
await browser.close();
