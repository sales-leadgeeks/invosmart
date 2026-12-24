import { after } from "next/server";

import { logger } from "@/lib/logger";
/**
 * Runs `work` once the response has been sent. Public forms use it for
 * everything that depends on whether an account exists, so the time to answer
 * does not tell. A failure is logged without its message, which can contain
 * the address.
 */
export const afterResponse = (work: () => Promise<unknown>): void =>
  after(async () => {
    try {
      await work();
    } catch (error) {
      logger.error("Work after the response failed", { error });
    }
  });
