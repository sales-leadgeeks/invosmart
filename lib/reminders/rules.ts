import { z } from "zod";

import { REMINDER_CHANNELS } from "./channels";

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
export const ReminderRuleUpdateSchema = fields.partial();
