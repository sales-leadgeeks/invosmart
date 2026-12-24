import { useToast } from "@/context/ToastContext";
import { useTranslation } from "@/lib/i18n";

/** Copies text and says whether it worked: browsers can refuse the clipboard. */
export const useCopy = () => {
  const { t } = useTranslation();
  const { notify } = useToast();
  return async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      notify({ title: t("common.copied"), variant: "success" });
    } catch {
      notify({ title: t("common.copyFailed"), variant: "error" });
    }
  };
};
