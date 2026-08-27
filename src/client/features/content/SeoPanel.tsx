import { useQuery } from "@tanstack/react-query";
import { Check, CircleAlert, CircleHelp, Link2, X } from "lucide-react";
import { articleScoreQueryOptions } from "@/client/features/content/contentQueries";
import type { CheckStatus } from "@/shared/content/seoScore";

const STATUS_ICON = {
  pass: Check,
  warn: CircleAlert,
  fail: X,
  unknown: CircleHelp,
} as const;

const STATUS_CLASS: Record<CheckStatus, string> = {
  pass: "text-success",
  warn: "text-warning",
  fail: "text-error",
  unknown: "text-base-content/40",
};

function scoreTone(score: number) {
  if (score >= 80) return "text-success";
  if (score >= 50) return "text-warning";
  return "text-error";
}

export function SeoPanel({
  projectId,
  articleId,
}: {
  projectId: string;
  articleId: string;
}) {
  const { data, isPending } = useQuery(
    articleScoreQueryOptions(projectId, articleId),
  );

  if (isPending) {
    return (
      <aside className="w-72 shrink-0 p-4">
        <span className="loading loading-spinner loading-sm" />
      </aside>
    );
  }

  if (!data) return null;

  return (
    <aside className="w-72 shrink-0 space-y-4 p-4">
      <div className="rounded-lg border border-base-300 bg-base-100 p-4 text-center">
        {data.score === null ? (
          <p className="text-sm text-base-content/60">Nothing to score yet</p>
        ) : (
          <>
            <p className={`text-3xl font-semibold ${scoreTone(data.score)}`}>
              {data.score}
              <span className="text-base font-normal text-base-content/50">
                /100
              </span>
            </p>
            <p className="mt-1 text-xs text-base-content/60">
              {data.wordCount.toLocaleString()} words
            </p>
          </>
        )}
        {data.primaryKeyword && (
          <p className="mt-2 truncate text-sm" title={data.primaryKeyword}>
            Target: <span className="font-medium">{data.primaryKeyword}</span>
          </p>
        )}
      </div>

      <ul className="space-y-2">
        {data.checks.map((check) => {
          const Icon = STATUS_ICON[check.status];
          return (
            <li key={check.id} className="flex gap-2 text-sm">
              <Icon
                className={`mt-0.5 size-4 shrink-0 ${STATUS_CLASS[check.status]}`}
                aria-hidden
              />
              <div className="min-w-0">
                <p className="font-medium">{check.label}</p>
                <p className="text-xs text-base-content/60">{check.detail}</p>
              </div>
            </li>
          );
        })}
      </ul>

      <div>
        <h3 className="mb-2 flex items-center gap-1.5 text-sm font-medium">
          <Link2 className="size-4" />
          Link suggestions
        </h3>
        {data.linkSuggestions === null ? (
          <p className="text-xs text-base-content/60">
            Run a site audit to get internal link suggestions from your own
            pages.
          </p>
        ) : data.linkSuggestions.length === 0 ? (
          <p className="text-xs text-base-content/60">
            No further pages to link to.
          </p>
        ) : (
          <ul className="space-y-1.5">
            {data.linkSuggestions.map((page) => (
              <li key={page.url} className="text-xs">
                <p className="truncate font-medium" title={page.title ?? ""}>
                  {page.title ?? page.url}
                </p>
                <p className="truncate text-base-content/50" title={page.url}>
                  {page.url}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </aside>
  );
}
