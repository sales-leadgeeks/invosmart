import { appUrl } from "@/lib/app-url";
import { createLinkToken, verifyLinkToken } from "@/lib/signed-links";

/** Long enough for a slow decision; a new link can be copied at any time. */
const QUOTE_LINK_DAYS = 90;

export const quotePath = (quoteId: string): string =>
  `/share/quotes/${encodeURIComponent(quoteId)}?token=${encodeURIComponent(createLinkToken({ kind: "quote", id: quoteId }, QUOTE_LINK_DAYS))}`;

export const quoteLink = (quoteId: string): string => appUrl(quotePath(quoteId));

export const isQuoteToken = (quoteId: string, token: string | null | undefined): boolean => verifyLinkToken(token, { kind: "quote", id: quoteId });
