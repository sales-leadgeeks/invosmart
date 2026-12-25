/** Ways a reminder can go out. EMAIL and WHATSAPP reach the client, SLACK the team. */
export const REMINDER_CHANNELS = ["EMAIL", "WHATSAPP", "SLACK"] as const;
export type ReminderChannel = (typeof REMINDER_CHANNELS)[number];

/** The channels of a rule, which are stored as JSON; unknown ones are ignored. */
export const readChannels = (value: unknown): ReminderChannel[] =>
  Array.isArray(value) ? REMINDER_CHANNELS.filter((channel) => value.includes(channel)) : [];
