import { createTranslator, DEFAULT_LOCALE, LOCALE_COOKIE, LOCALES } from "@/lib/i18n/core";
import { DEFAULT_THEME, MODE_BACKGROUND, THEME_COOKIE } from "@/lib/theme/colors";

/**
 * A page that needs no other file. It contains every language and picks the
 * reader's language and theme from the cookies, because it is stored before
 * either is known.
 */
export const offlinePage = (): string => {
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
:root { color-scheme: light; background: ${MODE_BACKGROUND.light}; color: #14182b; }
[data-theme="dark"] { color-scheme: dark; background: ${MODE_BACKGROUND.dark}; color: #f1f3fb; }
body { min-height: 100vh; margin: 0; padding: 24px 8vw; box-sizing: border-box; display: grid; place-content: center start; font: 16px/1.5 Archivo, Arial, sans-serif; }
section { max-width: 28rem; }
section:not(:lang(en)) { display: none; }
[lang="id"] section { display: none; }
[lang="id"] section:lang(id) { display: block; }
h1 { margin: 0 0 8px; font-size: 28px; line-height: 1.2; letter-spacing: -0.02em; }
p { margin: 0 0 24px; }
button { min-height: 44px; padding: 0 20px; border: 0; border-radius: 2px; background: ${DEFAULT_THEME.primary}; color: #fff; font: inherit; font-weight: 600; cursor: pointer; }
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
