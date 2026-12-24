import { isDeletedAddress } from "@/lib/auth/deleted-address";
import { isValidLocale, type Locale } from "@/lib/i18n/core";
import { balanceDue } from "@/lib/invoices/ledger";
import { DEFAULT_THEME, normalizeHex } from "@/lib/theme/colors";
import { DEFAULT_TIME_ZONE } from "@/lib/tax";

/** Relations every document sent to a client is rendered with. */
export const documentRelations = {
  organization: true,
  client_rel: true,
  user: { select: { name: true, email: true, logoUrl: true, primaryColor: true, fontFamily: true, themePrimary: true, useThemeForPdf: true } },
} as const;

type DocumentOwner = {
  organization: {
    name: string;
    address: string | null;
    email: string | null;
    phone: string | null;
    taxId: string | null;
    paymentInstructions: string | null;
    timeZone: string;
    documentLocale: string;
    logoUrl: string | null;
    primaryColor: string | null;
    fontFamily: string | null;
  } | null;
  client_rel?: { documentLocale: string | null } | null;
  user: {
    name: string | null;
    email: string;
    logoUrl: string | null;
    primaryColor: string | null;
    fontFamily: string | null;
    themePrimary: string | null;
    useThemeForPdf: boolean;
  };
};

export type Issuer = {
  name: string;
  address: string | null;
  email: string | null;
  phone: string | null;
  taxId: string | null;
  logoUrl: string | null;
  color: string;
  font: "sans" | "serif" | "mono";
};

/**
 * Who a document is from: the workspace, whichever member created or opened
 * it. Branding set before workspaces had their own falls back to the creator's.
 */
export const issuerOf = ({ organization, user }: DocumentOwner): Issuer => {
  const color = organization?.primaryColor ?? (user.useThemeForPdf ? user.themePrimary : user.primaryColor);
  const font = organization?.fontFamily ?? user.fontFamily;
  return {
    name: organization?.name || user.name || user.email,
    address: organization?.address ?? null,
    // A deleted account keeps a placeholder instead of an address.
    email: organization?.email ?? (isDeletedAddress(user.email) ? null : user.email),
    phone: organization?.phone ?? null,
    taxId: organization?.taxId ?? null,
    logoUrl: organization?.logoUrl ?? user.logoUrl,
    color: normalizeHex(color, DEFAULT_THEME.primary),
    font: font === "serif" || font === "mono" ? font : "sans",
  };
};

/** Payment instructions for the document, while there is something to pay. */
export const howToPay = (invoice: Pick<DocumentOwner, "organization"> & Parameters<typeof balanceDue>[0]): string | null =>
  invoice.status === "DRAFT" || balanceDue(invoice) > 0 ? (invoice.organization?.paymentInstructions ?? null) : null;

/** Language for the recipient: their own setting, else the workspace's. */
export const documentLocale = ({ organization, client_rel }: Pick<DocumentOwner, "organization" | "client_rel">): Locale => {
  const locale = client_rel?.documentLocale ?? organization?.documentLocale;
  return isValidLocale(locale) ? locale : "en";
};

export const documentTimeZone = ({ organization }: Pick<DocumentOwner, "organization">): string =>
  organization?.timeZone ?? DEFAULT_TIME_ZONE;
