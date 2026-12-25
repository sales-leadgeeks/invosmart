import { Button } from "@/components/ui/Button";
import { SelectField, TextField } from "@/components/ui/Field";
import { Section, SectionBody, SectionHeader } from "@/components/ui/Section";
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
    <Section>
      <SectionHeader title={t("statement.title")} />
      <SectionBody>
        <form action={action} method="get" target="_blank" className="flex flex-wrap items-stretch gap-2">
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
          <Button type="submit" variant="secondary">
            {t("statement.download")}
          </Button>
        </form>
      </SectionBody>
    </Section>
  );
}
