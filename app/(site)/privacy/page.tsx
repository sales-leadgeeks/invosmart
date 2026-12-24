import type { Metadata } from "next";

import { LegalPage } from "@/components/site/LegalPage";
import { getLocale } from "@/lib/i18n/server";
import { PRIVACY_POLICY } from "@/lib/legal/privacy";

export async function generateMetadata(): Promise<Metadata> {
  const { title, summary } = PRIVACY_POLICY[await getLocale()];
  return { title, description: summary };
}

export default function PrivacyPage() {
  return <LegalPage document={PRIVACY_POLICY} />;
}
