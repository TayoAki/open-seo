import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { History, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { getStandardErrorMessage } from "@/client/lib/error-messages";
import { articleRevisionsQueryOptions } from "@/client/features/content/contentQueries";
import { restoreArticleRevision } from "@/serverFunctions/content";
import type { ArticleAuthor } from "@/types/schemas/content";

const AUTHOR_LABELS: Record<ArticleAuthor, string> = {
  user: "You",
  agent: "SAM",
  mcp: "Agent (MCP)",
};

export function ArticleHistoryPanel({
  projectId,
  articleId,
}: {
  projectId: string;
  articleId: string;
}) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const container = useRef<HTMLDivElement>(null);

  // A state-driven panel has to handle dismissal itself; the focus-based
  // dropdown this replaced got Escape and click-away from the browser.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      // `target` is EventTarget; only a Node can be inside the panel, and
      // anything else (there is none in practice) counts as outside.
      const inside =
        target instanceof globalThis.Node &&
        container.current?.contains(target);
      if (!inside) setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open]);

  const { data, isPending } = useQuery({
    ...articleRevisionsQueryOptions(projectId, articleId),
    // Only fetched while the panel is open; history is rarely looked at and
    // polling it would compete with autosave.
    enabled: open,
  });

  const restore = useMutation({
    mutationFn: (seq: number) =>
      restoreArticleRevision({ data: { projectId, articleId, seq } }),
    onSuccess: () => {
      // The editor holds the document in ProseMirror state, so a reload is the
      // honest way to show a restored version rather than patching around it.
      window.location.reload();
    },
    onError: (error) => toast.error(getStandardErrorMessage(error)),
  });

  // Visibility is driven by state rather than daisyUI's focus-based dropdown:
  // the panel re-renders when its query resolves, and a focus-only dropdown
  // closes itself the moment that happens.
  return (
    <div className="relative" ref={container}>
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        aria-label="Version history"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <History className="size-4" />
        History
      </button>
      {!open ? null : (
        <div className="absolute right-0 top-full z-20 mt-1 max-h-96 w-80 overflow-y-auto rounded-box border border-base-300 bg-base-100 p-2 shadow-lg">
          {isPending ? (
            <div className="p-4 text-center">
              <span className="loading loading-spinner loading-sm" />
            </div>
          ) : !data || data.length === 0 ? (
            <p className="p-4 text-center text-sm text-base-content/60">
              No history yet.
            </p>
          ) : (
            <ul className="menu menu-sm">
              {data.map((revision) => (
                <li key={revision.id}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-medium">
                        {revision.label ?? `Edit ${revision.seq}`}
                      </p>
                      <p className="text-xs text-base-content/60">
                        {AUTHOR_LABELS[revision.author]} ·{" "}
                        {new Date(revision.createdAt).toLocaleString()}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-ghost btn-xs"
                      aria-label={`Restore version ${revision.seq}`}
                      disabled={restore.isPending}
                      onClick={() => {
                        queryClient.cancelQueries().catch(() => {});
                        restore.mutate(revision.seq);
                      }}
                    >
                      <RotateCcw className="size-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
