import { useAgent } from "agents/react";
import { useAgentChat } from "@cloudflare/think/react";
import { useEffect, useRef } from "react";
import { Sparkles, X } from "lucide-react";
import { ChatComposer } from "@/client/features/onboarding/OnboardingChatParts";
import {
  ChatMessage,
  humanizeToolLabel,
  messageHasVisibleContent,
} from "@/client/components/chat/ChatMessage";
import { useStickToBottom } from "@/client/components/chat/useStickToBottom";
import { SamSetupGate } from "@/client/features/sam/SamSetupGate";
import { useSamAccess } from "@/client/features/sam/useSamAccess";

const SUGGESTIONS = [
  "Research this keyword and propose an outline",
  "Draft the whole article",
  "What are competitors covering that I'm missing?",
  "Tighten the intro",
];

/**
 * The drafting agent, docked beside the document.
 *
 * The conversation lives in an ArticleAgent Durable Object keyed by the ARTICLE
 * id, so it is the document's working history rather than a chat that happens
 * to be about it — reopening the article reopens the same thread.
 */
export function ArticleAgentPanel({
  projectId,
  articleId,
  onClose,
  onDocumentChanged,
}: {
  projectId: string;
  articleId: string;
  onClose: () => void;
  /** Called when a turn settles, so the editor can pull in what was written. */
  onDocumentChanged: () => void;
}) {
  const access = useSamAccess(projectId);
  const agent = useAgent({ agent: "article-agent", name: articleId });
  const { messages, sendMessage, status } = useAgentChat({ agent });

  const isBusy = status === "submitted" || status === "streaming";
  const tail = messages[messages.length - 1];
  const hasVisibleTail =
    tail?.role === "assistant" && messageHasVisibleContent(tail);
  const { scrollRef, onScroll, pinToBottom } = useStickToBottom(
    messages,
    status,
  );

  const sendText = (text: string) => {
    pinToBottom();
    void sendMessage({ text });
  };

  // The agent writes sections through tools, not through the editor, so the
  // document on screen is stale until we refetch. Refreshing on busy -> idle
  // (rather than on every token) avoids fighting the user's own typing while a
  // turn is still running.
  const wasBusyRef = useRef(false);
  useEffect(() => {
    if (isBusy) {
      wasBusyRef.current = true;
      return;
    }
    if (wasBusyRef.current) {
      wasBusyRef.current = false;
      onDocumentChanged();
    }
  }, [isBusy, onDocumentChanged]);

  return (
    <aside className="flex w-96 shrink-0 flex-col border-l border-base-300 bg-base-100">
      <div className="flex items-center gap-2 border-b border-base-300 px-3 py-2">
        <Sparkles className="size-4 text-primary" />
        <h2 className="flex-1 text-sm font-semibold">Draft with SAM</h2>
        <button
          type="button"
          className="btn btn-ghost btn-xs"
          aria-label="Close drafting panel"
          onClick={onClose}
        >
          <X className="size-4" />
        </button>
      </div>

      {access.showSetupGate ? (
        <div className="overflow-auto p-3">
          <SamSetupGate
            errorMessage={access.errorMessage}
            isRefetching={access.isRefetching}
            onRetry={access.onRetry}
          />
        </div>
      ) : (
        <>
          <div
            ref={scrollRef}
            onScroll={onScroll}
            className="flex-1 overflow-y-auto px-3 py-4"
          >
            <div className="space-y-4">
              {messages.length === 0 && !isBusy ? (
                <div className="space-y-2">
                  <p className="text-sm text-base-content/60">
                    SAM researches the SERP, proposes an outline for you to
                    approve, then drafts section by section.
                  </p>
                  {SUGGESTIONS.map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      className="btn btn-outline btn-sm w-full justify-start text-left font-normal"
                      onClick={() => sendText(suggestion)}
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              ) : (
                messages.map((message, index) => (
                  <ChatMessage
                    key={message.id}
                    message={message}
                    resolveToolLabel={humanizeToolLabel}
                    streaming={isBusy && index === messages.length - 1}
                  />
                ))
              )}
              {isBusy && !hasVisibleTail && (
                <span className="loading loading-dots loading-sm" />
              )}
            </div>
          </div>
          <ChatComposer
            busy={isBusy}
            onSend={sendText}
            placeholder="Ask SAM to research, outline, or draft…"
          />
        </>
      )}
    </aside>
  );
}
