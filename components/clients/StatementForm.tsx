import { Download } from "lucide-react";

import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { SelectField, TextField } from "@/components/ui/Field";
import type { Translate } from "@/lib/i18n";

type StatementFormProps = {
  /** The endpoint that answers with the PDF. */
  action: string;
  /** Signed link token, for the client's own page. */
  token?: string;
  currencies: string[];
  /** Chosen first when the client was billed in it. */
  currency: string;
  from: string;
  to: string;
  t: Translate;
};

/** A plain GET form: the browser opens the statement PDF in a new tab. */
export function StatementForm({ action, token, currencies, currency, from, to, t }: StatementFormProps) {
  return (
    <Card>
      <CardHeader title={t("statement.title")} />
      <CardBody>
        <form action={action} method="get" target="_blank" className="flex flex-wrap items-end gap-3">
          {token ? <input type="hidden" name="token" value={token} /> : null}
          <TextField label={t("statement.from")} name="from" type="date" required defaultValue={from} />
          <TextField label={t("statement.to")} name="to" type="date" required defaultValue={to} />
          {currencies.length > 1 ? (
            <SelectField label={t("documents.currency")} name="currency" defaultValue={currencies.includes(currency) ? currency : currencies[0]}>
              {currencies.map((code) => (
                <option key={code}>{code}</option>
              ))}
            </SelectField>
          ) : (
            <input type="hidden" name="currency" value={currencies[0] ?? currency} />
          )}
          <Button type="submit" variant="secondary" icon={<Download className="size-4" aria-hidden />}>
            {t("statement.download")}
          </Button>
        </form>
      </CardBody>
    </Card>
  );
}
