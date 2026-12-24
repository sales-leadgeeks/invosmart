import type { Metadata } from "next";

import { LegalPage } from "@/components/site/LegalPage";
import { getLocale } from "@/lib/i18n/server";
import { TERMS_OF_SERVICE } from "@/lib/legal/terms";
import { publicPageMetadata } from "@/lib/site-metadata";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  const { title, summary } = TERMS_OF_SERVICE[locale];
  return { title, ...publicPageMetadata({ path: "/terms", title, description: summary, locale }) };
}

export default function TermsPage() {
  return <LegalPage document={TERMS_OF_SERVICE} />;
}
