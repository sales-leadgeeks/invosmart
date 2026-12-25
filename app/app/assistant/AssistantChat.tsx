"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/Button";
import { ConfirmActionDialog } from "@/components/ui/ConfirmActionDialog";
import { TextAreaField } from "@/components/ui/Field";
import { EmptyState, Notice, Section } from "@/components/ui/Section";
import { useToast } from "@/context/ToastContext";
import { apiRequest, describeError } from "@/lib/api/client";
import type { ActionView, MessageView } from "@/lib/assistant/chat";
import { cn } from "@/lib/cn";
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
    <Section className="flex max-w-4xl flex-col gap-5">
      {empty ? (
          <EmptyState
            title={t("assistant.empty")}
            action={
              <ul className="flex flex-wrap gap-2">
                {SUGGESTIONS.filter((key) => canWrite || key !== "draft").map((key) => (
                  <li key={key}>
                    <Button size="sm" variant="secondary" className="whitespace-normal! py-1.5! text-left" onClick={() => void ask(t(`assistant.suggestions.${key}`))}>
                      {t(`assistant.suggestions.${key}`)}
                    </Button>
                  </li>
                ))}
              </ul>
            }
          />
      ) : null}
      <ol aria-live="polite" className="flex flex-col gap-4 empty:hidden">
        {messages.map((message) => (
          <Message key={message.id} role={message.role} content={message.content}>
            {message.action ? <ProposalCard action={message.action} onChange={update} /> : null}
          </Message>
        ))}
        {pending === null ? null : (
          <>
            <Message role="user" content={pending} />
            <li className="px-1 text-muted">{t("assistant.thinking")}…</li>
          </>
        )}
      </ol>
      {error ? <Notice tone="danger">{error}</Notice> : null}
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
          <Button type="submit" loading={pending !== null} disabled={!text.trim()}>
            {t("assistant.send")}
          </Button>
          {messages.length > 0 ? (
            <Button variant="ghost" onClick={() => setClearing(true)}>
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
    </Section>
  );
}

/** Text only: what the model writes is never turned into links, images or markup. */
function Message({ role, content, children }: { role: MessageView["role"]; content: string; children?: React.ReactNode }) {
  const { t } = useTranslation();
  const own = role === "user";
  return (
    // A question is a small raised card on the side of whoever asked; its answer lies in the sheet.
    <li className={own ? "ls-card ml-auto w-fit max-w-[85%] px-5 py-3 [--r:20px]" : "ls-well flex flex-col gap-4 p-4 sm:p-5"}>
      <div>
        <span className="sr-only">{t(own ? "assistant.you" : "assistant.assistant")}: </span>
        <p className={cn("max-w-[68ch] whitespace-pre-wrap break-words", own && "font-semibold")}>{content}</p>
      </div>
      {children}
    </li>
  );
}
