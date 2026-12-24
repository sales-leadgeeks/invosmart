import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { LanguageSwitch } from "@/components/auth/LanguageSwitch";

export const metadata: Metadata = {
  // Sign-in and registration opt in; the pages behind emailed links do not.
  robots: { index: false, follow: false },
  // Links from emails carry a token in the address.
  referrer: "no-referrer",
};

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 py-6">
      <header className="flex items-center justify-between">
        <Link href="/" className="text-lg font-semibold tracking-tight">
          InvoSmart
        </Link>
        <LanguageSwitch />
      </header>
      <main className="flex flex-1 flex-col justify-center gap-5 py-8">{children}</main>
    </div>
  );
}
