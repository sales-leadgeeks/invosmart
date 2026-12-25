/** What a column of the file can be, with the headers it is recognized by (English, Indonesian and this app's own export). */
export type FieldDefinition = { required?: boolean; aliases: string[] };

export const CLIENT_FIELDS = {
  name: { required: true, aliases: ["name", "client", "client name", "customer", "nama", "nama klien", "klien", "pelanggan", "nama pelanggan"] },
  email: { aliases: ["email", "e-mail", "email address", "alamat email"] },
  phone: { aliases: ["phone", "telephone", "phone number", "mobile", "telepon", "no telepon", "nomor telepon", "hp", "no hp", "whatsapp"] },
  company: { aliases: ["company", "company name", "perusahaan", "nama perusahaan"] },
  taxId: { aliases: ["tax id", "tax number", "vat number", "npwp"] },
  address: { aliases: ["address", "billing address", "alamat"] },
  currency: { aliases: ["currency", "mata uang"] },
  notes: { aliases: ["notes", "note", "catatan"] },
} satisfies Record<string, FieldDefinition>;

export const INVOICE_FIELDS = {
  number: { required: true, aliases: ["invoice number", "invoice no", "invoice #", "number", "nomor invoice", "no invoice", "no. invoice", "nomor"] },
  client: { required: true, aliases: ["client name", "client", "customer", "customer name", "nama klien", "klien", "pelanggan", "nama pelanggan"] },
  clientEmail: { aliases: ["client email", "customer email", "email", "email klien", "email pelanggan"] },
  issuedOn: { required: true, aliases: ["issued date", "issue date", "invoice date", "date", "tanggal terbit", "tanggal invoice", "tanggal"] },
  dueOn: { aliases: ["due date", "due", "jatuh tempo", "tanggal jatuh tempo"] },
  status: { aliases: ["status"] },
  paidOn: { aliases: ["paid date", "payment date", "paid on", "tanggal bayar", "tanggal pembayaran", "tanggal lunas"] },
  currency: { aliases: ["currency", "mata uang"] },
  item: { aliases: ["item", "item name", "description", "product", "service", "deskripsi", "barang", "jasa", "nama item"] },
  quantity: { aliases: ["quantity", "qty", "jumlah", "kuantitas"] },
  price: { aliases: ["price", "unit price", "rate", "harga", "harga satuan"] },
  taxRate: { aliases: ["tax rate", "tax %", "vat rate", "tarif pajak", "pajak (%)", "ppn (%)"] },
  taxName: { aliases: ["tax name", "nama pajak"] },
  total: { aliases: ["total", "invoice total", "total amount", "grand total", "total invoice", "total tagihan"] },
  notes: { aliases: ["notes", "note", "catatan"] },
} satisfies Record<string, FieldDefinition>;

export type ClientField = keyof typeof CLIENT_FIELDS;
export type InvoiceField = keyof typeof INVOICE_FIELDS;

/** Column index per field; a field without a column is left out. */
export type Mapping<Field extends string> = Partial<Record<Field, number>>;

export const fieldOptions = (fields: Record<string, FieldDefinition>) => Object.entries(fields).map(([name, { required = false }]) => ({ name, required }));

const normalize = (header: string) => header.trim().toLowerCase().replace(/\s+/g, " ");

/** Matches headers to fields. A header that appears twice is left for the person to choose. */
export const suggestMapping = <Field extends string>(fields: Record<Field, FieldDefinition>, headers: string[]): Mapping<Field> => {
  const names = headers.map(normalize);
  const mapping: Mapping<Field> = {};
  const used = new Set<number>();
  for (const [field, { aliases }] of Object.entries(fields) as Array<[Field, FieldDefinition]>) {
    for (const alias of aliases) {
      const index = names.indexOf(alias);
      if (index < 0 || used.has(index) || names.lastIndexOf(alias) !== index) continue;
      mapping[field] = index;
      used.add(index);
      break;
    }
  }
  return mapping;
};
