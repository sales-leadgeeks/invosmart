import type { ReactNode } from "react";

import AppLayout from "@/app/app/layout";
import AdminLayout from "@/app/app/admin/layout";

/** The same shell and navigation as /app/admin. */
export default function DevtoolsLayout({ children }: { children: ReactNode }) {
  return (
    <AppLayout>
      <AdminLayout>{children}</AdminLayout>
    </AppLayout>
  );
}
