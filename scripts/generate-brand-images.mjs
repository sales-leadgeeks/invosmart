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

const icon = read("app/icon.svg").toString();
// The system cuts these into its own shape, so they fill the whole square.
const fullBleedIcon = icon.replace(/ rx="\d+"/, "");
const sans = dataUri("font/woff2", read("app/fonts/plus-jakarta-sans-latin.woff2"));

const ICONS = [
  ["public/icons/icon-192.png", 192, icon],
  ["public/icons/icon-512.png", 512, icon],
  ["public/icons/icon-maskable-192.png", 192, fullBleedIcon],
  ["public/icons/icon-maskable-512.png", 512, fullBleedIcon],
  ["app/apple-icon.png", 180, fullBleedIcon],
];

const linkPreview = (locale) => {
  const { landing, invoices } = JSON.parse(read(`lib/i18n/locales/${locale}.json`));
  const { example } = landing;
  const event = (name, date, paid) =>
    `<li${paid ? ' class="paid"' : ""}><i></i><span>${invoices.timeline[name]}</span><time>${date}</time></li>`;
  return `<!doctype html><html lang="${locale}"><style>
    @font-face { font-family: Jakarta; src: url(${sans}); font-weight: 200 800; }
    * { box-sizing: border-box; margin: 0; }
    body { width: 1200px; height: 630px; padding: 64px; background: #0e1016; color: #f3f4f6;
      font: 500 24px/1.4 Jakarta; letter-spacing: -0.01em; display: grid; grid-template-columns: 1fr 400px; gap: 56px; align-items: center; }
    .name { display: flex; align-items: center; gap: 16px; font-size: 30px; font-weight: 650; }
    .name img { width: 52px; }
    h1 { margin-top: 56px; font-size: 68px; line-height: 1.04; letter-spacing: -0.035em; font-weight: 650; text-wrap: balance; }
    .card { background: #181b22; border: 1px solid #343a47; border-radius: 20px; }
    .card > * { padding: 28px; }
    .card > * + * { border-top: 1px solid #343a47; }
    .muted, time { color: #a4abb8; }
    .total { font-size: 40px; font-weight: 650; letter-spacing: -0.02em; }
    ul { list-style: none; padding: 28px; display: grid; gap: 18px; }
    li { display: flex; align-items: center; gap: 16px; }
    li i { width: 11px; height: 11px; border-radius: 50%; background: #a4abb8; }
    li time { margin-left: auto; }
    .paid { color: #4ade80; } .paid i { background: #4ade80; }
  </style><body>
    <div><div class="name"><img src="${dataUri("image/svg+xml", icon)}">InvoSmart</div><h1>${landing.title}</h1></div>
    <div class="card">
      <div><div class="muted">${example.issuer} · ${example.badge}</div><div class="total">Rp 3.862.800</div></div>
      <ul>${event("EMAILED", example.sentOn)}${event("REMINDED", example.remindedOn)}${event("PAID", example.paidOn, true)}</ul>
    </div>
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
