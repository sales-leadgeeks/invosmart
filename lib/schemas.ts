import { DEFAULT_CURRENCY, isSupportedCurrency, MAX_MONEY } from "@/lib/money";
import { z } from "zod";

// In the browser the page's Content-Security-Policy forbids compiling code at
// run time. Without this, zod tries it once and the attempt is reported.
if (typeof window !== "undefined") z.config({ jitless: true });

export const MIN_PASSWORD_LENGTH = 10;
/** bcrypt ignores what comes after 72 bytes, so a longer password would be weaker than it looks. */
export const MAX_PASSWORD_BYTES = 72;

export const EmailSchema = z.string().trim().min(1).max(320).toLowerCase().email();

/** Rules for a password being set. Signing in accepts any, so older and shorter ones keep working. */
export const NewPasswordSchema = z
  .string()
  .min(MIN_PASSWORD_LENGTH, `Password must have at least ${MIN_PASSWORD_LENGTH} characters`)
  .refine((value) => new TextEncoder().encode(value).length <= MAX_PASSWORD_BYTES, `Password must be ${MAX_PASSWORD_BYTES} bytes or less`);

export const LoginSchema = z.object({
  email: EmailSchema,
  password: z.string().min(1).max(1_000),
  /** From the authenticator app, or a recovery code. */
  code: z.string().trim().max(40).optional(),
});

export const PersonNameSchema = z.string().trim().min(2, "Name must have at least 2 characters").max(200);

export const RegisterSchema = z.object({ name: PersonNameSchema, email: EmailSchema, password: NewPasswordSchema });

export type RegisterInput = z.output<typeof RegisterSchema>;

/** Money in the app is an integer in the currency's minor unit (lib/money.ts). */
const moneyField = z.number().int().nonnegative().max(MAX_MONEY);

/** Session APIs and forms only accept currencies the app can format and charge. */
export const CurrencySchema = z
  .string()
  .trim()
  .toUpperCase()
  .refine(isSupportedCurrency, "Unsupported currency")
  .default(DEFAULT_CURRENCY);

export const TaxRefSchema = z.object({
  name: z.string().trim().min(1, "Tax name required").max(40),
  rateBps: z.number().int().min(0).max(10_000),
});

const taxListField = z.array(TaxRefSchema).max(5);

export const DiscountSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("PERCENT"), value: z.number().int().min(1).max(10_000) }),
  z.object({ type: z.literal("AMOUNT"), value: moneyField.min(1) }),
]);

export const InvoiceItemSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Item name required")
    .max(200, "Item name must be 200 characters or less"),
  qty: z.number().int().positive("Quantity must be > 0").max(1_000_000),
  price: moneyField,
  discount: DiscountSchema.nullish(),
  /** Overrides the document taxes for this line; [] means untaxed. */
  taxes: taxListField.nullish(),
});

/** What a person or integration decides about an invoice; amounts are computed by the server. */
export const InvoiceFormSchema = z.object({
  client: z
    .string()
    .trim()
    .min(1, "Client name required")
    .max(200, "Client name must be 200 characters or less"),
  items: z.array(InvoiceItemSchema).min(1, "At least one item").max(200),
  /** Omitted: the workspace's default taxes. */
  taxes: taxListField.optional(),
  /** Omitted: the workspace setting. */
  taxInclusive: z.boolean().optional(),
  discount: DiscountSchema.nullish(),
  dueAt: z.string().datetime().nullable(),
  notes: z
    .string()
    .trim()
    .max(2_000, "Notes must be 2,000 characters or less")
    .nullable()
    .optional(),
  clientId: z.string().nullable().optional(),
  currency: CurrencySchema,
});

export type InvoiceForm = z.infer<typeof InvoiceFormSchema>;

export const InvoiceStatusEnum = z.enum([
  "DRAFT",
  "SENT",
  "PAID",
  "UNPAID",
  "OVERDUE",
  "VOID",
]);

/** Statuses a caller may ask for. Voiding needs a reason and has its own endpoint. */
export const InvoiceStatusInput = InvoiceStatusEnum.exclude(["VOID"]);

export type InvoiceStatusValue = z.infer<typeof InvoiceStatusEnum>;
export const invoiceStatusValues = InvoiceStatusEnum.options;

export const parseInvoiceStatus = (value: unknown): InvoiceStatusValue => {
  const parsed = InvoiceStatusEnum.safeParse(value);
  return parsed.success ? parsed.data : InvoiceStatusEnum.enum.DRAFT;
};

export const isInvoiceStatusValue = (
  value: unknown,
): value is InvoiceStatusValue => InvoiceStatusEnum.safeParse(value).success;

export const InvoiceCreateSchema = InvoiceFormSchema.extend({
  status: InvoiceStatusInput.default("DRAFT"),
  issuedAt: z.string().datetime().optional(),
});

export type InvoiceCreateInput = z.infer<typeof InvoiceCreateSchema>;

export const InvoiceUpdateSchema = InvoiceFormSchema.extend({
  id: z.string(),
  status: InvoiceStatusInput.optional(),
  issuedAt: z.string().datetime(),
  /** Required to change the content of an invoice that is no longer a draft. */
  revisionReason: z.string().trim().min(1).max(300).optional(),
});

export type InvoiceUpdateInput = z.infer<typeof InvoiceUpdateSchema>;

export const InvoiceStatusUpdateSchema = z.object({ status: InvoiceStatusInput }).strict();

export const InvoiceItem = InvoiceItemSchema;

export const AIInvoiceSchema = z.object({
  client: z
    .string()
    .trim()
    .min(1)
    .max(200),
  items: z
    .array(
      z.object({
        name: z
          .string()
          .trim()
          .min(1)
          .max(200),
        qty: z.number().positive(),
        price: z.number().nonnegative(),
      }),
    )
    .min(1),
  dueAt: z.string().datetime().nullable().optional(),
  notes: z.string().trim().max(200).optional(),
});

export const BrandingSchema = z.object({
  logoUrl: z
    .union([
      z
        .string()
        .trim()
        .url("Logo URL harus berupa tautan valid.")
        .max(2048, "Logo URL maksimal 2048 karakter."),
      z.null(),
    ])
    .optional(),
  primaryColor: z
    .union([
      z
        .string()
        .trim()
        .regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, "Warna utama harus dalam format hex, misal #1E3A8A."),
      z.null(),
    ])
    .optional(),
  fontFamily: z.union([z.literal("sans"), z.literal("serif"), z.literal("mono"), z.null()]).optional(),
  syncWithTheme: z.boolean().optional(),
  useThemeForPdf: z.boolean().optional(),
});

export type BrandingInput = z.infer<typeof BrandingSchema>;

export const ThemeUpdateSchema = z.object({
  themePrimary: z
    .string()
    .trim()
    .regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, "Warna utama harus berupa kode hex, misal #6366F1.")
    .optional(),
  themeAccent: z
    .string()
    .trim()
    .regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, "Warna aksen harus berupa kode hex, misal #22D3EE.")
    .optional(),
  themeMode: z.enum(["light", "dark"]).optional(),
});

export type ThemeUpdateInput = z.infer<typeof ThemeUpdateSchema>;

export const ThemeSuggestionSchema = z.object({
  primary: z
    .string()
    .trim()
    .regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, "Warna primer harus berupa kode hex, misal #6366F1."),
  accent: z
    .string()
    .trim()
    .regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, "Warna aksen harus berupa kode hex, misal #22D3EE."),
  label: z.string().trim().min(2, "Label tema minimal 2 karakter.").max(60, "Label tema maksimal 60 karakter."),
  description: z
    .string()
    .trim()
    .min(6, "Deskripsi tema minimal 6 karakter.")
    .max(240, "Deskripsi tema maksimal 240 karakter."),
  mode: z.enum(["light", "dark"]).optional(),
});

export type ThemeSuggestion = z.infer<typeof ThemeSuggestionSchema>;

export const InvoiceInsightClientSchema = z.object({
  client: z.string().trim().min(1).max(200),
  revenue: z.number().nonnegative(),
  paidInvoices: z.number().int().nonnegative(),
  overdueInvoices: z.number().int().nonnegative(),
});

export const InvoiceInsightSummarySchema = z.object({
  totals: z.object({
    revenue: z.number().nonnegative(),
    paidInvoices: z.number().int().nonnegative(),
    overdueInvoices: z.number().int().nonnegative(),
    outstandingInvoices: z.number().int().nonnegative(),
    averageInvoice: z.number().nonnegative(),
  }),
  monthlyRevenue: z
    .array(
      z.object({
        month: z.string().trim().min(1),
        revenue: z.number().nonnegative(),
        paid: z.number().int().nonnegative(),
        overdue: z.number().int().nonnegative(),
      }),
    )
    .min(1),
  topClients: z.array(InvoiceInsightClientSchema).max(12),
  recentInvoices: z
    .array(
      z.object({
        client: z.string().trim().min(1).max(200),
        total: z.number().nonnegative(),
        status: InvoiceStatusEnum,
        issuedAt: z.string().trim().min(8),
      }),
    )
    .max(12)
    .optional(),
  period: z.object({
    label: z.string().trim().min(1),
    months: z.array(z.string().trim().min(1)).min(1),
    currency: z.string().trim().min(1),
  }),
  trend: z
    .object({
      lastMonth: z.number().nonnegative(),
      previousMonth: z.number().nonnegative(),
    })
    .optional(),
});

export type InvoiceInsightSummary = z.infer<typeof InvoiceInsightSummarySchema>;

export const AiInvoiceInsightSchema = z.object({
  totalRevenue: z.string().trim().min(1),
  topClient: z.string().trim().min(1),
  insight: z.string().trim().min(1),
  recommendation: z.string().trim().min(1),
});

export type AiInvoiceInsight = z.infer<typeof AiInvoiceInsightSchema>;

/** Empty text from a form or an integration means "not set". */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => (value === undefined ? undefined : value || null));

export const ClientCreateSchema = z.object({
  name: z.string().trim().min(1, "Name required").max(200),
  email: z
    .union([z.literal(""), z.string().trim().toLowerCase().email().max(320)])
    .nullish()
    .transform((value) => (value === undefined ? undefined : value || null)),
  phone: optionalText(40),
  address: optionalText(500),
  company: optionalText(200),
  taxId: optionalText(40),
  currency: CurrencySchema,
  /** Language of this client's documents and emails; null follows the workspace. */
  documentLocale: z.enum(["en", "id"]).nullish(),
  notes: optionalText(2_000),
});

export const ClientUpdateSchema = ClientCreateSchema.extend({ id: z.string() });

export const SupportedLocales = ["en", "id"] as const;
export type SupportedLocale = (typeof SupportedLocales)[number];

export const LocaleUpdateSchema = z.object({
  locale: z.enum(["en", "id"]),
});

export type LocaleUpdateInput = z.infer<typeof LocaleUpdateSchema>;


const templateFields = {
  client: InvoiceFormSchema.shape.client,
  items: InvoiceFormSchema.shape.items,
  taxes: InvoiceFormSchema.shape.taxes,
  taxInclusive: InvoiceFormSchema.shape.taxInclusive,
  discount: InvoiceFormSchema.shape.discount,
  notes: InvoiceFormSchema.shape.notes,
  clientId: InvoiceFormSchema.shape.clientId,
};

const templateName = z.string().trim().min(1, "Template name required").max(200);

/** Either `invoiceId` (copy an invoice) or the content itself. */
export const InvoiceTemplateCreateSchema = z.object({
  ...templateFields,
  name: templateName,
  invoiceId: z.string().optional(),
  client: templateFields.client.optional(),
  items: templateFields.items.optional(),
  currency: CurrencySchema.unwrap().optional(),
});

export type InvoiceTemplateCreateInput = z.infer<typeof InvoiceTemplateCreateSchema>;

export const InvoiceTemplateUpdateSchema = z
  .object({ ...templateFields, name: templateName, currency: CurrencySchema.unwrap() })
  .partial();

export type InvoiceTemplateUpdateInput = z.infer<typeof InvoiceTemplateUpdateSchema>;
