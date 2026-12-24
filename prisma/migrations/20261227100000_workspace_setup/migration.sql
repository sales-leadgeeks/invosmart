-- How clients can pay outside the online checkout, printed on open invoices.
ALTER TABLE "Organization" ADD COLUMN "paymentInstructions" TEXT;

-- Someone hid the setup checklist on the dashboard.
ALTER TABLE "Organization" ADD COLUMN "setupSkipped" BOOLEAN NOT NULL DEFAULT false;
