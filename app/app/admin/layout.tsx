import type { ReactNode } from "react";

import { OperatorNav } from "@/components/operator/OperatorNav";
import { requirePlatformAdminPage } from "@/lib/devtools/require-platform-admin";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  await requirePlatformAdminPage();
  return (
    <>
      <OperatorNav />
      {children}
    </>
  );
}
