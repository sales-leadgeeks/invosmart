import type { Metadata } from "next";

import { LegalPage } from "@/components/site/LegalPage";
import { getLocale } from "@/lib/i18n/server";
import { TERMS_OF_SERVICE } from "@/lib/legal/terms";

export async function generateMetadata(): Promise<Metadata> {
  const { title, summary } = TERMS_OF_SERVICE[await getLocale()];
  return { title, description: summary };
}

export default function TermsPage() {
  return <LegalPage document={TERMS_OF_SERVICE} />;
}
