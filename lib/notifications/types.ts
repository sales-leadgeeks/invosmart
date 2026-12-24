/** What a member can switch off, and which notifications belong to it. */
export const NOTIFICATION_CATEGORIES = ["payments", "quotes", "overdue", "problems", "team"] as const;
export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

export const NOTIFICATION_TYPES = {
  paymentReceived: "payments",
  paymentRefunded: "payments",
  paymentReview: "problems",
  paymentDisputed: "problems",
  quoteAccepted: "quotes",
  quoteDeclined: "quotes",
  invoiceOverdue: "overdue",
  invoicesOverdue: "overdue",
  reminderFailed: "problems",
  emailBounced: "problems",
  recurringFailed: "problems",
  webhookDisabled: "problems",
  memberJoined: "team",
} as const satisfies Record<string, NotificationCategory>;

export type NotificationType = keyof typeof NOTIFICATION_TYPES;

/** Values for the text of a notification; `amount` is in minor units of `currency`. */
export type NotificationData = {
  number?: string;
  client?: string;
  name?: string;
  count?: number;
  amount?: number;
  currency?: string;
};
