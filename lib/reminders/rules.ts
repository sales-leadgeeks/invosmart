import type { InvoiceReminderRule } from "@prisma/client";
import { z } from "zod";

import { logAuditEvent } from "@/lib/audit/auditLogger";
import { assertMayEmailClients } from "@/lib/auth/confirmed-email";
import type { DbTx } from "@/lib/db";
import { notFoundError } from "@/lib/errors";

import { readChannels, REMINDER_CHANNELS } from "./channels";

const fields = z
  .object({
    name: z.string().trim().min(1).max(120),
    /** Days after the due date; negative is before it. */
    offsetDays: z.number().int().min(-365).max(365),
    channels: z
      .array(z.enum(REMINDER_CHANNELS))
      .min(1)
      .max(REMINDER_CHANNELS.length)
      .transform((channels) => [...new Set(channels)]),
    enabled: z.boolean(),
  })
  .strict();

export const ReminderRuleSchema = fields.extend({ enabled: fields.shape.enabled.default(true) });
export const ReminderRuleUpdateSchema = fields.partial().refine((input) => Object.keys(input).length > 0, "Nothing to change");

type RuleDb = Pick<DbTx, "invoiceReminderRule" | "user">;
type RuleActor = { organizationId: string; userId: string; ipAddress?: string | null; source?: string };

const audit = (action: string, { organizationId, userId, ipAddress, source }: RuleActor, { id, name, offsetDays, channels, enabled }: InvoiceReminderRule) =>
  void logAuditEvent({ tenantId: organizationId, userId, action, entity: "ReminderRule", entityId: id, ipAddress, details: { name, offsetDays, channels, enabled, source } });

const findRule = async (db: RuleDb, { organizationId }: RuleActor, id: string) => {
  const rule = await db.invoiceReminderRule.findFirst({ where: { id, organizationId } });
  if (!rule) throw notFoundError("Reminder rule");
  return rule;
};

/** A rule that messages clients is one more way to reach strangers, and WhatsApp messages cost money. */
const assertMaySend = async (db: RuleDb, { userId }: RuleActor, { enabled, channels }: { enabled: boolean; channels: unknown }) => {
  if (enabled && readChannels(channels).some((channel) => channel !== "SLACK")) await assertMayEmailClients(db, userId);
};

export const createReminderRule = async (db: RuleDb, actor: RuleActor, input: z.output<typeof ReminderRuleSchema>) => {
  await assertMaySend(db, actor, input);
  const rule = await db.invoiceReminderRule.create({ data: { organizationId: actor.organizationId, ...input } });
  audit("REMINDER_RULE_CREATE", actor, rule);
  return rule;
};

export const updateReminderRule = async (db: RuleDb, actor: RuleActor, id: string, input: z.output<typeof ReminderRuleUpdateSchema>) => {
  await assertMaySend(db, actor, { ...(await findRule(db, actor, id)), ...input });
  const rule = await db.invoiceReminderRule.update({ where: { id }, data: input });
  audit("REMINDER_RULE_UPDATE", actor, rule);
  return rule;
};

export const deleteReminderRule = async (db: RuleDb, actor: RuleActor, id: string): Promise<void> => {
  const rule = await findRule(db, actor, id);
  await db.invoiceReminderRule.delete({ where: { id } });
  audit("REMINDER_RULE_DELETE", actor, rule);
};
