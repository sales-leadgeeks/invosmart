import zlib from "node:zlib";

// Characters pdf-lib's standard fonts encode outside Latin-1 (WinAnsi 0x80-0x9f).
const WIN_ANSI_EXTRAS: Record<number, string> = { 0x80: "€", 0x85: "…", 0x96: "–", 0x97: "—" };

/** Decompressed drawing operators of every page of a pdf-lib document. */
export function pdfContent(bytes: Uint8Array): string[] {
  const buffer = Buffer.from(bytes);
  const streams: string[] = [];
  let position = 0;
  for (;;) {
    const start = buffer.indexOf("stream", position);
    const end = start === -1 ? -1 : buffer.indexOf("endstream", start);
    if (end === -1) break;
    let from = start + "stream".length;
    if (buffer[from] === 13) from += 1;
    if (buffer[from] === 10) from += 1;
    try {
      streams.push(zlib.inflateSync(buffer.subarray(from, end)).toString("latin1"));
    } catch {
      // Not a Flate stream (fonts, images).
    }
    position = end + "endstream".length;
  }
  return streams;
}

/** Text drawn on every page, one drawText call per line. */
export function extractPdfText(bytes: Uint8Array): string {
  const lines = pdfContent(bytes).flatMap((content) =>
    [...content.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)].map(([, hex]) =>
      Array.from(Buffer.from(hex, "hex"), (code) => WIN_ANSI_EXTRAS[code] ?? String.fromCharCode(code)).join(""),
    ),
  );
  return lines.join("\n").replace(/\u00a0/g, " ");
}
