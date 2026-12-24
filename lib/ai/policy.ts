import type { PolicyStatus } from "@prisma/client";

/** Pages where a wrong change locks people out or touches administration. */
const PROTECTED_ROUTES = ["/auth", "/api", "/app/admin", "/devtools"];

const MINIMUM_CONFIDENCE = 0.7;

export const POLICY_REASONS = ["protected_route", "signed_in_route", "low_confidence"] as const;
export type PolicyReason = (typeof POLICY_REASONS)[number];

export type PolicyDecision = { status: PolicyStatus; reasons: PolicyReason[] };

const isUnder = (route: string, prefix: string) => route === prefix || route.startsWith(`${prefix}/`);

/**
 * How far a suggestion may go. BLOCKED cannot be marked as done; REVIEW asks
 * the operator to look closely, because customers work with their money there
 * or because the model was unsure.
 */
export const evaluatePolicy = ({ route, confidence }: { route: string; confidence: number }): PolicyDecision => {
  if (PROTECTED_ROUTES.some((prefix) => isUnder(route, prefix))) return { status: "BLOCKED", reasons: ["protected_route"] };
  const reasons: PolicyReason[] = [];
  if (isUnder(route, "/app")) reasons.push("signed_in_route");
  if (!(confidence >= MINIMUM_CONFIDENCE)) reasons.push("low_confidence");
  return { status: reasons.length > 0 ? "REVIEW" : "ALLOWED", reasons };
};
