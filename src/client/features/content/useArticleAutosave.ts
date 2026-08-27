import { useCallback, useEffect, useRef, useState } from "react";
import type { JSONContent } from "@tiptap/core";
import { saveArticleDoc } from "@/serverFunctions/content";
import { invalidateArticleScore } from "@/client/features/content/contentQueries";

export type SaveState = "idle" | "saving" | "saved" | "error";

const AUTOSAVE_DELAY_MS = 800;

/**
 * Debounced document autosave.
 *
 * Saves are serialized: while one request is in flight a newer document is
 * parked in `pending` rather than raced, so the last edit always wins and the
 * server never receives an older doc after a newer one. A save queued during a
 * flight fires as soon as it lands.
 */
export function useArticleAutosave(projectId: string, articleId: string) {
  // Steps recorded since the last successful save. They are the history delta;
  // the document is the canonical write. Cleared only once the save lands, so a
  // failed save does not lose the edits it was carrying.
  const steps = useRef<unknown[]>([]);
  const [state, setState] = useState<SaveState>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlight = useRef(false);
  const pending = useRef<JSONContent | null>(null);

  const flush = useCallback(
    async (doc: JSONContent) => {
      if (inFlight.current) {
        pending.current = doc;
        return;
      }
      inFlight.current = true;
      setState("saving");
      const sending = steps.current;
      steps.current = [];
      try {
        await saveArticleDoc({
          data: { projectId, articleId, doc, steps: sending },
        });
        setState("saved");
        invalidateArticleScore(projectId, articleId);
      } catch {
        // Put the steps back at the FRONT: they happened before anything
        // recorded while this request was in flight, and replay depends on
        // that order.
        steps.current = [...sending, ...steps.current];
        setState("error");
      } finally {
        inFlight.current = false;
        const queued = pending.current;
        pending.current = null;
        if (queued) void flush(queued);
      }
    },
    [projectId, articleId],
  );

  // Latest doc handed to `schedule`, kept so unmount can flush a debounce that
  // has not fired yet.
  const latest = useRef<JSONContent | null>(null);

  const recordSteps = useCallback((recorded: unknown[]) => {
    steps.current.push(...recorded);
  }, []);

  const schedule = useCallback(
    (doc: JSONContent) => {
      latest.current = doc;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        timer.current = null;
        void flush(doc);
      }, AUTOSAVE_DELAY_MS);
    },
    [flush],
  );

  // Navigating away mid-sentence would otherwise drop the debounced edit, so an
  // unfired timer is flushed rather than cleared.
  const flushRef = useRef(flush);
  flushRef.current = flush;
  useEffect(() => {
    return () => {
      if (!timer.current) return;
      clearTimeout(timer.current);
      timer.current = null;
      if (latest.current) void flushRef.current(latest.current);
    };
  }, []);

  return { state, schedule, recordSteps };
}
