# 17. Money in Minor Units, Status from a Ledger

## Status
Accepted (2026-12-24).

## Context
Amounts were stored as whole numbers in the document's currency. That works for the rupiah, but USD 10.50 could only be stored as 10 or 11, and `Int` columns stop at 2.1 billion, less than a mid-size rupiah invoice. Totals added different currencies together. An invoice was "paid" because someone set its status, so partial payments, balances and credit notes had nowhere to live.

## Decision
- **Unit.** Inside the app (database, services, session API, components) money is an integer in the currency's minor unit: USD 10.50 is `1050`. The rupiah and the yen have no minor unit in use, so Rp 150.000 is `150000`. `lib/money.ts` knows the decimals per currency; an unknown currency has two.
- **Columns.** `BIGINT`, exposed as numbers by a Prisma client extension (`lib/db.ts`) that refuses values beyond 2^53 - 1. `lib/invoices/calculate.ts` multiplies in `BigInt`; rates are basis points, so nothing is rounded by floating point.
- **Edges.** Major units exist only where people or other systems see them: `/api/v1`, CSV and Excel files, AI answers, form fields. Stripe has its own factor per currency (`lib/payments/money.ts`): it treats the rupiah as a two-decimal currency.
- **Currencies are never added.** Every total is a list with one amount per currency.
- **Migration.** Expand and contract. New columns (`…Minor`, `lineItems`) hold converted values; the old columns stay and are kept in sync by `money_sync` triggers, so the previous release keeps working against the new schema during a deploy or rollback.
- **Ledger.** `Payment` and `CreditNote` rows are the record. `Invoice.paid`, `credited`, `status` and `paidAt` follow from them in the transaction that changes a row, with the invoice locked (`lib/invoices/ledger.ts`). Manual and online payments use the same code. "Mark as paid" records a payment.
- **Issued invoices.** Content changes need a reason and are recorded. A paid or void invoice does not change; a credit note does. An issued invoice is voided, not deleted.

Rejected: `Decimal` columns (Prisma returns objects that every component and JSON response would have to convert, and equality and grouping get harder); floating point; computing the balance on every read (lists and reports sort and sum by it).

## Consequences
### Positive
* Cents are exact from the form to the provider, the PDF and the export.
* Partial payments, balances, credit notes, aging and cash reports use one set of numbers.
* `/api/v1` responses did not change.

### Negative / Trade-offs
* A reader of the database has to know the unit; the columns say so in their names (`totalMinor`).
* The old columns and triggers remain until the contract step ([DATABASE.md](../DATABASE.md#37-money-migration)).
* The previous release does not know the status `VOID`. After an invoice has been voided, roll forward instead of back.
