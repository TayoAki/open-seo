import { beforeEach, describe, expect, it, vi } from "vitest";
import { ArticleResearchService } from "./ArticleResearchService";
import { ArticleAgentRepository } from "@/server/features/content/repositories/ArticleAgentRepository";

vi.mock(
  "@/server/features/content/repositories/ArticleAgentRepository",
  () => ({
    ArticleAgentRepository: { listFindings: vi.fn(), replaceFindings: vi.fn() },
  }),
);

const repo = vi.mocked(ArticleAgentRepository);

beforeEach(() => {
  repo.listFindings.mockResolvedValue([]);
});

describe("getResearch", () => {
  it("reports no research rather than a zero target", async () => {
    // "unknown" is what makes the SEO panel skip the check instead of scoring
    // the article against a made-up number.
    const result = await ArticleResearchService.getResearch("a1");

    expect(result).toEqual({
      serpAverageWordCount: null,
      competitorHeadings: [],
    });
  });

  it("reads a stored average and headings", async () => {
    repo.listFindings.mockResolvedValue([
      { kind: "serp_average_word_count", value: "1840" },
      { kind: "competitor_heading", value: "Pricing comparison" },
      { kind: "competitor_heading", value: "Free tier limits" },
    ]);

    const result = await ArticleResearchService.getResearch("a1");

    expect(result.serpAverageWordCount).toBe(1840);
    expect(result.competitorHeadings).toEqual([
      "Pricing comparison",
      "Free tier limits",
    ]);
  });

  it("ignores a stored average that is not a usable number", async () => {
    repo.listFindings.mockResolvedValue([
      { kind: "serp_average_word_count", value: "not-a-number" },
    ]);

    const result = await ArticleResearchService.getResearch("a1");

    expect(result.serpAverageWordCount).toBeNull();
  });
});

describe("recordResearch", () => {
  it("dedupes headings, since the same heading on three pages is one fact", async () => {
    await ArticleResearchService.recordResearch("a1", {
      competitorHeadings: ["Pricing", "pricing ", "Pricing", "  ", "Limits"],
    });

    expect(repo.replaceFindings).toHaveBeenCalledWith(
      "a1",
      "competitor_heading",
      ["Pricing", "pricing", "Limits"],
    );
  });

  it("leaves a fact untouched when the agent did not report it", async () => {
    await ArticleResearchService.recordResearch("a1", {
      competitorHeadings: ["Pricing"],
    });

    expect(repo.replaceFindings).not.toHaveBeenCalledWith(
      "a1",
      "serp_average_word_count",
      expect.anything(),
    );
  });
});
