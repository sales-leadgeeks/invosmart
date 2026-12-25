import type { Prisma } from "@prisma/client";

import { AuditAction, AuditEntity, logAuditEvent } from "@/lib/audit/auditLogger";
import type { Db, DbTx, InvoiceRow, InvoiceTemplateRow } from "@/lib/db";
import { DomainError, notFoundError } from "@/lib/errors";
import { assertClientInScope, documentColumns, readDocumentContent } from "@/lib/invoices/documents";
import { createInvoice, invoiceScope, type InvoiceActor } from "@/lib/invoices/service";
import { pageInfo, pageWindow, parseListQuery, type ListQuery, type SearchParams } from "@/lib/lists";
import type { InvoiceTemplateCreateInput, InvoiceTemplateUpdateInput } from "@/lib/schemas";
import { getDocumentDefaults } from "@/lib/tax";

const audit = (action: string, template: InvoiceTemplateRow, actor: InvoiceActor, type: string) =>
  void logAuditEvent({
    tenantId: actor.organizationId,
    userId: actor.userId,
    action,
    entity: AuditEntity.INVOICE,
    entityId: template.id,
    details: {
      type,
      templateName: template.name,
      client: template.client,
      total: template.total,
      currency: template.currency,
      source: actor.source,
    },
    ipAddress: actor.ipAddress,
  });

export const TEMPLATE_SORTS = ["created", "name", "client", "total", "updated"] as const;
export type TemplateListQuery = ListQuery<(typeof TEMPLATE_SORTS)[number]>;

export const parseTemplateListQuery = (params: SearchParams): TemplateListQuery =>
  parseListQuery(params, TEMPLATE_SORTS, { sort: "created", dir: "desc" });

const SORT_FIELDS = { created: "createdAt", name: "name", client: "client", total: "total", updated: "updatedAt" } as const;

export const listTemplates = async (db: Pick<DbTx, "invoiceTemplate">, scope: Prisma.InvoiceTemplateWhereInput, query: TemplateListQuery) => {
  const contains = { contains: query.q, mode: "insensitive" as const };
  const where = query.q ? { AND: [scope, { OR: [{ name: contains }, { client: contains }] }] } : scope;
  const [templates, total] = await Promise.all([
    db.invoiceTemplate.findMany({ where, orderBy: [{ [SORT_FIELDS[query.sort]]: query.dir }, { id: query.dir }], ...pageWindow(query) }),
    db.invoiceTemplate.count({ where }),
  ]);
  return { templates, pagination: pageInfo(query, total) };
};

export const findTemplate = async (db: DbTx, actor: InvoiceActor, id: string): Promise<InvoiceTemplateRow> => {
  const template = await db.invoiceTemplate.findFirst({ where: { id, ...invoiceScope(actor) } });
  if (!template) throw notFoundError("Template");
  return template;
};

/** Content of a new template: an existing invoice, overridden by what was sent. */
const templateSource = async (db: DbTx, actor: InvoiceActor, { invoiceId, ...input }: Omit<InvoiceTemplateCreateInput, "name">) => {
  const defaults = await getDocumentDefaults(db, actor.organizationId);
  if (!invoiceId) {
    if (!input.client || !input.items) {
      throw new DomainError("TEMPLATE_CONTENT_REQUIRED", "Client name and items are required when creating template");
    }
    return { ...input, client: input.client, items: input.items, currency: input.currency ?? defaults.currency, defaults };
  }
  const invoice = await db.invoice.findFirst({ where: { id: invoiceId, ...invoiceScope(actor) } });
  if (!invoice) throw notFoundError("Invoice");
  const content = readDocumentContent(invoice);
  return {
    ...content,
    client: input.client ?? invoice.client,
    clientId: input.clientId ?? invoice.clientId,
    notes: input.notes ?? invoice.notes,
    items: input.items ?? content.items,
    currency: input.currency ?? content.currency,
    taxes: input.taxes ?? content.taxes,
    taxInclusive: input.taxInclusive ?? content.taxInclusive,
    discount: input.discount ?? content.discount,
    defaults,
  };
};

export const createTemplate = async (db: Db, actor: InvoiceActor, input: InvoiceTemplateCreateInput) => {
  const { name, ...content } = input;
  const source = await templateSource(db, actor, content);
  await assertClientInScope(db, invoiceScope(actor), source.clientId);
  const template = await db.invoiceTemplate.create({
    data: {
      ...documentColumns(source, source.defaults),
      name,
      client: source.client,
      clientId: source.clientId ?? null,
      notes: source.notes ?? null,
      userId: actor.userId,
      ...(actor.organizationId ? { organizationId: actor.organizationId } : {}),
    },
  });
  audit(AuditAction.INVOICE_CREATE, template, actor, "INVOICE_TEMPLATE_CREATE");
  return template;
};

export const updateTemplate = async (db: Db, actor: InvoiceActor, id: string, input: InvoiceTemplateUpdateInput) => {
  const existing = await findTemplate(db, actor, id);
  await assertClientInScope(db, invoiceScope(actor), input.clientId);

  const { name, client, clientId, notes, ...pricing } = input;
  const current = readDocumentContent(existing);
  const repriced = Object.values(pricing).some((value) => value !== undefined);
  const changes = Object.fromEntries(Object.entries(pricing).filter(([, value]) => value !== undefined));
  const columns = repriced
    ? documentColumns(
        {
          ...current,
          ...(pricing.taxes ? { items: current.items.map((item) => ({ ...item, taxes: null })) } : {}),
          ...changes,
        },
        { taxes: [], taxInclusive: existing.taxInclusive },
      )
    : {};
  const template = await db.invoiceTemplate.update({
    where: { id: existing.id },
    data: {
      ...columns,
      ...(name === undefined ? {} : { name }),
      ...(client === undefined ? {} : { client }),
      ...(clientId === undefined ? {} : { clientId }),
      ...(notes === undefined ? {} : { notes }),
    },
  });
  audit(AuditAction.INVOICE_UPDATE, template, actor, "INVOICE_TEMPLATE_UPDATE");
  return template;
};

export const deleteTemplate = async (db: Db, actor: InvoiceActor, id: string): Promise<void> => {
  const template = await findTemplate(db, actor, id);
  await db.invoiceTemplate.deleteMany({ where: { id, ...invoiceScope(actor) } });
  audit(AuditAction.INVOICE_DELETE, template, actor, "INVOICE_TEMPLATE_DELETE");
};

export type InstantiateInput = { client?: string; notes?: string | null; dueAt?: string | null };

/** Creates a draft invoice from a template; prices and taxes are the template's own. */
export const instantiateTemplate = async (
  db: Db,
  actor: InvoiceActor,
  id: string,
  input: InstantiateInput,
): Promise<InvoiceRow> => {
  const template = await findTemplate(db, actor, id);
  return createInvoice(
    db,
    { ...actor, source: "template" },
    {
      ...readDocumentContent(template),
      client: input.client ?? template.client,
      clientId: template.clientId,
      notes: input.notes === undefined ? template.notes : input.notes,
      dueAt: input.dueAt ?? null,
    },
    { instantiatedFromTemplateId: template.id, templateName: template.name },
  );
};
