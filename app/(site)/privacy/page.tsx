import type { Metadata } from "next";

import { LegalPage } from "@/components/site/LegalPage";
import { getLocale } from "@/lib/i18n/server";
import { PRIVACY_POLICY } from "@/lib/legal/privacy";
import { publicPageMetadata } from "@/lib/site-metadata";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  const { title, summary } = PRIVACY_POLICY[locale];
  return { title, ...publicPageMetadata({ path: "/privacy", title, description: summary, locale }) };
}

export default function PrivacyPage() {
  return <LegalPage document={PRIVACY_POLICY} />;
}
