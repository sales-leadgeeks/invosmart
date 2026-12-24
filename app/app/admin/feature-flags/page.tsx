import type { FeatureFlag } from "@prisma/client";
import { Flag } from "lucide-react";
import type { Metadata } from "next";

import { Badge, Card, EmptyState, PageHeader } from "@/components/ui/Card";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { loadOperatorPage } from "@/lib/devtools/operator-page";
import { listFlags, targetIds } from "@/lib/feature-flags";
import type { Translate } from "@/lib/i18n/core";
import { getI18n } from "@/lib/i18n/server";

import { FlagActions } from "./FlagActions";
import { FlagDialog, type EditableFlag } from "./FlagDialog";

const editable = ({ id, key, name, description, enabled, targetTenants, targetUsers }: FeatureFlag): EditableFlag => ({
  id,
  key,
  name,
  description: description ?? "",
  enabled,
  targetTenants: targetIds(targetTenants),
  targetUsers: targetIds(targetUsers),
});

const StateBadge = ({ flag: { enabled, targetTenants, targetUsers }, t }: { flag: EditableFlag; t: Translate }) => {
  const count = targetTenants.length + targetUsers.length;
  if (enabled) return <Badge tone="success">{t("operator.on")}</Badge>;
  return count > 0 ? <Badge tone="info">{t("operator.flags.onFor", { count })}</Badge> : <Badge>{t("operator.off")}</Badge>;
};

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("operator.flags.title") };
}

export default async function FeatureFlagsPage() {
  const { t, format } = await loadOperatorPage();
  const flags = await listFlags();
  return (
    <>
      <PageHeader title={t("operator.flags.title")} description={t("operator.flags.description")} actions={<FlagDialog />} />
      <Card>
        {flags.length === 0 ? (
          <EmptyState icon={<Flag aria-hidden />} title={t("operator.flags.empty")} description={t("operator.flags.emptyHint")} />
        ) : (
          <Table label={t("operator.flags.title")}>
            <thead>
              <tr>
                <Th>{t("operator.flags.flag")}</Th>
                <Th>{t("operator.flags.state")}</Th>
                <Th className="max-md:hidden">{t("operator.flags.updated")}</Th>
              </tr>
            </thead>
            <tbody>
              {flags.map((row) => {
                const flag = editable(row);
                return (
                  <Tr key={flag.id}>
                    <Td className="min-w-44 align-top">
                      <span className="font-medium">{flag.name}</span>
                      <span className="block font-mono text-xs text-muted">{flag.key}</span>
                      {flag.description ? <span className="block max-w-prose text-xs text-muted">{flag.description}</span> : null}
                      <FlagActions flag={flag} />
                    </Td>
                    <Td className="align-top">
                      <StateBadge flag={flag} t={t} />
                    </Td>
                    <Td className="whitespace-nowrap align-top text-muted max-md:hidden">{format.dateTime(row.updatedAt)}</Td>
                  </Tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
