import type { Metadata } from "next";
import type { ReactNode } from "react";

import { Desk } from "@/components/art/Desk";
import { LanguageSwitch } from "@/components/auth/LanguageSwitch";
import { SheetPage } from "@/components/layout/SheetPage";

export const metadata: Metadata = {
  // Sign-in and registration opt in; the pages behind emailed links do not.
  robots: { index: false, follow: false },
  // Links from emails carry a token in the address.
  referrer: "no-referrer",
};

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <SheetPage tools={<LanguageSwitch />} art={<Desk />}>{children}</SheetPage>
  );
}
