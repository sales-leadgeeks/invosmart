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

/**
 * That the scene of the dashboard has played in this session, and which steps
 * were done then: "1.business.payment". A cookie, because the server has to know
 * it before the first frame.
 */
export const SCENE_COOKIE = "invosmart.dashboard";

export const writeScene = (done: readonly SetupStep[]): string => ["1", ...done].join(".");

/** The steps that were done when it played; nothing when it has not. */
export const readScene = (value: string | undefined): SetupStep[] | null =>
  value?.startsWith("1") ? SETUP_STEPS.map(({ step }) => step).filter((step) => value.split(".").includes(step)) : null;

/** The first step that is not done; nothing when all are. */
export const nextStep = (done: SetupDone): SetupStep | undefined => SETUP_STEPS.find(({ step }) => !done[step])?.step;
