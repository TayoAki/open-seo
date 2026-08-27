import { useMutation, useQuery } from "@tanstack/react-query";
import { AlertTriangle, Check, X } from "lucide-react";
import { toast } from "sonner";
import {
  articleProposalsQueryOptions,
  invalidateArticleProposals,
} from "@/client/features/content/contentQueries";
import { getStandardErrorMessage } from "@/client/lib/error-messages";
import {
  applyArticleProposal,
  discardArticleProposal,
} from "@/serverFunctions/content";
import { diffParts } from "@/shared/content/editDiff";

function Diff({ before, after }: { before: string; after: string }) {
  return (
    <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
      {diffParts(before, after).map((part, index) => (
        <span
          key={index}
          className={
            part.kind === "added"
              ? "bg-success/20 text-success-content"
              : part.kind === "removed"
                ? "bg-error/20 line-through opacity-70"
                : ""
          }
        >
          {part.value}
        </span>
      ))}
    </p>
  );
}

/**
 * Pending suggestions for the document, shown as diffs.
 *
 * This is the gate the spec asks for: the agent never edits existing prose
 * directly, so every rewrite arrives here and changes nothing until accepted.
 */
export function EditProposals({
  projectId,
  articleId,
  onApplied,
}: {
  projectId: string;
  articleId: string;
  onApplied: () => void;
}) {
  const { data } = useQuery(articleProposalsQueryOptions(projectId, articleId));

  const resolve = useMutation({
    mutationFn: ({
      proposalId,
      action,
    }: {
      proposalId: string;
      action: "apply" | "discard";
    }) =>
      action === "apply"
        ? applyArticleProposal({ data: { projectId, proposalId } })
        : discardArticleProposal({ data: { projectId, proposalId } }),
    onSuccess: (_result, { action }) => {
      invalidateArticleProposals(projectId, articleId);
      if (action === "apply") onApplied();
    },
    onError: (error) => {
      // A stale proposal is expected, not exceptional: the user edited the
      // passage while the agent was drafting against it.
      invalidateArticleProposals(projectId, articleId);
      toast.error(getStandardErrorMessage(error));
    },
  });

  if (!data || data.length === 0) return null;

  return (
    <section className="mx-4 mb-6 space-y-3">
      <h2 className="text-sm font-semibold">Suggested edits ({data.length})</h2>
      {data.map((proposal) => (
        <article
          key={proposal.id}
          className="rounded-lg border border-base-300 bg-base-100 p-3"
        >
          {proposal.reason && (
            <p className="mb-2 text-xs text-base-content/60">
              {proposal.reason}
            </p>
          )}
          <Diff before={proposal.findText} after={proposal.replaceText} />

          {proposal.state !== "applicable" ? (
            <p className="mt-3 flex items-center gap-1.5 text-xs text-warning">
              <AlertTriangle className="size-3.5" />
              {proposal.state === "missing"
                ? "That passage has changed since this was suggested."
                : "That passage appears more than once, so this cannot be applied automatically."}
            </p>
          ) : null}

          <div className="mt-3 flex gap-2">
            <button
              type="button"
              className="btn btn-primary btn-xs"
              disabled={resolve.isPending || proposal.state !== "applicable"}
              onClick={() =>
                resolve.mutate({ proposalId: proposal.id, action: "apply" })
              }
            >
              <Check className="size-3.5" />
              Apply
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-xs"
              disabled={resolve.isPending}
              onClick={() =>
                resolve.mutate({ proposalId: proposal.id, action: "discard" })
              }
            >
              <X className="size-3.5" />
              Discard
            </button>
          </div>
        </article>
      ))}
    </section>
  );
}
