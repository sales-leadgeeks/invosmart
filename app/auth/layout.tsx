import type { Metadata } from "next";
import type { ReactNode } from "react";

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
    <>
      {/* The set of copies that opens behind this sheet. */}
      <span aria-hidden className="copies-behind fixed inset-y-0 right-0 w-2 sm:w-24 lg:w-[22vw]" />
      <SheetPage tools={<LanguageSwitch />}>{children}</SheetPage>
    </>
  );
}
