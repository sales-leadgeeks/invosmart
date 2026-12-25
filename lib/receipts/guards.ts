import type { ReceiptPosition } from "@prisma/client";

const POSITIONS = { "bottom-left": "bottom_left", "bottom-right": "bottom_right", center: "center" } as const satisfies Record<string, ReceiptPosition>;
export type PositionPreset = keyof typeof POSITIONS;

/** Receipts are on unless ENABLE_RECEIPTS is "false". */
export const areReceiptsEnabled = (env: Record<string, string | undefined> = process.env): boolean => env.ENABLE_RECEIPTS?.trim().toLowerCase() !== "false";

const allowedPositions = (env: Record<string, string | undefined>): PositionPreset[] => {
  const known = (env.RECEIPT_ALLOWED_POSITIONS ?? "").split(",").map((value) => value.trim()).filter((value): value is PositionPreset => value in POSITIONS);
  return known.length > 0 ? known : (Object.keys(POSITIONS) as PositionPreset[]);
};

/** The stored position for a requested one, the configured default for none, null when it is not allowed. */
export const resolvePosition = (requested: string | undefined, env: Record<string, string | undefined> = process.env): ReceiptPosition | null => {
  const allowed = allowedPositions(env);
  const preset = requested ?? env.RECEIPT_DEFAULT_POSITION?.trim() ?? "bottom-right";
  if (allowed.includes(preset as PositionPreset)) return POSITIONS[preset as PositionPreset];
  return requested === undefined ? POSITIONS[allowed[0]] : null;
};
