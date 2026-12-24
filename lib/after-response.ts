import { after } from "next/server";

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
      console.error("[after-response] Work failed", error instanceof Error ? error.name : typeof error);
    }
  });
