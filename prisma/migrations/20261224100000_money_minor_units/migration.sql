-- Expand step: money moves from INTEGER major units to BIGINT minor units
-- (ADR 017), so USD 10.50 can be stored and an invoice can exceed Rp 2.1 billion.
--
-- Rupiah and yen are stored without decimals, so their values do not change;
-- every other currency is multiplied by 100. The old columns stay, and the
-- money_sync triggers keep both sides equal whichever release writes a row:
-- the previous release (which only knows the old columns) can run next to the
-- new one during a deploy, or after a rollback.
--
-- One case is ambiguous and resolved in favour of the new release: an UPDATE
-- that changes only "currency" keeps the minor-unit amounts.
--
-- Contract step (a later release, once nothing runs the old code): drop the
-- triggers, the functions and the legacy columns. See docs/DATABASE.md.

CREATE FUNCTION "money_factor"("currency" TEXT) RETURNS INTEGER
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN upper(btrim("currency")) IN ('IDR', 'JPY') THEN 1 ELSE 100 END
$$;

-- Legacy columns are INTEGER; an amount they cannot hold is capped, never an error.
CREATE FUNCTION "money_to_legacy"("minor" BIGINT, "factor" INTEGER) RETURNS INTEGER
LANGUAGE sql IMMUTABLE AS $$
  SELECT least(greatest(round("minor"::numeric / "factor"), -2147483648), 2147483647)::integer
$$;

-- Scales the money keys of each line item. Other keys and unknown shapes pass
-- through unchanged. Some early rows hold the array as a JSON string.
CREATE FUNCTION "money_scale_items"("items" JSONB, "scale" NUMERIC) RETURNS JSONB
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  parsed JSONB := "items";
BEGIN
  IF jsonb_typeof(parsed) = 'string' THEN
    BEGIN
      parsed := (parsed #>> '{}')::jsonb;
    EXCEPTION WHEN others THEN
      RETURN "items";
    END;
  END IF;
  IF parsed IS NULL OR jsonb_typeof(parsed) <> 'array' THEN
    RETURN "items";
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(
      CASE WHEN jsonb_typeof(line.item) = 'object' THEN
        line.item || COALESCE((
          SELECT jsonb_object_agg(field.key, round((field.value #>> '{}')::numeric * "scale"))
          FROM jsonb_each(line.item) AS field
          WHERE field.key IN ('price', 'amount', 'rate') AND jsonb_typeof(field.value) = 'number'
        ), '{}'::jsonb)
      ELSE line.item END
      ORDER BY line.position)
    FROM jsonb_array_elements(parsed) WITH ORDINALITY AS line(item, position)
  ), '[]'::jsonb);
END
$$;

-- Grouping by currency needs one spelling per currency.
UPDATE "Invoice" SET "currency" = COALESCE(NULLIF(upper(btrim("currency")), ''), 'IDR')
  WHERE "currency" <> COALESCE(NULLIF(upper(btrim("currency")), ''), 'IDR');
UPDATE "InvoiceTemplate" SET "currency" = COALESCE(NULLIF(upper(btrim("currency")), ''), 'IDR')
  WHERE "currency" <> COALESCE(NULLIF(upper(btrim("currency")), ''), 'IDR');
UPDATE "Payment" SET "paidCurrency" = COALESCE(NULLIF(upper(btrim("paidCurrency")), ''), 'IDR')
  WHERE "paidCurrency" <> COALESCE(NULLIF(upper(btrim("paidCurrency")), ''), 'IDR');
UPDATE "Client" SET "currency" = COALESCE(NULLIF(upper(btrim("currency")), ''), 'IDR')
  WHERE "currency" <> COALESCE(NULLIF(upper(btrim("currency")), ''), 'IDR');

-- Invoice and InvoiceTemplate -------------------------------------------------

ALTER TABLE "Invoice"
  ADD COLUMN "lineItems" JSONB,
  ADD COLUMN "subtotalMinor" BIGINT,
  ADD COLUMN "taxMinor" BIGINT,
  ADD COLUMN "totalMinor" BIGINT;

UPDATE "Invoice" SET
  "lineItems" = "money_scale_items"("items", "money_factor"("currency")),
  "subtotalMinor" = "subtotal"::bigint * "money_factor"("currency"),
  "taxMinor" = "tax"::bigint * "money_factor"("currency"),
  "totalMinor" = "total"::bigint * "money_factor"("currency");

ALTER TABLE "Invoice"
  ALTER COLUMN "lineItems" SET NOT NULL,
  ALTER COLUMN "subtotalMinor" SET NOT NULL,
  ALTER COLUMN "taxMinor" SET NOT NULL,
  ALTER COLUMN "totalMinor" SET NOT NULL,
  ALTER COLUMN "items" SET DEFAULT '[]',
  ALTER COLUMN "subtotal" SET DEFAULT 0,
  ALTER COLUMN "tax" SET DEFAULT 0,
  ALTER COLUMN "total" SET DEFAULT 0;

ALTER TABLE "InvoiceTemplate"
  ADD COLUMN "lineItems" JSONB,
  ADD COLUMN "subtotalMinor" BIGINT,
  ADD COLUMN "taxMinor" BIGINT,
  ADD COLUMN "totalMinor" BIGINT;

UPDATE "InvoiceTemplate" SET
  "lineItems" = "money_scale_items"("items", "money_factor"("currency")),
  "subtotalMinor" = "subtotal"::bigint * "money_factor"("currency"),
  "taxMinor" = "tax"::bigint * "money_factor"("currency"),
  "totalMinor" = "total"::bigint * "money_factor"("currency");

ALTER TABLE "InvoiceTemplate"
  ALTER COLUMN "lineItems" SET NOT NULL,
  ALTER COLUMN "subtotalMinor" SET NOT NULL,
  ALTER COLUMN "taxMinor" SET NOT NULL,
  ALTER COLUMN "totalMinor" SET NOT NULL,
  ALTER COLUMN "items" SET DEFAULT '[]',
  ALTER COLUMN "subtotal" SET DEFAULT 0,
  ALTER COLUMN "tax" SET DEFAULT 0,
  ALTER COLUMN "total" SET DEFAULT 0;

CREATE FUNCTION "money_sync_document"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  factor INTEGER := "money_factor"(NEW."currency");
  legacy_write BOOLEAN;
BEGIN
  IF TG_OP = 'INSERT' THEN
    legacy_write := NEW."totalMinor" IS NULL;
  ELSE
    legacy_write :=
      (NEW."items", NEW."subtotal", NEW."tax", NEW."total")
        IS DISTINCT FROM (OLD."items", OLD."subtotal", OLD."tax", OLD."total")
      AND (NEW."lineItems", NEW."subtotalMinor", NEW."taxMinor", NEW."totalMinor")
        IS NOT DISTINCT FROM (OLD."lineItems", OLD."subtotalMinor", OLD."taxMinor", OLD."totalMinor");
  END IF;

  IF legacy_write THEN
    NEW."lineItems" := "money_scale_items"(NEW."items", factor);
    NEW."subtotalMinor" := NEW."subtotal"::bigint * factor;
    NEW."taxMinor" := NEW."tax"::bigint * factor;
    NEW."totalMinor" := NEW."total"::bigint * factor;
  ELSE
    NEW."items" := "money_scale_items"(NEW."lineItems", 1::numeric / factor);
    NEW."subtotal" := "money_to_legacy"(NEW."subtotalMinor", factor);
    NEW."tax" := "money_to_legacy"(NEW."taxMinor", factor);
    NEW."total" := "money_to_legacy"(NEW."totalMinor", factor);
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER "money_sync"
  BEFORE INSERT OR UPDATE OF "currency", "items", "subtotal", "tax", "total", "lineItems", "subtotalMinor", "taxMinor", "totalMinor"
  ON "Invoice" FOR EACH ROW EXECUTE FUNCTION "money_sync_document"();

CREATE TRIGGER "money_sync"
  BEFORE INSERT OR UPDATE OF "currency", "items", "subtotal", "tax", "total", "lineItems", "subtotalMinor", "taxMinor", "totalMinor"
  ON "InvoiceTemplate" FOR EACH ROW EXECUTE FUNCTION "money_sync_document"();

-- Payment ---------------------------------------------------------------------

ALTER TABLE "Payment"
  ADD COLUMN "paidAmountMinor" BIGINT,
  ADD COLUMN "refundedAmountMinor" BIGINT NOT NULL DEFAULT 0;

UPDATE "Payment" SET
  "paidAmountMinor" = "paidAmount"::bigint * "money_factor"("paidCurrency"),
  "refundedAmountMinor" = "refundedAmount"::bigint * "money_factor"("paidCurrency");

ALTER TABLE "Payment"
  ALTER COLUMN "paidAmountMinor" SET NOT NULL,
  ALTER COLUMN "paidAmount" SET DEFAULT 0;

CREATE FUNCTION "money_sync_payment"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  factor INTEGER := "money_factor"(NEW."paidCurrency");
  legacy_write BOOLEAN;
BEGIN
  IF TG_OP = 'INSERT' THEN
    legacy_write := NEW."paidAmountMinor" IS NULL;
  ELSE
    legacy_write :=
      (NEW."paidAmount", NEW."refundedAmount") IS DISTINCT FROM (OLD."paidAmount", OLD."refundedAmount")
      AND (NEW."paidAmountMinor", NEW."refundedAmountMinor")
        IS NOT DISTINCT FROM (OLD."paidAmountMinor", OLD."refundedAmountMinor");
  END IF;

  IF legacy_write THEN
    NEW."paidAmountMinor" := NEW."paidAmount"::bigint * factor;
    NEW."refundedAmountMinor" := NEW."refundedAmount"::bigint * factor;
  ELSE
    NEW."paidAmount" := "money_to_legacy"(NEW."paidAmountMinor", factor);
    NEW."refundedAmount" := "money_to_legacy"(NEW."refundedAmountMinor", factor);
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER "money_sync"
  BEFORE INSERT OR UPDATE OF "paidCurrency", "paidAmount", "refundedAmount", "paidAmountMinor", "refundedAmountMinor"
  ON "Payment" FOR EACH ROW EXECUTE FUNCTION "money_sync_payment"();

-- PaymentAttempt and PaymentEvent ---------------------------------------------

ALTER TABLE "PaymentAttempt" ADD COLUMN "amountMinor" BIGINT;
UPDATE "PaymentAttempt" SET "amountMinor" = "amount"::bigint * "money_factor"("currency");
ALTER TABLE "PaymentAttempt"
  ALTER COLUMN "amountMinor" SET NOT NULL,
  ALTER COLUMN "amount" SET DEFAULT 0;

-- An event amount without a currency is in the currency of its attempt.
ALTER TABLE "PaymentEvent" ADD COLUMN "amountMinor" BIGINT;
UPDATE "PaymentEvent" e
SET "amountMinor" = e."amount"::bigint * "money_factor"(COALESCE(e."currency", a."currency"))
FROM "PaymentAttempt" a
WHERE a."id" = e."attemptId" AND e."amount" IS NOT NULL;

CREATE FUNCTION "money_sync_amount"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  factor INTEGER;
  legacy_write BOOLEAN;
BEGIN
  IF TG_TABLE_NAME = 'PaymentEvent' AND NEW."currency" IS NULL THEN
    SELECT "money_factor"(a."currency") INTO factor FROM "PaymentAttempt" a
      WHERE a."id" = (to_jsonb(NEW) ->> 'attemptId');
  ELSE
    factor := "money_factor"(NEW."currency");
  END IF;

  IF TG_OP = 'INSERT' THEN
    legacy_write := NEW."amountMinor" IS NULL;
  ELSE
    legacy_write := NEW."amount" IS DISTINCT FROM OLD."amount"
      AND NEW."amountMinor" IS NOT DISTINCT FROM OLD."amountMinor";
  END IF;

  IF legacy_write THEN
    NEW."amountMinor" := NEW."amount"::bigint * factor;
  ELSE
    NEW."amount" := "money_to_legacy"(NEW."amountMinor", factor);
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER "money_sync"
  BEFORE INSERT OR UPDATE OF "currency", "amount", "amountMinor"
  ON "PaymentAttempt" FOR EACH ROW EXECUTE FUNCTION "money_sync_amount"();

CREATE TRIGGER "money_sync"
  BEFORE INSERT OR UPDATE OF "currency", "amount", "amountMinor"
  ON "PaymentEvent" FOR EACH ROW EXECUTE FUNCTION "money_sync_amount"();
