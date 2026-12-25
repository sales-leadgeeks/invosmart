import { z } from "zod";

import {
  ApiPaymentCreateSchema,
  ApiQuoteCreateSchema,
  ApiQuotePatchSchema,
  ApiQuoteSendSchema,
  ApiRecurringCreateSchema,
  ApiRecurringPatchSchema,
  ApiTemplateCreateSchema,
  ApiTemplatePatchSchema,
  ApiTemplateUseSchema,
} from "@/lib/api-v1/resources";
import { ApiClientCreateSchema, ApiClientPatchSchema, ApiInvoiceCreateSchema, ApiInvoicePatchSchema } from "@/lib/api-v1/schemas";
import { API_KEY_SCOPES, type ApiKeyScope } from "@/lib/api-scopes";
import { QUOTE_STATES } from "@/lib/quotes/service";
import { FREQUENCIES } from "@/lib/recurring/schedule";
import { REMINDER_CHANNELS } from "@/lib/reminders/channels";
import { ReminderRuleSchema, ReminderRuleUpdateSchema } from "@/lib/reminders/rules";
import { InvoiceStatusEnum } from "@/lib/schemas";

/**
 * The public contract of `/api/v1` (docs/API.md). Request bodies come from the
 * schemas that validate them; test/integration/db/api-v1-resources.test.ts
 * compares the paths, scopes and responses with the routes.
 */
type Schema = Record<string, unknown>;

const ref = (name: string): Schema => ({ $ref: `#/components/schemas/${name}` });
const text: Schema = { type: "string" };
const nullable = (schema: Schema): Schema => ({ ...schema, nullable: true });
const oneOf = (values: readonly string[]): Schema => ({ type: "string", enum: values });
const boolean: Schema = { type: "boolean" };
const integer: Schema = { type: "integer", format: "int32" };
/** Amounts in the currency's major unit. */
const money: Schema = { type: "number", minimum: 0 };
const day: Schema = { type: "string", format: "date", example: "2026-12-24" };
const instant: Schema = { type: "string", format: "date-time" };
const currency: Schema = { type: "string", minLength: 3, maxLength: 3, example: "IDR" };
const list = (items: Schema): Schema => ({ type: "array", items });
const describe = (description: string, schema: Schema): Schema => ({ ...schema, description });

/** Every property is always present unless it is listed in `optional`. */
const object = (properties: Record<string, Schema>, optional: string[] = []): Schema => ({
  type: "object",
  required: Object.keys(properties).filter((name) => !optional.includes(name)),
  properties,
});

const request = (schema: z.ZodType): Schema =>
  z.toJSONSchema(schema, {
    target: "openapi-3.0",
    io: "input",
    // The format says enough; zod's pattern for it is very long.
    override: ({ jsonSchema }) => {
      if (jsonSchema.format === "date-time" || jsonSchema.format === "email") delete jsonSchema.pattern;
    },
  }) as Schema;

const documentProperties = {
  client: text,
  clientId: nullable(text),
  currency,
  items: list(ref("InvoiceItem")),
  subtotal: money,
  discount: money,
  tax: money,
  total: describe("subtotal + tax - discount", money),
  taxInclusive: describe("The item prices include the taxes.", boolean),
  taxes: list(ref("TaxLine")),
  discountRule: nullable(ref("Discount")),
  notes: nullable(text),
};
const owner = { userId: describe("The member who created it.", text), organizationId: text };
const timestamps = { createdAt: instant, updatedAt: instant };

const RESPONSES = {
  Invoice: object({
    id: text,
    number: text,
    ...documentProperties,
    status: ref("InvoiceStatus"),
    paid: describe("Money received, refunds taken off.", money),
    credited: money,
    balance: describe("What is still owed.", money),
    issuedAt: instant,
    dueAt: nullable(instant),
    paidAt: nullable(instant),
    emailedAt: nullable(instant),
    ...owner,
    ...timestamps,
  }),
  Client: object(
    {
      id: text,
      name: text,
      email: nullable(text),
      phone: nullable(text),
      address: nullable(text),
      company: nullable(text),
      taxId: nullable(text),
      currency,
      documentLocale: describe("Language of documents and emails for this client; null: the workspace's language.", nullable(text)),
      notes: nullable(text),
      invoiceCount: describe("Only in lists.", integer),
      revenue: describe("Money received in the client's own currency. Only in lists.", money),
      revenueByCurrency: describe("Money received per currency; currencies are never added together. Only in lists.", list(object({ currency, amount: money }))),
      ...owner,
      invoices: describe("The five newest invoices. Only when reading one client.", list(ref("Invoice"))),
      ...timestamps,
    },
    ["invoiceCount", "revenue", "revenueByCurrency", "invoices"],
  ),
  Payment: object({
    id: text,
    invoiceId: text,
    amount: money,
    refunded: money,
    currency,
    paidAt: instant,
    method: nullable(text),
    note: nullable(text),
    provider: describe("Null for a payment that was recorded by hand or through this API.", nullable(text)),
    removable: describe("DELETE works for this payment.", boolean),
    createdAt: instant,
  }),
  Quote: object({
    id: text,
    number: text,
    status: describe("EXPIRED is a sent quote past validUntil.", oneOf(QUOTE_STATES)),
    ...documentProperties,
    issuedOn: day,
    validUntil: nullable(day),
    revision: integer,
    sentAt: nullable(instant),
    decidedAt: nullable(instant),
    decidedBy: nullable(text),
    declineReason: nullable(text),
    invoiceId: describe("The invoice that was made from this quote.", nullable(text)),
    ...timestamps,
  }),
  SentQuote: object({ id: text, sentAt: nullable(instant), sentTo: nullable(text), url: describe("The page where the client accepts or declines.", text) }),
  Template: object({ id: text, name: text, ...documentProperties, ...timestamps }),
  RecurringInvoice: object({
    id: text,
    status: oneOf(["ACTIVE", "PAUSED", "ENDED"]),
    ...documentProperties,
    frequency: oneOf(FREQUENCIES),
    startOn: day,
    endOn: nullable(day),
    nextOn: describe("The day the next invoice is created; null when none will be.", nullable(day)),
    dueInDays: nullable(integer),
    autoSend: describe("Emails each invoice; otherwise it stays a draft.", boolean),
    lastError: describe("Why the last run could not create or send an invoice.", nullable(text)),
    ...timestamps,
  }),
  ReminderRule: object({
    id: text,
    name: text,
    offsetDays: describe("Days after the due date; negative is before it.", integer),
    channels: list(oneOf(REMINDER_CHANNELS)),
    enabled: boolean,
    ...timestamps,
  }),
  Reminder: object({
    id: text,
    invoiceId: text,
    invoiceNumber: text,
    channel: oneOf(REMINDER_CHANNELS),
    status: text,
    scheduledAt: instant,
    sentAt: nullable(instant),
    deliveredAt: nullable(instant),
    errorCode: nullable(text),
    createdAt: instant,
  }),
};
type Resource = keyof typeof RESPONSES;

const REQUESTS = {
  InvoiceCreateRequest: ApiInvoiceCreateSchema,
  InvoiceUpdateRequest: ApiInvoicePatchSchema,
  ClientCreateRequest: ApiClientCreateSchema,
  ClientUpdateRequest: ApiClientPatchSchema,
  PaymentCreateRequest: ApiPaymentCreateSchema,
  QuoteCreateRequest: ApiQuoteCreateSchema,
  QuoteUpdateRequest: ApiQuotePatchSchema,
  QuoteSendRequest: ApiQuoteSendSchema,
  TemplateCreateRequest: ApiTemplateCreateSchema,
  TemplateUpdateRequest: ApiTemplatePatchSchema,
  TemplateUseRequest: ApiTemplateUseSchema,
  RecurringInvoiceCreateRequest: ApiRecurringCreateSchema,
  RecurringInvoiceUpdateRequest: ApiRecurringPatchSchema,
  ReminderRuleCreateRequest: ReminderRuleSchema,
  ReminderRuleUpdateRequest: ReminderRuleUpdateSchema,
};

const FAILURES = {
  "400": ["BadRequest", "The request is invalid."],
  "401": ["Unauthorized", "The API key is missing, invalid, expired, or revoked."],
  "403": ["Forbidden", "The API key does not have the required scope."],
  "404": ["NotFound", "The requested resource was not found in this workspace."],
  "409": ["Conflict", "The request conflicts with the current resource state or idempotency record."],
  "429": ["RateLimited", "Too many requests. Retry after the indicated delay."],
  "503": ["ServiceUnavailable", "A service this request needs is not available or not configured. Retry with the same Idempotency-Key."],
} as const;
type Failure = keyof typeof FAILURES;

type Operation = {
  tag: string;
  id: string;
  summary: string;
  description?: string;
  scopes: ApiKeyScope[];
  query?: Array<{ name: string; description: string; schema: Schema }>;
  body?: keyof typeof REQUESTS;
  /** A create: needs an Idempotency-Key. */
  idempotent?: boolean;
  /** Without it the answer is 204. */
  returns?: Resource;
  page?: boolean;
  status?: "200" | "201";
  failures?: Failure[];
};

const operation = ({ tag, id, summary, description, scopes, query, body, idempotent, returns, page, status = idempotent ? "201" : "200", failures = [] }: Operation) => {
  const parameters = [
    ...(page ? [{ $ref: "#/components/parameters/Cursor" }, { $ref: "#/components/parameters/Limit" }] : []),
    ...(query ?? []).map((parameter) => ({ ...parameter, in: "query", required: false })),
    ...(idempotent ? [{ $ref: "#/components/parameters/IdempotencyKey" }] : []),
  ];
  const codes = new Set<Failure>(["401", "403", "429", ...(body || page || idempotent ? (["400"] as const) : []), ...(idempotent ? (["409", "503"] as const) : []), ...failures]);
  return {
    tags: [tag],
    operationId: id,
    summary,
    ...(description ? { description } : {}),
    security: [{ bearerAuth: scopes }],
    ...(parameters.length > 0 ? { parameters } : {}),
    ...(body ? { requestBody: { required: true, content: { "application/json": { schema: ref(body) } } } } : {}),
    responses: {
      ...(returns
        ? { [status]: { description: "OK", content: { "application/json": { schema: ref(`${returns}${page ? "List" : ""}Response`) } } } }
        : { "204": { description: "Done, without a body." } }),
      ...Object.fromEntries([...codes].sort().map((code) => [code, { $ref: `#/components/responses/${FAILURES[code][0]}` }])),
    },
  };
};

const byId = (operations: Record<string, unknown>) => ({ parameters: [{ $ref: "#/components/parameters/ResourceId" }], ...operations });

const invoiceFilter = { name: "invoiceId", description: "Only for this invoice.", schema: text };

const requestId = describe("Request ID for support and audit lookup.", text);

const SCOPES: Record<ApiKeyScope, string> = {
  "invoices:read": "Read invoices",
  "invoices:write": "Create, update, and delete invoices",
  "clients:read": "Read clients",
  "clients:write": "Create, update, and delete clients",
  "payments:read": "Read payments",
  "payments:write": "Record payments and remove recorded ones",
  "quotes:read": "Read quotes",
  "quotes:write": "Create, update, send, and delete quotes",
  "templates:read": "Read invoice templates",
  "templates:write": "Create, update, and delete invoice templates",
  "recurring:read": "Read recurring invoices",
  "recurring:write": "Create, update, pause, and delete recurring invoices",
  "reminders:read": "Read reminder rules and sent reminders",
  "reminders:write": "Create, update, and delete reminder rules",
};

export const openApiDocument = {
  openapi: "3.0.3",
  info: {
    title: "InvoSmart API",
    version: "1.1.0",
    description:
      "Versioned workspace API for automating invoicing in InvoSmart. Every request is scoped to the workspace that owns the API key. Amounts are in the currency's major unit: 10.5 is USD 10.50, 150000 is Rp 150.000.",
  },
  servers: [{ url: "/api/v1", description: "InvoSmart API v1" }],
  tags: ["Invoices", "Clients", "Payments", "Quotes", "Templates", "Recurring invoices", "Reminders"].map((name) => ({ name })),
  security: [{ bearerAuth: [] }],
  paths: {
    "/invoices": {
      get: operation({
        tag: "Invoices",
        id: "listInvoices",
        summary: "List invoices",
        description: "Newest first, with cursor pagination.",
        scopes: ["invoices:read"],
        query: [
          { name: "status", description: "Filter by invoice status.", schema: ref("InvoiceStatus") },
          { name: "q", description: "Case-insensitive search by client name.", schema: { ...text, maxLength: 200 } },
        ],
        returns: "Invoice",
        page: true,
      }),
      post: operation({
        tag: "Invoices",
        id: "createInvoice",
        summary: "Create an invoice",
        description: "The server computes every amount. Without `taxes` and `taxRate` the workspace's default taxes apply.",
        scopes: ["invoices:write"],
        body: "InvoiceCreateRequest",
        idempotent: true,
        returns: "Invoice",
        failures: ["404"],
      }),
    },
    "/invoices/{id}": byId({
      get: operation({ tag: "Invoices", id: "getInvoice", summary: "Get an invoice", scopes: ["invoices:read"], returns: "Invoice", failures: ["404"] }),
      patch: operation({
        tag: "Invoices",
        id: "updateInvoice",
        summary: "Update an invoice",
        description: "Totals are recalculated. A paid or void invoice answers 409. Setting status to PAID records a payment of the balance.",
        scopes: ["invoices:write"],
        body: "InvoiceUpdateRequest",
        returns: "Invoice",
        failures: ["404", "409"],
      }),
      delete: operation({
        tag: "Invoices",
        id: "deleteInvoice",
        summary: "Delete an invoice",
        description: "Answers 409 for an invoice with payments or credit notes.",
        scopes: ["invoices:write"],
        failures: ["404", "409"],
      }),
    }),
    "/clients": {
      get: operation({
        tag: "Clients",
        id: "listClients",
        summary: "List clients",
        description: "Newest first, with cursor pagination.",
        scopes: ["clients:read"],
        query: [{ name: "q", description: "Case-insensitive search by client name.", schema: { ...text, maxLength: 200 } }],
        returns: "Client",
        page: true,
      }),
      post: operation({ tag: "Clients", id: "createClient", summary: "Create a client", scopes: ["clients:write"], body: "ClientCreateRequest", idempotent: true, returns: "Client" }),
    },
    "/clients/{id}": byId({
      get: operation({ tag: "Clients", id: "getClient", summary: "Get a client", scopes: ["clients:read"], returns: "Client", failures: ["404"] }),
      patch: operation({
        tag: "Clients",
        id: "updateClient",
        summary: "Update a client",
        scopes: ["clients:write"],
        body: "ClientUpdateRequest",
        returns: "Client",
        failures: ["404", "409"],
      }),
      delete: operation({
        tag: "Clients",
        id: "deleteClient",
        summary: "Delete a client",
        description: "Answers 409 for a client with invoices.",
        scopes: ["clients:write"],
        failures: ["404", "409"],
      }),
    }),
    "/payments": {
      get: operation({ tag: "Payments", id: "listPayments", summary: "List payments", scopes: ["payments:read"], query: [invoiceFilter], returns: "Payment", page: true }),
      post: operation({
        tag: "Payments",
        id: "recordPayment",
        summary: "Record a payment",
        description: "Records money that was received outside InvoSmart. The amount is in the invoice's currency and at most its balance.",
        scopes: ["payments:write"],
        body: "PaymentCreateRequest",
        idempotent: true,
        returns: "Payment",
        failures: ["404"],
      }),
    },
    "/payments/{id}": byId({
      get: operation({ tag: "Payments", id: "getPayment", summary: "Get a payment", scopes: ["payments:read"], returns: "Payment", failures: ["404"] }),
      delete: operation({
        tag: "Payments",
        id: "deletePayment",
        summary: "Remove a recorded payment",
        description: "For entries made by mistake. An online payment answers 409; refund it at the provider.",
        scopes: ["payments:write"],
        failures: ["404", "409"],
      }),
    }),
    "/quotes": {
      get: operation({
        tag: "Quotes",
        id: "listQuotes",
        summary: "List quotes",
        scopes: ["quotes:read"],
        query: [{ name: "status", description: "Filter by quote status.", schema: oneOf(QUOTE_STATES) }],
        returns: "Quote",
        page: true,
      }),
      post: operation({
        tag: "Quotes",
        id: "createQuote",
        summary: "Create a quote",
        scopes: ["quotes:write"],
        body: "QuoteCreateRequest",
        idempotent: true,
        returns: "Quote",
        failures: ["404"],
      }),
    },
    "/quotes/{id}": byId({
      get: operation({ tag: "Quotes", id: "getQuote", summary: "Get a quote", scopes: ["quotes:read"], returns: "Quote", failures: ["404"] }),
      patch: operation({
        tag: "Quotes",
        id: "updateQuote",
        summary: "Update a quote",
        description: "A quote that was sent becomes a new revision and must be sent again. An accepted quote answers 409.",
        scopes: ["quotes:write"],
        body: "QuoteUpdateRequest",
        returns: "Quote",
        failures: ["404", "409"],
      }),
      delete: operation({ tag: "Quotes", id: "deleteQuote", summary: "Delete a quote", scopes: ["quotes:write"], failures: ["404", "409"] }),
    }),
    "/quotes/{id}/send": byId({
      post: operation({
        tag: "Quotes",
        id: "sendQuote",
        summary: "Send a quote",
        description: "Emails the quote, or with `email: false` only opens its link for you to share.",
        scopes: ["quotes:write"],
        body: "QuoteSendRequest",
        returns: "SentQuote",
        failures: ["404", "409", "503"],
      }),
    }),
    "/quotes/{id}/invoice": byId({
      post: operation({
        tag: "Quotes",
        id: "convertQuote",
        summary: "Make the invoice of an accepted quote",
        description: "Creates a draft invoice (201). Repeating it returns the same invoice (200).",
        scopes: ["quotes:write", "invoices:write"],
        returns: "Invoice",
        status: "201",
        failures: ["404", "409"],
      }),
    }),
    "/templates": {
      get: operation({ tag: "Templates", id: "listTemplates", summary: "List templates", scopes: ["templates:read"], returns: "Template", page: true }),
      post: operation({
        tag: "Templates",
        id: "createTemplate",
        summary: "Create a template",
        scopes: ["templates:write"],
        body: "TemplateCreateRequest",
        idempotent: true,
        returns: "Template",
        failures: ["404"],
      }),
    },
    "/templates/{id}": byId({
      get: operation({ tag: "Templates", id: "getTemplate", summary: "Get a template", scopes: ["templates:read"], returns: "Template", failures: ["404"] }),
      patch: operation({
        tag: "Templates",
        id: "updateTemplate",
        summary: "Update a template",
        scopes: ["templates:write"],
        body: "TemplateUpdateRequest",
        returns: "Template",
        failures: ["404"],
      }),
      delete: operation({ tag: "Templates", id: "deleteTemplate", summary: "Delete a template", scopes: ["templates:write"], failures: ["404"] }),
    }),
    "/templates/{id}/invoices": byId({
      post: operation({
        tag: "Templates",
        id: "createInvoiceFromTemplate",
        summary: "Create a draft invoice from a template",
        scopes: ["templates:read", "invoices:write"],
        body: "TemplateUseRequest",
        idempotent: true,
        returns: "Invoice",
        failures: ["404"],
      }),
    }),
    "/recurring-invoices": {
      get: operation({
        tag: "Recurring invoices",
        id: "listRecurringInvoices",
        summary: "List recurring invoices",
        scopes: ["recurring:read"],
        returns: "RecurringInvoice",
        page: true,
      }),
      post: operation({
        tag: "Recurring invoices",
        id: "createRecurringInvoice",
        summary: "Create a recurring invoice",
        scopes: ["recurring:write"],
        body: "RecurringInvoiceCreateRequest",
        idempotent: true,
        returns: "RecurringInvoice",
        failures: ["404"],
      }),
    },
    "/recurring-invoices/{id}": byId({
      get: operation({
        tag: "Recurring invoices",
        id: "getRecurringInvoice",
        summary: "Get a recurring invoice",
        scopes: ["recurring:read"],
        returns: "RecurringInvoice",
        failures: ["404"],
      }),
      patch: operation({
        tag: "Recurring invoices",
        id: "updateRecurringInvoice",
        summary: "Update, pause or resume a recurring invoice",
        description: "Changes apply to invoices that do not exist yet.",
        scopes: ["recurring:write"],
        body: "RecurringInvoiceUpdateRequest",
        returns: "RecurringInvoice",
        failures: ["404", "409"],
      }),
      delete: operation({
        tag: "Recurring invoices",
        id: "deleteRecurringInvoice",
        summary: "Delete a recurring invoice",
        description: "Invoices it already created stay.",
        scopes: ["recurring:write"],
        failures: ["404"],
      }),
    }),
    "/reminder-rules": {
      get: operation({ tag: "Reminders", id: "listReminderRules", summary: "List reminder rules", scopes: ["reminders:read"], returns: "ReminderRule", page: true }),
      post: operation({
        tag: "Reminders",
        id: "createReminderRule",
        summary: "Create a reminder rule",
        scopes: ["reminders:write"],
        body: "ReminderRuleCreateRequest",
        idempotent: true,
        returns: "ReminderRule",
      }),
    },
    "/reminder-rules/{id}": byId({
      patch: operation({
        tag: "Reminders",
        id: "updateReminderRule",
        summary: "Update a reminder rule",
        scopes: ["reminders:write"],
        body: "ReminderRuleUpdateRequest",
        returns: "ReminderRule",
        failures: ["404"],
      }),
      delete: operation({ tag: "Reminders", id: "deleteReminderRule", summary: "Delete a reminder rule", scopes: ["reminders:write"], failures: ["404"] }),
    }),
    "/reminders": {
      get: operation({
        tag: "Reminders",
        id: "listReminders",
        summary: "List sent and waiting reminders",
        scopes: ["reminders:read"],
        query: [invoiceFilter],
        returns: "Reminder",
        page: true,
      }),
    },
  },
  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "API key",
        description: "A workspace API key: `Bearer inv_live_...`. A key never grants access to another workspace.",
        "x-scopes": Object.fromEntries(API_KEY_SCOPES.map((scope) => [scope, SCOPES[scope]])) as Record<ApiKeyScope, string>,
      },
    },
    parameters: {
      Cursor: { name: "cursor", in: "query", description: "Opaque cursor from the previous response's meta.nextCursor.", required: false, schema: text },
      Limit: { name: "limit", in: "query", description: "Number of records to return.", required: false, schema: { ...integer, minimum: 1, maximum: 100, default: 50 } },
      IdempotencyKey: {
        name: "Idempotency-Key",
        in: "header",
        description:
          "Unique key for safely retrying a create request. Reusing a key with a different payload returns 409 Conflict; a retry that arrives while the original request is still running returns 409 with `IDEMPOTENCY_IN_PROGRESS` and a Retry-After header.",
        required: true,
        schema: { type: "string", minLength: 1, maxLength: 255 },
      },
      ResourceId: { name: "id", in: "path", description: "The resource identifier.", required: true, schema: { type: "string", minLength: 1 } },
    },
    responses: Object.fromEntries(
      Object.entries(FAILURES).map(([code, [name, description]]) => [
        name,
        {
          description,
          ...(code === "429" || code === "503" ? { headers: { "Retry-After": { description: "Seconds to wait before retrying.", schema: integer } } } : {}),
          content: { "application/json": { schema: ref("ErrorResponse") } },
        },
      ]),
    ),
    schemas: {
      InvoiceStatus: { ...oneOf(InvoiceStatusEnum.options), description: "VOID is read-only: voiding needs a reason and is done in the app." },
      InvoiceItem: object(
        {
          name: text,
          qty: integer,
          price: money,
          discount: ref("Discount"),
          taxes: describe("Only when the line does not follow the taxes of the document.", list(object({ name: text, rate: { type: "number", minimum: 0, maximum: 1 } }))),
        },
        ["discount", "taxes"],
      ),
      TaxLine: object({ name: text, rate: { type: "number", minimum: 0, maximum: 1 }, base: money, amount: money }),
      Discount: object({ type: oneOf(["PERCENT", "AMOUNT"]), value: describe("Percent (10 is 10%) or an amount in the document's currency.", money) }),
      ...RESPONSES,
      ...Object.fromEntries(Object.entries(REQUESTS).map(([name, schema]) => [name, request(schema)])),
      ...Object.fromEntries(
        Object.keys(RESPONSES).flatMap((name) => [
          [`${name}Response`, object({ data: ref(name), requestId })],
          [`${name}ListResponse`, object({ data: list(ref(name)), meta: ref("PaginationMeta"), requestId })],
        ]),
      ),
      PaginationMeta: object({ limit: integer, nextCursor: nullable(text), hasMore: boolean }),
      ErrorResponse: object({
        error: object(
          {
            code: { ...text, example: "INVALID_REQUEST" },
            message: text,
            details: describe("More about the problem, such as `reason` with a stable code or `fieldErrors`.", { type: "object", additionalProperties: true }),
            requestId,
          },
          ["details"],
        ),
        requestId,
      }),
    } as Record<string, Schema>,
  },
};

export type OpenApiDocument = typeof openApiDocument;
