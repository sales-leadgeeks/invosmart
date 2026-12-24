"use client";

import { Download, FileSpreadsheet } from "lucide-react";
import { useState } from "react";

import { Button, ButtonLink } from "@/components/ui/Button";
import { Card, CardBody, CardHeader, Notice } from "@/components/ui/Card";
import { CheckboxField, SelectField } from "@/components/ui/Field";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { useHydrated } from "@/hooks/useHydrated";
import { apiRequest, describeError } from "@/lib/api/client";
import { cn } from "@/lib/cn";
import { useTranslation, type MessageKey } from "@/lib/i18n";
import type { ImportReport } from "@/lib/import/report";
import type { ImportPreview } from "@/lib/import/route";

import { ImportResults } from "./ImportResults";

export type ImportKind = "clients" | "invoices";
export type ImportFieldOption = { name: string; required: boolean };

type Options = Pick<ImportPreview, "numbers" | "dates"> & { mapping: Record<string, number>; taxInclusive: boolean };
type Done = { created: number; exists: number; invalid: number; interrupted: boolean };

type ImportWizardProps = { kind: ImportKind; fields: ImportFieldOption[]; taxInclusive?: boolean };

const HINTED = ["currency", "status", "paidOn", "price", "taxRate", "total"];

/**
 * File, columns, check, import. Every step sends the file again: the server
 * keeps nothing in between, and nothing is written before the last step.
 */
export function ImportWizard({ kind, fields, taxInclusive = false }: ImportWizardProps) {
  const { t, format } = useTranslation();
  const hydrated = useHydrated();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [options, setOptions] = useState<Options | null>(null);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [busy, setBusy] = useState<"preview" | "check" | "import" | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const request = <Result,>(mode: string, content: File, chosen?: Options) => {
    const body = new FormData();
    body.set("mode", mode);
    body.set("file", content);
    if (chosen && preview) body.set("options", JSON.stringify({ headers: preview.headers, ...chosen }));
    return apiRequest<Result>(`/api/${kind}/import`, { method: "POST", body });
  };
  const run = async (step: "preview" | "check" | "import", action: () => Promise<void>) => {
    setBusy(step);
    setError(null);
    try {
      await action();
    } catch (failure) {
      setError(describeError(failure, t));
    } finally {
      setBusy(null);
    }
  };

  const choose = (chosen: File | undefined) => {
    if (!chosen) return;
    setFile(chosen);
    setPreview(null);
    setReport(null);
    setDone(null);
    void run("preview", async () => {
      const result = await request<ImportPreview>("preview", chosen);
      setPreview(result);
      setOptions({ mapping: result.mapping as Record<string, number>, numbers: result.numbers, dates: result.dates, taxInclusive });
    });
  };
  const change = (changes: Partial<Options>) => {
    setOptions((current) => current && { ...current, ...changes });
    setReport(null);
  };
  const map = (field: string, column: string) => {
    if (!options) return;
    const others = Object.fromEntries(Object.entries(options.mapping).filter(([name]) => name !== field));
    change({ mapping: column === "" ? others : { ...others, [field]: Number(column) } });
  };
  const check = () => run("check", async () => setReport(await request<ImportReport>("check", file!, options!)));
  const start = () =>
    run("import", async () => {
      let created = 0;
      let result: ImportReport;
      setProgress(0);
      // A large file takes several requests; each goes on where the last one ended.
      do {
        result = await request<ImportReport>("import", file!, options!);
        created += result.created ?? 0;
        setProgress(created);
      } while (result.remaining && result.created && !result.interrupted);
      setDone({ created, exists: report?.counts.exists ?? 0, invalid: result.counts.invalid, interrupted: Boolean(result.remaining) });
    });
  const reset = () => {
    setFile(null);
    setPreview(null);
    setReport(null);
    setDone(null);
  };

  if (done) {
    return (
      <Card>
        <CardHeader title={t("imports.done.title")} />
        <CardBody className="flex flex-col gap-4">
          <ul className="text-sm" role="status">
            <li className="font-medium">{t("imports.done.created", { count: format.number(done.created) })}</li>
            <li className="text-muted">{t("imports.done.exists", { count: format.number(done.exists) })}</li>
            <li className="text-muted">{t("imports.done.invalid", { count: format.number(done.invalid) })}</li>
          </ul>
          {done.interrupted ? <Notice tone="danger">{t("imports.done.interrupted")}</Notice> : null}
          <div className="flex flex-wrap gap-2">
            <ButtonLink href={`/app/${kind}`}>{t(`imports.${kind}.list`)}</ButtonLink>
            <Button variant="secondary" onClick={reset}>
              {t("imports.done.another")}
            </Button>
          </div>
        </CardBody>
      </Card>
    );
  }

  const priced = kind === "invoices" && options?.mapping.price !== undefined;
  return (
    <div className="flex flex-col gap-5">
      <Card>
        <CardHeader title={t("imports.file.title")} />
        <CardBody className="flex flex-col gap-4">
          <p className="max-w-3xl text-sm">{t(`imports.${kind}.format`)}</p>
          {kind === "invoices" ? <p className="max-w-3xl text-sm text-muted">{t("imports.invoices.reminders")}</p> : null}
          <div className="flex flex-wrap items-center gap-3">
            <label
              className={cn(
                "inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg px-4 text-sm font-medium has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary-ink",
                file ? "border border-line bg-surface hover:bg-raised" : "bg-primary-fill text-on-primary hover:brightness-110",
                busy && "pointer-events-none opacity-60",
              )}
            >
              <FileSpreadsheet className="size-4" aria-hidden />
              {t(file ? "imports.file.change" : "imports.file.choose")}
              <input
                type="file"
                accept=".csv,text/csv,text/plain"
                disabled={!hydrated || busy !== null}
                className="sr-only"
                onChange={(event) => {
                  choose(event.target.files?.[0]);
                  event.target.value = "";
                }}
              />
            </label>
            <a href={`/examples/${kind}-${format.locale}.csv`} download className="inline-flex min-h-10 items-center gap-2 px-1 text-sm text-primary-ink underline-offset-2 hover:underline">
              <Download className="size-4" aria-hidden />
              {t("imports.file.example")}
            </a>
          </div>
          <p className="text-sm text-muted" role="status">
            {busy === "preview" ? t("imports.file.reading") : file && preview ? t("imports.file.chosen", { name: file.name, rows: format.number(preview.rowCount) }) : t("imports.file.limits")}
          </p>
          {error && !preview ? <Notice tone="danger">{error}</Notice> : null}
        </CardBody>
      </Card>

      {preview && options ? (
        <Card>
          <CardHeader title={t("imports.columns.title")} description={t("imports.columns.description")} />
          <CardBody className="flex flex-col gap-5">
            {kind === "invoices" ? (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <SelectField label={t("imports.columns.numbers")} value={options.numbers} onChange={(event) => change({ numbers: event.target.value as Options["numbers"] })}>
                  <option value="comma">{t("imports.columns.numbersComma")}</option>
                  <option value="point">{t("imports.columns.numbersPoint")}</option>
                </SelectField>
                <SelectField
                  label={t("imports.columns.dates")}
                  hint={t("imports.columns.datesHint")}
                  value={options.dates}
                  onChange={(event) => change({ dates: event.target.value as Options["dates"] })}
                >
                  <option value="dmy">{t("imports.columns.datesDmy")}</option>
                  <option value="mdy">{t("imports.columns.datesMdy")}</option>
                </SelectField>
                {priced ? (
                  <CheckboxField className="lg:pt-8" label={t("imports.columns.taxInclusive")} checked={options.taxInclusive} onChange={(event) => change({ taxInclusive: event.target.checked })} />
                ) : null}
              </div>
            ) : null}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {fields.map(({ name, required }) => (
                <SelectField
                  key={name}
                  label={t(`imports.fields.${name}` as MessageKey)}
                  optionalLabel={required ? undefined : t("common.optional")}
                  hint={kind === "invoices" && HINTED.includes(name) ? t(`imports.hints.${name}` as MessageKey) : undefined}
                  value={options.mapping[name] ?? ""}
                  onChange={(event) => map(name, event.target.value)}
                >
                  <option value="">{t("imports.columns.notInFile")}</option>
                  {preview.headers.map((header, column) => (
                    <option key={column} value={column}>
                      {header || `(${column + 1})`}
                    </option>
                  ))}
                </SelectField>
              ))}
            </div>
          </CardBody>
          <p className="border-t border-line px-4 pt-4 text-sm font-medium sm:px-5">{t("imports.columns.sample")}</p>
          <Table label={t("imports.columns.sample")}>
            <thead>
              <tr>
                {preview.headers.map((header, column) => (
                  <Th key={column}>{header || `(${column + 1})`}</Th>
                ))}
              </tr>
            </thead>
            <tbody>
              {preview.sample.map((cells, index) => (
                <Tr key={index}>
                  {cells.map((cell, column) => (
                    <Td key={column} className="max-w-60 truncate whitespace-nowrap">
                      {cell}
                    </Td>
                  ))}
                </Tr>
              ))}
            </tbody>
          </Table>
          <CardBody className="flex flex-col gap-4 border-t border-line">
            {error && !report ? <Notice tone="danger">{error}</Notice> : null}
            <Button className="self-end" variant={report ? "secondary" : "primary"} loading={busy === "check"} disabled={busy !== null} onClick={() => void check()}>
              {t("imports.columns.check")}
            </Button>
          </CardBody>
        </Card>
      ) : null}

      {report ? (
        <ImportResults
          kind={kind}
          report={report}
          error={error}
          importing={busy === "import"}
          progress={progress}
          onImport={() => void start()}
        />
      ) : null}
    </div>
  );
}
