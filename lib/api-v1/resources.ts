import type { Client } from "@prisma/client";
import { z } from "zod";

import type { InvoiceTemplateRow, PaymentRow, QuoteRow, RecurringInvoiceRow } from "@/lib/db";
import { isManualPayment } from "@/lib/invoices/ledger";
import { toMajorUnits } from "@/lib/money";
import { PAYMENT_METHODS } from "@/lib/payments/methods";
import { frequencyOf, RECURRENCES, type Frequency } from "@/lib/recurring/schedule";
import { readChannels } from "@/lib/reminders/channels";
import type { ReminderDeliveryView } from "@/lib/reminders/health";
import { InvoiceFormSchema } from "@/lib/schemas";

import { toApiDocument } from "./invoices";
import { documentFields } from "./schemas";

/**
 * The /api/v1 shapes of payments, quotes, templates, recurring invoices and
 * reminders. Like invoices, they use major units and rates as fractions.
 */
// Clients

/** The fields of the first release; internal columns stay out. */
export const toApiClient = (client: Client) => ({
  id: client.id,
  name: client.name,
  email: client.email,
  phone: client.phone,
  address: client.address,
  company: client.company,
  taxId: client.taxId,
  currency: client.currency,
  documentLocale: client.documentLocale,
  notes: client.notes,
  userId: client.userId,
  organizationId: client.organizationId,
  createdAt: client.createdAt,
  updatedAt: client.updatedAt,
});

const calendarDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

// Payments

export const ApiPaymentCreateSchema = z
  .object({
    invoiceId: z.string().min(1).max(64),
    amount: z.number().finite().positive(),
    paidAt: z.string().datetime().optional(),
    method: z.enum(PAYMENT_METHODS).default("bank_transfer"),
    note: z.string().trim().max(500).nullish(),
  })
  .strict();

export const toApiPayment = (payment: PaymentRow) => ({
  id: payment.id,
  invoiceId: payment.invoiceId,
  amount: toMajorUnits(payment.paidAmount, payment.paidCurrency),
  refunded: toMajorUnits(payment.refundedAmount, payment.paidCurrency),
  currency: payment.paidCurrency,
  paidAt: payment.paidAt,
  method: payment.method,
  note: payment.note,
  /** Null for a payment that was recorded by hand or through this API. */
  provider: payment.gatewayProvider,
  removable: isManualPayment(payment),
  createdAt: payment.createdAt,
});

// Quotes

export const ApiQuoteCreateSchema = z.object({ ...documentFields, issuedOn: calendarDate.optional(), validUntil: calendarDate.nullish() }).strict();
export const ApiQuotePatchSchema = ApiQuoteCreateSchema.partial();

export const ApiQuoteSendSchema = z
  .object({
    /** False: only mark it as sent and share `url` yourself. */
    email: z.boolean().default(true),
    /** Default: the client's address. */
    to: z.string().max(320).optional(),
  })
  .strict();

export const toApiQuote = ({ invoice, ...quote }: QuoteRow & { invoice?: { id: string } | null }, state: string) => ({
  id: quote.id,
  number: quote.number,
  /** EXPIRED is a sent quote past `validUntil`. */
  status: state,
  ...toApiDocument(quote),
  issuedOn: quote.issuedOn,
  validUntil: quote.validUntil,
  revision: quote.revision,
  sentAt: quote.sentAt,
  decidedAt: quote.decidedAt,
  decidedBy: quote.decidedBy,
  declineReason: quote.declineReason,
  invoiceId: invoice?.id ?? null,
  createdAt: quote.createdAt,
  updatedAt: quote.updatedAt,
});

// Templates

const templateName = z.string().trim().min(1).max(200);
export const ApiTemplateCreateSchema = z.object({ ...documentFields, name: templateName }).strict();
export const ApiTemplatePatchSchema = ApiTemplateCreateSchema.partial();
export const ApiTemplateUseSchema = z.object({ client: InvoiceFormSchema.shape.client.optional(), notes: InvoiceFormSchema.shape.notes, dueAt: z.string().datetime().nullish() }).strict();

export const toApiTemplate = (template: InvoiceTemplateRow) => ({
  id: template.id,
  name: template.name,
  ...toApiDocument(template),
  createdAt: template.createdAt,
  updatedAt: template.updatedAt,
});

// Recurring invoices

export const ApiRecurringCreateSchema = z
  .object({
    ...documentFields,
    frequency: z.enum(Object.keys(RECURRENCES) as [Frequency, ...Frequency[]]),
    startOn: calendarDate,
    endOn: calendarDate.nullish(),
    dueInDays: z.number().int().min(0).max(365).nullish(),
    autoSend: z.boolean().optional(),
  })
  .strict();
export const ApiRecurringPatchSchema = ApiRecurringCreateSchema.partial().extend({ status: z.enum(["ACTIVE", "PAUSED"]).optional() });

export const toApiRecurring = (schedule: RecurringInvoiceRow) => ({
  id: schedule.id,
  status: schedule.status,
  ...toApiDocument(schedule),
  frequency: frequencyOf(schedule),
  startOn: schedule.startOn,
  endOn: schedule.endOn,
  nextOn: schedule.nextOn,
  dueInDays: schedule.dueInDays,
  autoSend: schedule.autoSend,
  /** Why the last run could not create or send an invoice, if so. */
  lastError: schedule.lastError,
  createdAt: schedule.createdAt,
  updatedAt: schedule.updatedAt,
});

// Reminders

type ReminderRule = { id: string; name: string; offsetDays: number; channels: unknown; enabled: boolean; createdAt: Date; updatedAt: Date };

export const toApiReminderRule = ({ id, name, offsetDays, channels, enabled, createdAt, updatedAt }: ReminderRule) => ({
  id,
  name,
  offsetDays,
  channels: readChannels(channels),
  enabled,
  createdAt,
  updatedAt,
});

export const toApiReminder = ({ occurrence, ...delivery }: ReminderDeliveryView & { createdAt: Date }) => ({
  id: delivery.id,
  invoiceId: occurrence.invoice.id,
  invoiceNumber: occurrence.invoice.number,
  channel: delivery.channel,
  status: delivery.status,
  scheduledAt: occurrence.scheduledAt,
  sentAt: delivery.sentAt,
  deliveredAt: delivery.deliveredAt,
  errorCode: delivery.errorCode,
  createdAt: delivery.createdAt,
});
