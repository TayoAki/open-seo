import { Check, CircleAlert, Loader2 } from "lucide-react";
import type { SaveState } from "@/client/features/content/useArticleAutosave";

const LABELS: Record<SaveState, string> = {
  idle: "",
  saving: "Saving…",
  saved: "Saved",
  error: "Not saved",
};

export function SaveIndicator({ state }: { state: SaveState }) {
  if (state === "idle") return null;

  return (
    <span
      // Assertive only for the failure: a screen reader shouldn't narrate every
      // routine save, but silently losing edits must be announced.
      role="status"
      aria-live={state === "error" ? "assertive" : "polite"}
      className={`flex items-center gap-1.5 text-xs ${
        state === "error" ? "text-error" : "text-base-content/60"
      }`}
    >
      {state === "saving" && <Loader2 className="size-3.5 animate-spin" />}
      {state === "saved" && <Check className="size-3.5" />}
      {state === "error" && <CircleAlert className="size-3.5" />}
      {LABELS[state]}
    </span>
  );
}
