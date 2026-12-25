import { createTranslator, DEFAULT_LOCALE, LOCALE_COOKIE, LOCALES } from "@/lib/i18n/core";
import { DEFAULT_THEME, MODE_BACKGROUND, surfaceSet, THEME_COOKIE } from "@/lib/theme/colors";

/**
 * A page that needs no other file. It contains every language and picks the
 * reader's language and theme from the cookies, because it is stored before
 * either is known.
 */
export const offlinePage = (): string => {
  // The materials of app/living-surface.css, as far as one card and one button need them.
  const { c1, c2, c3, ink } = surfaceSet(DEFAULT_THEME.primary);
  const light = (share: string) =>
    `radial-gradient(60rem 40rem at 88% -12%, color-mix(in srgb, ${c2} ${share}, transparent), transparent 70%), radial-gradient(52rem 38rem at -8% 24%, color-mix(in srgb, ${c1} ${share}, transparent), transparent 70%)`;
  const sections = LOCALES.map((locale) => {
    const t = createTranslator(locale);
    return `<section lang="${locale}"><h1>${t("pwa.offlineTitle")}</h1><p>${t("pwa.offlineBody")}</p><button type="button">${t("common.retry")}</button></section>`;
  }).join("\n");
  return `<!doctype html>
<html lang="${DEFAULT_LOCALE}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>InvoSmart</title>
<style>
:root { color-scheme: light; background: ${light("26%")}, ${MODE_BACKGROUND.light}; color: #14182b; }
[data-theme="dark"] { color-scheme: dark; background: ${light("18%")}, ${MODE_BACKGROUND.dark}; color: #f3f4ff; }
body { min-height: 100vh; margin: 0; padding: 24px 16px; box-sizing: border-box; display: grid; place-content: center; font: 16px/1.5 Archivo, Arial, sans-serif; }
section { max-width: 28rem; padding: 28px; border-radius: 28px; background: linear-gradient(180deg, #fff, color-mix(in srgb, ${c3} 7%, #fff)); box-shadow: inset 0 1.5px 0 #fff, 0 0 0 1px rgb(24 44 120 / 0.06), 0 14px 28px -10px rgb(24 44 120 / 0.2), 0 40px 70px -30px rgb(24 44 120 / 0.34); }
[data-theme="dark"] section { background: linear-gradient(180deg, #1c1630, #0b0815); box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.28), inset 0 0 0 1px rgb(255 255 255 / 0.08); }
section:not(:lang(en)) { display: none; }
[lang="id"] section { display: none; }
[lang="id"] section:lang(id) { display: block; }
h1 { margin: 0 0 8px; font-size: 28px; line-height: 1.2; letter-spacing: -0.02em; }
p { margin: 0 0 24px; }
button { min-height: 44px; padding: 0 20px; border: 0; border-radius: 99px; background: linear-gradient(180deg, rgb(255 255 255 / 0.5), transparent 52%), linear-gradient(100deg, ${c1}, ${c2}); box-shadow: inset 0 1.5px 0 rgb(255 255 255 / 0.85), 0 14px 26px -8px ${c2}; color: ${ink}; font: inherit; font-weight: 700; cursor: pointer; }
button:focus-visible { outline: 3px solid currentColor; outline-offset: 3px; }
</style>
</head>
<body>
<main>
${sections}
</main>
<script>
const cookie = (name) => document.cookie.split("; ").find((entry) => entry.startsWith(name + "="))?.slice(name.length + 1);
const language = cookie("${LOCALE_COOKIE}") ?? navigator.language.slice(0, 2);
if (language === "id") document.documentElement.lang = "id";
if (cookie("${THEME_COOKIE}")?.startsWith("dark")) document.documentElement.dataset.theme = "dark";
const reload = () => location.reload();
addEventListener("online", reload);
document.querySelectorAll("button").forEach((button) => button.addEventListener("click", reload));
</script>
</body>
</html>
`;
};
