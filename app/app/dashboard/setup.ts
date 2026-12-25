/** What a new workspace needs, in this order, and where it is done. */
export const SETUP_STEPS = [
  { step: "business", href: "/app/settings/workspace" },
  { step: "payment", href: "/app/settings/workspace" },
  { step: "client", href: "/app/clients/new" },
  { step: "invoice", href: "/app/invoices/new" },
  { step: "sent", href: "/app/invoices?status=DRAFT" },
] as const;

export type SetupStep = (typeof SETUP_STEPS)[number]["step"];
export type SetupDone = Record<SetupStep, boolean>;

/** The first step that is not done; nothing when all are. */
export const nextStep = (done: SetupDone): SetupStep | undefined => SETUP_STEPS.find(({ step }) => !done[step])?.step;
