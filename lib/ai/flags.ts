/** Each agent stays off until its switch is exactly "true" (.env.example). */
export type AgentSwitch = "optimizer" | "learning" | "autonomy" | "federation";

const readers: Record<AgentSwitch, () => string | undefined> = {
  optimizer: () => process.env.ENABLE_AI_OPTIMIZER,
  learning: () => process.env.ENABLE_AI_LEARNING,
  autonomy: () => process.env.ENABLE_AI_AUTONOMY,
  federation: () => process.env.ENABLE_AI_FEDERATION,
};

export const isAgentEnabled = (agent: AgentSwitch): boolean => readers[agent]()?.trim().toLowerCase() === "true";
