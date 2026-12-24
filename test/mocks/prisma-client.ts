import { vi } from "vitest";

class UserDelegate {
  findUnique = vi.fn();
  create = vi.fn();
  upsert = vi.fn();
  update = vi.fn();
}

class OrganizationDelegate {
  findUniqueOrThrow = vi.fn();
  count = vi.fn();
  create = vi.fn();
  findMany = vi.fn();
  findFirst = vi.fn();
  findUnique = vi.fn();
  update = vi.fn();
  delete = vi.fn();
}

class MembershipDelegate {
  count = vi.fn();
  create = vi.fn();
  findMany = vi.fn();
  findFirst = vi.fn();
  findUnique = vi.fn();
  update = vi.fn();
  delete = vi.fn();
}

class ApiKeyDelegate {
  count = vi.fn();
  create = vi.fn();
  findMany = vi.fn();
  findFirst = vi.fn();
  findUnique = vi.fn();
  update = vi.fn();
  delete = vi.fn();
}

class InvoiceDelegate {
  count = vi.fn();
  create = vi.fn();
  findMany = vi.fn();
  findFirst = vi.fn();
  findUnique = vi.fn();
  update = vi.fn();
  updateMany = vi.fn();
  delete = vi.fn();
  aggregate = vi.fn();
  groupBy = vi.fn();
}

export enum InvoiceStatus {
  DRAFT = "DRAFT",
  SENT = "SENT",
  PAID = "PAID",
  UNPAID = "UNPAID",
  OVERDUE = "OVERDUE",
  VOID = "VOID",
}

export enum PolicyStatus {
  ALLOWED = "ALLOWED",
  REVIEW = "REVIEW",
  BLOCKED = "BLOCKED",
}

export enum OptimizationStatus {
  PENDING = "PENDING",
  APPLIED = "APPLIED",
  REJECTED = "REJECTED",
}

export enum ExperimentAxis {
  HOOK = "HOOK",
  CAPTION = "CAPTION",
  CTA = "CTA",
  SCHEDULE = "SCHEDULE",
}

export enum ExperimentStatus {
  running = "running",
  paused = "paused",
  stopped = "stopped",
  completed = "completed",
}

export enum AutoActionType {
  AUTOPUBLISH = "AUTOPUBLISH",
  SCHEDULE_UPDATE = "SCHEDULE_UPDATE",
  AUTO_REVERT = "AUTO_REVERT",
  AUTO_CTA_TUNE = "AUTO_CTA_TUNE",
  RECOMMENDATION_WITHDRAWN = "RECOMMENDATION_WITHDRAWN",
  WINNER_SELECTED = "WINNER_SELECTED",
}

export enum AutoActionStatus {
  applied = "applied",
  reverted = "reverted",
  failed = "failed",
}

export enum ReceiptPosition {
  bottom_left = "bottom_left",
  bottom_right = "bottom_right",
  center = "center",
}

export enum WorkspaceRole {
  OWNER = "OWNER",
  ADMIN = "ADMIN",
  MEMBER = "MEMBER",
  VIEWER = "VIEWER",
}

class InvoiceEventDelegate {
  create = vi.fn(async () => ({ id: "event-1", createdAt: new Date() }));
  findMany = vi.fn(async () => []);
}

/** Nobody listens unless a test says so. */
class SubscriberDelegate {
  findMany = vi.fn(async () => []);
  createMany = vi.fn(async () => ({ count: 0 }));
}

class CreditNoteDelegate {
  count = vi.fn();
  create = vi.fn();
  findMany = vi.fn();
}

class ClientDelegate {
  count = vi.fn();
  create = vi.fn();
  findMany = vi.fn();
  findFirst = vi.fn();
  findUnique = vi.fn();
  update = vi.fn();
  delete = vi.fn();
}

class InvoiceTemplateDelegate {
  count = vi.fn();
  create = vi.fn();
  findMany = vi.fn();
  findFirst = vi.fn();
  findUnique = vi.fn();
  update = vi.fn();
  delete = vi.fn();
  deleteMany = vi.fn();
}

class FeatureFlagDelegate {
  count = vi.fn();
  create = vi.fn();
  findMany = vi.fn();
  findFirst = vi.fn();
  findUnique = vi.fn();
  update = vi.fn();
  upsert = vi.fn();
  delete = vi.fn();
}

class UptimeCheckDelegate {
  count = vi.fn();
  create = vi.fn();
  findMany = vi.fn();
  findFirst = vi.fn();
  findUnique = vi.fn();
  delete = vi.fn();
  deleteMany = vi.fn();
}

class AuditLogDelegate {
  count = vi.fn();
  create = vi.fn();
  findMany = vi.fn();
  findFirst = vi.fn();
  findUnique = vi.fn();
  delete = vi.fn();
  deleteMany = vi.fn();
}

class FederationInboundEventDelegate {
  create = vi.fn();
  count = vi.fn();
  findMany = vi.fn();
  findFirst = vi.fn();
  findUnique = vi.fn();
  deleteMany = vi.fn();
}

/** Fragments for $queryRaw; the double of $queryRaw never reads them. */
export const Prisma = {
  sql: (strings: TemplateStringsArray, ...values: unknown[]) => ({ strings, values }),
  raw: (text: string) => ({ strings: [text], values: [] }),
};

class ExpenseDelegate {
  count = vi.fn();
  create = vi.fn();
  findMany = vi.fn();
  groupBy = vi.fn();
}

export class PrismaClient {
  // Interactive transactions run the callback against this same client.
  $transaction = vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(this));
  /** The money extension (lib/db.ts) only converts bigint; the doubles return numbers. */
  $extends = () => this;
  $queryRaw = vi.fn();
  $executeRaw = vi.fn();
  user = new UserDelegate();
  organization = new OrganizationDelegate();
  membership = new MembershipDelegate();
  apiKey = new ApiKeyDelegate();
  invoice = new InvoiceDelegate();
  invoiceEvent = new InvoiceEventDelegate();
  notification = new SubscriberDelegate();
  webhookEndpoint = new SubscriberDelegate();
  webhookDelivery = new SubscriberDelegate();
  creditNote = new CreditNoteDelegate();
  auditLog = new AuditLogDelegate();
  expense = new ExpenseDelegate();
  client = new ClientDelegate();
  invoiceTemplate = new InvoiceTemplateDelegate();
  featureFlag = new FeatureFlagDelegate();
  uptimeCheck = new UptimeCheckDelegate();
  federationInboundEvent = new FederationInboundEventDelegate();
}
