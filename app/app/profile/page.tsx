import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";

import { PageHeader } from "@/components/ui/Section";
import { isTwoFactorAvailable } from "@/lib/auth/two-factor";
import { db } from "@/lib/db";
import { isEmailConfigured } from "@/lib/email/send";
import { getI18n } from "@/lib/i18n/server";
import { authOptions } from "@/server/auth";
import { closedRecordYears } from "@/lib/retention/purge";
import { loadOwnedWorkspaces } from "@/lib/workspace-closing";

import { DataSettings } from "./DataSettings";
import { EmailSettings } from "./EmailSettings";
import { PasswordSettings } from "./PasswordSettings";
import { ProfileSettings } from "./ProfileSettings";
import { SessionSettings, type SignIn } from "./SessionSettings";
import { TwoFactorSettings } from "./TwoFactorSettings";

const RECENT_SIGN_INS = 5;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("account.title") };
}

const loadRecentSignIns = async (userId: string): Promise<SignIn[]> => {
  const entries = await db.auditLog.findMany({
    where: { userId, action: "AUTH_LOGIN_SUCCESS" },
    orderBy: { createdAt: "desc" },
    take: RECENT_SIGN_INS,
    select: { id: true, createdAt: true, ipAddress: true, details: true },
  });
  return entries.map(({ id, createdAt, ipAddress, details }) => ({
    id,
    at: createdAt.toISOString(),
    ipAddress,
    provider: (details as { provider?: unknown } | null)?.provider === "google" ? "google" : "credentials",
  }));
};

export default async function AccountPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/auth/login");
  const { t } = await getI18n();
  const [account, signIns, owned] = await Promise.all([
    db.user.findUniqueOrThrow({
      where: { id: session.user.id },
      select: {
        name: true,
        email: true,
        password: true,
        emailVerifiedAt: true,
        twoFactorEnabledAt: true,
        _count: { select: { recoveryCodes: true } },
      },
    }),
    loadRecentSignIns(session.user.id),
    loadOwnedWorkspaces(db, session.user.id),
  ]);
  const hasPassword = account.password !== null;

  return (
    <>
      <PageHeader title={t("account.title")} description={t("account.description")} />
      <div className="grid items-start gap-x-12 gap-y-10 xl:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-10">
          <ProfileSettings name={account.name ?? ""} />
          <EmailSettings
            email={account.email}
            verified={account.emailVerifiedAt !== null}
            hasPassword={hasPassword}
            emailConfigured={isEmailConfigured()}
          />
          {hasPassword ? (
            <TwoFactorSettings
              enabledAt={account.twoFactorEnabledAt?.toISOString() ?? null}
              codesLeft={account._count.recoveryCodes}
              available={isTwoFactorAvailable()}
            />
          ) : null}
        </div>
        <div className="flex min-w-0 flex-col gap-10">
          <PasswordSettings hasPassword={hasPassword} email={account.email} />
          <SessionSettings signIns={signIns} />
          <DataSettings identity={{ email: account.email, hasPassword }} {...owned} recordYears={closedRecordYears()} />
        </div>
      </div>
    </>
  );
}
