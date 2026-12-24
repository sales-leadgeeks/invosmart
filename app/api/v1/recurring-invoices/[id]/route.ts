import { fromApiDocument, redenominate } from "@/lib/api-v1/invoices";
import { ApiRecurringPatchSchema, toApiRecurring } from "@/lib/api-v1/resources";
import { apiRoute, readApiJson } from "@/lib/api-v1/route";
import { db } from "@/lib/db";
import { notFoundError } from "@/lib/errors";
import { readDocumentContent } from "@/lib/invoices/documents";
import { frequencyOf } from "@/lib/recurring/schedule";
import { deleteRecurring, RecurringInputSchema, setRecurringStatus, updateRecurring } from "@/lib/recurring/service";

type Params = { id: string };

const find = async (id: string, organizationId: string) => {
  const schedule = await db.recurringInvoice.findFirst({ where: { id, organizationId } });
  if (!schedule) throw notFoundError("Recurring invoice");
  return schedule;
};

export const GET = apiRoute<Params>({ scopes: ["recurring:read"], bucket: "recurring:detail" }, async ({ params, organizationId }) => ({
  data: toApiRecurring(await find(params.id, organizationId)),
}));

/** Changes apply to invoices that do not exist yet; `status` pauses and resumes. */
export const PATCH = apiRoute<Params>({ scopes: ["recurring:write"], bucket: "recurring:update" }, async ({ request, params, organizationId, actor }) => {
  const { status, ...input } = await readApiJson(request, ApiRecurringPatchSchema);
  let schedule = await find(params.id, organizationId);
  if (Object.keys(input).length > 0) {
    const currency = input.currency ?? schedule.currency;
    const content = readDocumentContent(schedule);
    schedule = await updateRecurring(
      db,
      actor,
      params.id,
      RecurringInputSchema.parse({
        ...content,
        ...redenominate(content, schedule.currency, currency),
        client: schedule.client,
        clientId: schedule.clientId,
        notes: schedule.notes,
        frequency: frequencyOf(schedule),
        startOn: schedule.startOn,
        endOn: schedule.endOn,
        dueInDays: schedule.dueInDays,
        autoSend: schedule.autoSend,
        ...fromApiDocument(input, currency),
      }),
    );
  }
  if (status) schedule = await setRecurringStatus(db, actor, params.id, status);
  return { data: toApiRecurring(schedule) };
});

export const DELETE = apiRoute<Params>({ scopes: ["recurring:write"], bucket: "recurring:delete" }, async ({ params, actor }) => {
  await deleteRecurring(db, actor, params.id);
  return null;
});
