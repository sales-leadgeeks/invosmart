/**
 * Transactional email body: one list of blocks rendered twice, as HTML for
 * mail clients (tables and inline styles only) and as plain text. Every string
 * is escaped here, so callers pass user data as is.
 */

export type EmailText = string | ReadonlyArray<string | { strong: string }>;

export type EmailBlock =
  | { kind: "text"; text: EmailText; muted?: boolean }
  | { kind: "button"; label: string; url: string; secondary?: boolean }
  | { kind: "code"; code: string }
  | { kind: "note"; label?: string; text: string }
  | { kind: "table"; columns: ReadonlyArray<{ label: string; align?: "left" | "center" | "right" }>; rows: string[][] }
  | { kind: "summary"; rows: ReadonlyArray<{ label: string; value: string; strong?: boolean }> };

export type EmailContent = {
  lang: string;
  /** Inbox preview line. */
  preview: string;
  heading: string;
  blocks: ReadonlyArray<EmailBlock>;
  footer: string;
};

export type RenderedEmail = { html: string; text: string };

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const html = (value: string) => escapeHtml(value).replace(/\r?\n/g, "<br>");

/** Only http(s) links reach an email; anything else is a programming error. */
const safeUrl = (url: string) => {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error(`Unsupported email link protocol: ${parsed.protocol}`);
  }
  return url;
};

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";
const INK = "#1f2937";
const MUTED = "#4b5563";
const RULE = "#e5e7eb";
const PRIMARY = "#4f46e5";

const textHtml = (text: EmailText) =>
  typeof text === "string"
    ? html(text)
    : text.map((part) => (typeof part === "string" ? html(part) : `<strong>${html(part.strong)}</strong>`)).join("");

const textPlain = (text: EmailText) =>
  typeof text === "string" ? text : text.map((part) => (typeof part === "string" ? part : part.strong)).join("");

const blockHtml = (block: EmailBlock): string => {
  switch (block.kind) {
    case "text":
      return `<p style="margin:0 0 16px;font-size:${block.muted ? 13 : 15}px;line-height:1.55;color:${block.muted ? MUTED : INK}">${textHtml(block.text)}</p>`;
    case "button": {
      const colors = block.secondary
        ? `background:#ffffff;color:${INK};border:1px solid ${INK}`
        : `background:${PRIMARY};color:#ffffff;border:1px solid ${PRIMARY}`;
      return `<p style="margin:0 0 12px"><a href="${escapeHtml(safeUrl(block.url))}" style="display:block;${colors};border-radius:6px;padding:12px 20px;font-size:15px;font-weight:600;text-align:center;text-decoration:none">${html(block.label)}</a></p>`;
    }
    case "code":
      return `<p style="margin:0 0 16px;font-family:Menlo,Consolas,monospace;font-size:22px;letter-spacing:4px;color:${INK}">${html(block.code)}</p>`;
    case "note":
      return `<div style="margin:0 0 16px;padding:12px 16px;background:#f3f4f6;border-radius:6px;font-size:14px;line-height:1.5;color:${INK}">${block.label ? `<strong>${html(block.label)}</strong><br>` : ""}${html(block.text)}</div>`;
    case "table": {
      const cell = (tag: "th" | "td", value: string, index: number) =>
        `<${tag} align="${block.columns[index]?.align ?? "left"}" style="padding:8px;border-bottom:1px solid ${RULE};font-size:14px;color:${tag === "th" ? MUTED : INK};font-weight:${tag === "th" ? 600 : 400}">${html(value)}</${tag}>`;
      const head = block.columns.map((column, index) => cell("th", column.label, index)).join("");
      const body = block.rows.map((row) => `<tr>${row.map((value, index) => cell("td", value, index)).join("")}</tr>`).join("");
      return `<table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;border-collapse:collapse"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
    }
    case "summary": {
      const rows = block.rows
        .map(({ label, value, strong }) => {
          const style = `padding:4px 8px;font-size:14px;color:${INK};font-weight:${strong ? 700 : 400}`;
          return `<tr><td align="right" style="${style}">${html(label)}</td><td align="right" width="35%" style="${style}">${html(value)}</td></tr>`;
        })
        .join("");
      return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;border-collapse:collapse">${rows}</table>`;
    }
  }
};

const blockPlain = (block: EmailBlock): string => {
  switch (block.kind) {
    case "text":
      return textPlain(block.text);
    case "button":
      return `${block.label}: ${safeUrl(block.url)}`;
    case "code":
      return block.code;
    case "note":
      return block.label ? `${block.label}: ${block.text}` : block.text;
    case "table":
      return [block.columns.map((column) => column.label), ...block.rows].map((row) => row.join(" | ")).join("\n");
    case "summary":
      return block.rows.map(({ label, value }) => `${label}: ${value}`).join("\n");
  }
};

export const renderEmail = ({ lang, preview, heading, blocks, footer }: EmailContent): RenderedEmail => ({
  html:
    `<!doctype html><html lang="${escapeHtml(lang)}"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1"><title>${html(heading)}</title></head>` +
    `<body style="margin:0;padding:24px 12px;background:#f3f4f6;font-family:${FONT}">` +
    `<div style="display:none;max-height:0;overflow:hidden">${html(preview)}</div>` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:8px">` +
    `<tr><td style="padding:32px 32px 24px"><p style="margin:0 0 20px;font-size:18px;font-weight:700;color:${PRIMARY}">InvoSmart</p>` +
    `<h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:${INK}">${html(heading)}</h1>` +
    `${blocks.map(blockHtml).join("")}</td></tr>` +
    `<tr><td style="padding:16px 32px 24px;border-top:1px solid ${RULE};font-size:12px;line-height:1.5;color:${MUTED}">${html(footer)}</td></tr>` +
    `</table></td></tr></table></body></html>`,
  text: `${[heading, ...blocks.map(blockPlain), "--", footer].join("\n\n")}\n`,
});
