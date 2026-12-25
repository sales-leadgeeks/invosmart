// Free of `@/` aliases: also used by the ts-node scripts (seed, backfill).
import type { TaxRef } from "./invoices/calculate";

/**
 * Effective Indonesian VAT for non-luxury goods and services: the 12% rate on a
 * tax base of 11/12 of the price (PMK 131/2024, still referred to by PMK
 * 4/2026; checked on pajak.go.id 2026-12-24). The owner confirms this value
 * before go-live; see docs/DEPLOYMENT.md.
 */
export const PPN_DEFAULT: TaxRef = { name: "PPN", rateBps: 1_100 };

/** The tax a new workspace starts with: PPN for rupiah workspaces, none otherwise. */
export const initialTaxRates = (defaultCurrency: string): TaxRef[] =>
  defaultCurrency.toUpperCase() === "IDR" ? [PPN_DEFAULT] : [];
