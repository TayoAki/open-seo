import { ArticleAgentRepository } from "@/server/features/content/repositories/ArticleAgentRepository";

// The bridge between what the agent learned and what the SEO panel shows.
// Findings are stored as normalized rows, so this layer is the only place that
// knows how a stored string maps back to a typed fact.

type ArticleResearch = {
  serpAverageWordCount: number | null;
  competitorHeadings: string[];
};

const EMPTY: ArticleResearch = {
  serpAverageWordCount: null,
  competitorHeadings: [],
};

async function getResearch(articleId: string): Promise<ArticleResearch> {
  const rows = await ArticleAgentRepository.listFindings(articleId);
  if (rows.length === 0) return EMPTY;

  const average = rows.find(
    (row) => row.kind === "serp_average_word_count",
  )?.value;
  const parsed = average === undefined ? Number.NaN : Number(average);

  return {
    // A finding row is free text; a value that is not a positive number means
    // the check stays "unknown" rather than scoring against nonsense.
    serpAverageWordCount:
      Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : null,
    competitorHeadings: rows
      .filter((row) => row.kind === "competitor_heading")
      .map((row) => row.value),
  };
}

async function recordResearch(
  articleId: string,
  research: { serpAverageWordCount?: number; competitorHeadings?: string[] },
) {
  if (research.serpAverageWordCount !== undefined) {
    await ArticleAgentRepository.replaceFindings(
      articleId,
      "serp_average_word_count",
      [String(Math.round(research.serpAverageWordCount))],
    );
  }
  if (research.competitorHeadings !== undefined) {
    await ArticleAgentRepository.replaceFindings(
      articleId,
      "competitor_heading",
      // Dedupe and drop blanks: the agent reports what it read, and the same
      // heading appearing on three ranking pages is one fact, not three.
      [
        ...new Set(
          research.competitorHeadings
            .map((heading) => heading.trim())
            .filter(Boolean),
        ),
      ],
    );
  }
}

export const ArticleResearchService = { getResearch, recordResearch };
