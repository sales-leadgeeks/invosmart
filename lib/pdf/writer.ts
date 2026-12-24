import { degrees, PDFDocument, rgb, StandardFonts, type PDFFont, type PDFImage, type PDFPage, type RGB } from "pdf-lib";

export type FontChoice = "sans" | "serif" | "mono";

const FONTS: Record<FontChoice, [StandardFonts, StandardFonts]> = {
  sans: [StandardFonts.Helvetica, StandardFonts.HelveticaBold],
  serif: [StandardFonts.TimesRoman, StandardFonts.TimesRomanBold],
  mono: [StandardFonts.Courier, StandardFonts.CourierBold],
};

export const PAGE = { width: 595, height: 842, margin: 48 };
export const INK = rgb(0.12, 0.14, 0.2);
export const MUTED = rgb(0.36, 0.4, 0.48);
export const RULE = rgb(0.84, 0.87, 0.91);

export const hexColor = (hex: string): RGB => {
  const value = Number.parseInt(hex.replace("#", ""), 16);
  return rgb(((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255);
};

const MAX_PNG_PIXELS = 10_000_000;

/** Width times height, from the header chunk every PNG starts with. */
const pngPixels = (bytes: Uint8Array): number => {
  if (bytes.length < 24) return Infinity;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return view.getUint32(16) * view.getUint32(20);
};

type TextOptions = { size?: number; bold?: boolean; color?: RGB; align?: "left" | "right" };

/**
 * Flows text down A4 pages. The built-in PDF fonts cover Latin text only, so a
 * character they lack is replaced instead of failing the whole document.
 */
export class PdfWriter {
  private pages: PDFPage[] = [];
  private encodable = new Map<string, string>();
  y = 0;

  private constructor(
    readonly document: PDFDocument,
    private readonly regular: PDFFont,
    private readonly bold: PDFFont,
    private readonly onNewPage: ((writer: PdfWriter) => void) | undefined,
  ) {}

  static async create(options: { font?: FontChoice; title: string; author: string; lang: string; onNewPage?: (writer: PdfWriter) => void }) {
    const document = await PDFDocument.create();
    document.setTitle(options.title);
    document.setAuthor(options.author);
    document.setCreator("InvoSmart");
    document.setLanguage(options.lang);
    const [regular, bold] = FONTS[options.font ?? "sans"];
    const writer = new PdfWriter(document, await document.embedFont(regular), await document.embedFont(bold), options.onNewPage);
    writer.addPage(false);
    return writer;
  }

  get page(): PDFPage {
    return this.pages[this.pages.length - 1];
  }

  addPage(announce = true) {
    this.pages.push(this.document.addPage([PAGE.width, PAGE.height]));
    this.y = PAGE.height - PAGE.margin;
    if (announce) this.onNewPage?.(this);
  }

  /** Starts a new page unless `height` still fits above the footer. */
  ensure(height: number) {
    if (this.y - height < PAGE.margin + 24) this.addPage();
  }

  private printable(text: string): string {
    return Array.from(text.normalize("NFC"), (char) => {
      const known = this.encodable.get(char);
      if (known !== undefined) return known;
      let result = "?";
      for (const candidate of [char, char.normalize("NFKD").replace(/[\u0300-\u036f]/g, "")]) {
        try {
          this.regular.encodeText(candidate);
          result = candidate;
          break;
        } catch {
          // Not in the font; try the next form.
        }
      }
      this.encodable.set(char, result);
      return result;
    }).join("");
  }

  width(text: string, size: number, bold = false): number {
    return (bold ? this.bold : this.regular).widthOfTextAtSize(this.printable(text), size);
  }

  /** Breaks text into lines of at most `maxWidth`, splitting words that are longer. */
  wrap(text: string, maxWidth: number, size: number, bold = false): string[] {
    const lines: string[] = [];
    for (const paragraph of text.split(/\r?\n/)) {
      let line = "";
      for (const word of paragraph.replace(/\t/g, " ").split(" ")) {
        const candidate = line ? `${line} ${word}` : word;
        if (this.width(candidate, size, bold) <= maxWidth) {
          line = candidate;
          continue;
        }
        if (line) lines.push(line);
        line = "";
        for (const char of word) {
          if (line && this.width(line + char, size, bold) > maxWidth) {
            lines.push(line);
            line = "";
          }
          line += char;
        }
      }
      lines.push(line);
    }
    return lines;
  }

  /** Draws one line at `x`; for right alignment `x` is the right edge. Does not move the cursor. */
  text(text: string, x: number, { size = 10, bold = false, color = INK, align = "left" }: TextOptions = {}, y = this.y) {
    const value = this.printable(text);
    const font = bold ? this.bold : this.regular;
    this.page.drawText(value, { x: align === "right" ? x - font.widthOfTextAtSize(value, size) : x, y, size, font, color });
  }

  /** Wrapped text that moves the cursor and continues on the next page. */
  paragraph(text: string, x: number, maxWidth: number, options: TextOptions & { lineHeight?: number } = {}) {
    const size = options.size ?? 10;
    const lineHeight = options.lineHeight ?? size * 1.45;
    for (const line of this.wrap(text, maxWidth, size, options.bold)) {
      this.ensure(lineHeight);
      this.text(line, x, options);
      this.y -= lineHeight;
    }
  }

  rule(color: RGB = RULE, thickness = 0.8) {
    this.page.drawLine({ start: { x: PAGE.margin, y: this.y }, end: { x: PAGE.width - PAGE.margin, y: this.y }, thickness, color });
  }

  fill(x: number, y: number, width: number, height: number, color: RGB) {
    this.page.drawRectangle({ x, y, width, height, color });
  }

  /** A slightly rotated, framed word, like a rubber stamp. */
  stamp(text: string, { x, y, color, size = 26 }: { x: number; y: number; color: RGB; size?: number }) {
    const value = this.printable(text.toUpperCase());
    const angle = 10;
    const cos = Math.cos((angle * Math.PI) / 180);
    const sin = Math.sin((angle * Math.PI) / 180);
    const padding = 14;
    const width = this.bold.widthOfTextAtSize(value, size) + padding * 2;
    const rotate = degrees(angle);
    this.page.drawRectangle({ x, y, width, height: size + 18, rotate, borderColor: color, borderWidth: 3, opacity: 0, borderOpacity: 0.85 });
    // The baseline start, rotated with the frame around its lower left corner.
    this.page.drawText(value, { x: x + padding * cos - 13 * sin, y: y + padding * sin + 13 * cos, size, font: this.bold, color, rotate, opacity: 0.85 });
  }

  /** PNG or JPEG scaled into a box; other data is skipped. */
  async image(bytes: Uint8Array, box: { right: number; top: number; width: number; height: number }) {
    let image: PDFImage;
    try {
      const png = bytes[0] === 0x89 && bytes[1] === 0x50;
      // A PNG is unpacked to embed it, and a tiny file can hold a huge picture.
      if (png && pngPixels(bytes) > MAX_PNG_PIXELS) return;
      image = png ? await this.document.embedPng(bytes) : await this.document.embedJpg(bytes);
    } catch {
      return;
    }
    const { width, height } = image.scaleToFit(box.width, box.height);
    this.page.drawImage(image, { x: box.right - width, y: box.top - height, width, height });
  }

  /** Adds the footer to every page and returns the file. */
  async finish(footer: (page: number, pages: number) => string): Promise<Uint8Array> {
    this.pages.forEach((page, index) => {
      const value = this.printable(footer(index + 1, this.pages.length));
      page.drawText(value, { x: PAGE.margin, y: PAGE.margin - 16, size: 8, font: this.regular, color: MUTED });
    });
    return this.document.save();
  }
}
