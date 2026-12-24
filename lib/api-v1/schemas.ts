import { z } from "zod";

import { ClientCreateSchema, InvoiceFormSchema, InvoiceStatusInput } from "@/lib/schemas";

/** v1 amounts are major units: 10.5 is USD 10.50. Converted in lib/api-v1/invoices.ts. */
const ApiInvoiceItemSchema = z.object({
  name: z.string().trim().min(1).max(200),
  qty: z.number().int().positive().max(1_000_000),
  price: z.number().finite().nonnegative(),
});

export type ApiInvoiceItem = z.infer<typeof ApiInvoiceItemSchema>;

const apiCurrency = z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "currency must be a 3-letter code");

const invoiceFields = {
  client: InvoiceFormSchema.shape.client,
  items: z.array(ApiInvoiceItemSchema).min(1).max(200),
  dueAt: z.string().datetime().nullable(),
  notes: InvoiceFormSchema.shape.notes,
  clientId: z.string().nullable(),
  currency: apiCurrency,
};

export const ApiInvoiceCreateSchema = z.object({
  ...invoiceFields,
  /** Omitted: the workspace's default taxes. */
  taxRate: z.number().finite().min(0).max(1).optional(),
  dueAt: invoiceFields.dueAt.optional(),
  clientId: invoiceFields.clientId.optional(),
  currency: apiCurrency.default("IDR"),
  status: InvoiceStatusInput.default("DRAFT"),
});

export const ApiInvoicePatchSchema = z
  .object({
    ...invoiceFields,
    taxRate: z.number().finite().min(0).max(1),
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
