"use client";

import { useRouter } from "next/navigation";

import { useToast } from "@/context/ToastContext";
import { apiRequest } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

/** Makes a workspace the active one and opens its dashboard: the page on screen may not exist there. */
export const useSwitchWorkspace = () => {
  const { t } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  return async (organizationId: string) => {
    try {
      await apiRequest("/api/workspaces/switch", { method: "POST", body: { organizationId } });
    } catch {
      notify({ title: t("nav.switchWorkspaceFailed"), variant: "error" });
      return;
    }
    router.push("/app/dashboard");
    router.refresh();
  };
};
