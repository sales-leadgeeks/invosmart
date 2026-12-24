"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { useToast } from "@/context/ToastContext";
import { describeError } from "@/lib/api/client";
import { useTranslation } from "@/lib/i18n";

/** Runs one request at a time, says how it went and reloads what the server renders. */
export const useOperatorAction = () => {
  const { t } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);

  const run = async <Result>(name: string, request: () => Promise<Result>, message: (result: Result) => string): Promise<boolean> => {
    setBusy(name);
    try {
      notify({ title: message(await request()), variant: "success" });
      router.refresh();
      return true;
    } catch (failure) {
      notify({ title: describeError(failure, t), variant: "error" });
      return false;
    } finally {
      setBusy(null);
    }
  };
  return { busy, run };
};
