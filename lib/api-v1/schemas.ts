import { z } from "zod";

import { ClientCreateSchema, InvoiceFormSchema, InvoiceStatusInput } from "@/lib/schemas";

const taxes = z.array(z.object({ name: z.string().trim().min(1).max(40), rate: z.number().finite().min(0).max(1) }).strict()).max(5);
const discount = z
  .object({ type: z.enum(["PERCENT", "AMOUNT"]), value: z.number().finite().positive() })
  .strict()
  .refine(({ type, value }) => type === "AMOUNT" || value <= 100, "A percentage is at most 100");

/** v1 amounts are major units: 10.5 is USD 10.50. Converted in lib/api-v1/invoices.ts. */
export const ApiInvoiceItemSchema = z.object({
  name: z.string().trim().min(1).max(200),
  qty: z.number().int().positive().max(1_000_000),
  price: z.number().finite().nonnegative(),
  discount: discount.nullish(),
  /** Overrides the document taxes for this line; [] means untaxed. */
  taxes: taxes.nullish(),
});

export type ApiInvoiceItem = z.infer<typeof ApiInvoiceItemSchema>;

export const apiCurrency = z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "currency must be a 3-letter code");

/** Priced content of a new document. `taxRate` is short for one tax named "Tax". */
export const documentFields = {
  client: InvoiceFormSchema.shape.client,
  clientId: z.string().max(64).nullish(),
  items: z.array(ApiInvoiceItemSchema).min(1).max(200),
  taxes: taxes.optional(),
  taxRate: z.number().finite().min(0).max(1).optional(),
  taxInclusive: z.boolean().optional(),
  discount: discount.nullish(),
  notes: InvoiceFormSchema.shape.notes,
  currency: apiCurrency,
};

export type ApiDocumentInput = { [Key in keyof typeof documentFields]: z.output<(typeof documentFields)[Key]> };

/** Unknown fields are ignored here, as in the first release. */
export const ApiInvoiceCreateSchema = z.object({
  ...documentFields,
  dueAt: z.string().datetime().nullish(),
  currency: apiCurrency.default("IDR"),
  status: InvoiceStatusInput.default("DRAFT"),
});

export const ApiInvoicePatchSchema = z
  .object({
    ...documentFields,
    dueAt: z.string().datetime().nullable(),
    status: InvoiceStatusInput,
    issuedAt: z.string().datetime(),
  })
  .partial();

export const ApiClientCreateSchema = ClientCreateSchema.extend({ currency: apiCurrency.default("IDR") });
export const ApiClientPatchSchema = ClientCreateSchema.extend({ currency: apiCurrency }).partial();

export type ApiInvoiceCreateInput = z.infer<typeof ApiInvoiceCreateSchema>;
export type ApiInvoicePatchInput = z.infer<typeof ApiInvoicePatchSchema>;
export type ApiClientCreateInput = z.infer<typeof ApiClientCreateSchema>;
export type ApiClientPatchInput = z.infer<typeof ApiClientPatchSchema>;
