"use client";

import { SendHorizontal, Sparkles, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/Button";
import { Card, EmptyState, Notice } from "@/components/ui/Card";
import { ConfirmActionDialog } from "@/components/ui/ConfirmActionDialog";
import { TextAreaField } from "@/components/ui/Field";
import { useToast } from "@/context/ToastContext";
import { apiRequest, describeError } from "@/lib/api/client";
import type { ActionView, MessageView } from "@/lib/assistant/chat";
import { useTranslation } from "@/lib/i18n";

import { ProposalCard } from "./ProposalCard";

const SUGGESTIONS = ["overdue", "month", "expected", "draft"] as const;
const MAX_LENGTH = 2_000;

export function AssistantChat({ initial, canWrite }: { initial: MessageView[]; canWrite: boolean }) {
  const { t } = useTranslation();
  const { notify } = useToast();
  const [messages, setMessages] = useState(initial);
  const [text, setText] = useState("");
  /** The question that is being answered. */
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const empty = messages.length === 0 && pending === null;

  useEffect(() => {
    if (!empty) end.current?.scrollIntoView({ block: "nearest" });
  }, [empty, messages.length, pending]);

  const ask = async (question: string) => {
    if (pending !== null) return;
    setPending(question);
    setError(null);
    setText("");
    try {
      const answered = await apiRequest<MessageView[]>("/api/assistant", { method: "POST", body: { message: question } });
      setMessages((current) => [...current, ...answered]);
    } catch (failure) {
      setError(describeError(failure, t));
      // So that nothing has to be typed again.
      setText(question);
    } finally {
      setPending(null);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (text.trim()) void ask(text.trim());
  };

  const clear = async () => {
    try {
      await apiRequest("/api/assistant", { method: "DELETE" });
      setMessages([]);
      notify({ title: t("assistant.cleared"), variant: "success" });
    } catch (failure) {
      notify({ title: describeError(failure, t), variant: "error" });
    } finally {
      setClearing(false);
    }
  };

  const update = (action: ActionView) => setMessages((current) => current.map((message) => (message.action?.id === action.id ? { ...message, action } : message)));

  return (
    <div className="flex flex-col gap-4">
      {empty ? (
        <Card>
          <EmptyState
            icon={<Sparkles aria-hidden />}
            title={t("assistant.empty")}
            action={
              <ul className="flex flex-wrap justify-center gap-2">
                {SUGGESTIONS.filter((key) => canWrite || key !== "draft").map((key) => (
                  <li key={key}>
                    <Button size="sm" variant="secondary" onClick={() => void ask(t(`assistant.suggestions.${key}`))}>
                      {t(`assistant.suggestions.${key}`)}
                    </Button>
                  </li>
                ))}
              </ul>
            }
          />
        </Card>
      ) : null}
      <ol aria-live="polite" className="flex flex-col gap-4">
        {messages.map((message) => (
          <Message key={message.id} role={message.role} content={message.content}>
            {message.action ? <ProposalCard action={message.action} onChange={update} /> : null}
          </Message>
        ))}
        {pending === null ? null : (
          <>
            <Message role="user" content={pending} />
            <li className="animate-pulse text-sm text-muted motion-reduce:animate-none">{t("assistant.thinking")}…</li>
          </>
        )}
      </ol>
      {error ? (
        <div role="alert">
          <Notice tone="danger">{error}</Notice>
        </div>
      ) : null}
      <div ref={end} className="scroll-mb-24" />
      <form onSubmit={submit} className="flex flex-col gap-3">
        <TextAreaField
          label={t("assistant.label")}
          placeholder={t("assistant.placeholder")}
          hint={t("assistant.hint")}
          rows={2}
          maxLength={MAX_LENGTH}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            // Enter sends, as in other chats; Shift+Enter starts a line.
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            if (text.trim()) void ask(text.trim());
          }}
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button type="submit" loading={pending !== null} disabled={!text.trim()} icon={<SendHorizontal className="size-4" aria-hidden />}>
            {t("assistant.send")}
          </Button>
          {messages.length > 0 ? (
            <Button variant="ghost" icon={<Trash2 className="size-4" aria-hidden />} onClick={() => setClearing(true)}>
              {t("assistant.clear")}
            </Button>
          ) : null}
        </div>
      </form>
      <ConfirmActionDialog
        open={clearing}
        title={t("assistant.clearTitle")}
        description={t("assistant.clearDescription")}
        confirmLabel={t("assistant.clear")}
        confirmTone="destructive"
        onConfirm={() => void clear()}
        onClose={() => setClearing(false)}
      />
    </div>
  );
}

/** Text only: what the model writes is never turned into links, images or markup. */
function Message({ role, content, children }: { role: MessageView["role"]; content: string; children?: React.ReactNode }) {
  const { t } = useTranslation();
  const own = role === "user";
  return (
    <li className={own ? "flex justify-end" : "flex flex-col gap-3"}>
      <div className={own ? "max-w-[85%] rounded-lg bg-primary/15 px-4 py-2.5" : "max-w-full"}>
        <span className="sr-only">{t(own ? "assistant.you" : "assistant.assistant")}: </span>
        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{content}</p>
      </div>
      {children}
    </li>
  );
}
