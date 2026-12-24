// Reads back the .xlsx files the app writes: unzips the package (checking each
// CRC) and returns every sheet as rows of typed cells.
import { crc32, inflateRawSync } from "node:zlib";

export type XlsxCell = { type: "text" | "number" | "empty"; value: string | number | null; format: string };

const BUILT_IN_FORMATS: Record<string, string> = { "0": "General", "3": "#,##0", "4": "#,##0.00", "10": "0.00%", "49": "@" };

export const unzip = (file: Uint8Array): Map<string, string> => {
  const zip = Buffer.from(file);
  const end = zip.lastIndexOf(Buffer.from("PK\u0005\u0006"));
  if (end < 0) throw new Error("not a zip file");
  const parts = new Map<string, string>();
  let entry = zip.readUInt32LE(end + 16);
  for (let index = zip.readUInt16LE(end + 10); index > 0; index -= 1) {
    if (zip.readUInt32LE(entry) !== 0x02014b50) throw new Error("bad central directory");
    const [crc, compressedSize, size] = [16, 20, 24].map((at) => zip.readUInt32LE(entry + at));
    const nameLength = zip.readUInt16LE(entry + 28);
    const name = zip.toString("utf8", entry + 46, entry + 46 + nameLength);
    const local = zip.readUInt32LE(entry + 42);
    if (zip.readUInt32LE(local) !== 0x04034b50) throw new Error(`bad local header of ${name}`);
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const content = inflateRawSync(zip.subarray(start, start + compressedSize));
    if (content.length !== size || crc32(content) !== crc) throw new Error(`${name} is damaged`);
    parts.set(name, content.toString("utf8"));
    entry += 46 + nameLength + zip.readUInt16LE(entry + 30) + zip.readUInt16LE(entry + 32);
  }
  return parts;
};

const unescapeXml = (text: string) =>
  text.replace(/&quot;/g, '"').replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/&amp;/g, "&").replace(/_x005F_/g, "_");

const requirePart = (parts: Map<string, string>, name: string): string => {
  const part = parts.get(name);
  if (part === undefined) throw new Error(`${name} is missing`);
  return part;
};

export const readXlsx = (file: Uint8Array): Array<{ name: string; rows: XlsxCell[][] }> => {
  const parts = unzip(file);
  const styles = requirePart(parts, "xl/styles.xml");
  const custom = Object.fromEntries([...styles.matchAll(/<numFmt numFmtId="(\d+)" formatCode="([^"]*)"/g)].map(([, id, code]) => [id, code]));
  const cellFormats = [...(/<cellXfs[^>]*>([\s\S]*?)<\/cellXfs>/.exec(styles)?.[1] ?? "").matchAll(/<xf numFmtId="(\d+)"/g)].map(
    ([, id]) => custom[id] ?? BUILT_IN_FORMATS[id],
  );
  const names = [...requirePart(parts, "xl/workbook.xml").matchAll(/<sheet name="([^"]*)"/g)].map(([, name]) => unescapeXml(name));
  return names.map((name, index) => ({
    name,
    rows: [...requirePart(parts, `xl/worksheets/sheet${index + 1}.xml`).matchAll(/<row>([\s\S]*?)<\/row>/g)].map(([, row]) =>
      [...row.matchAll(/<c\/>|<c s="(\d+)"( t="inlineStr")?>(?:<is><t[^>]*>([\s\S]*?)<\/t><\/is>|<v>(.*?)<\/v>)<\/c>/g)].map(([, style, inline, text, value]): XlsxCell => {
        const format = cellFormats[Number(style ?? 0)];
        if (inline) return { type: "text", value: unescapeXml(text), format };
        return value === undefined ? { type: "empty", value: null, format } : { type: "number", value: Number(value), format };
      }),
    ),
  }));
};

/** The day a date cell stands for, "YYYY-MM-DD". */
export const excelDate = (serial: number): string => new Date(Date.UTC(1899, 11, 30 + serial)).toISOString().slice(0, 10);
