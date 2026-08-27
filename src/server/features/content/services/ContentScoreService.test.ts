import { beforeEach, describe, expect, it, vi } from "vitest";
import { ContentScoreService } from "./ContentScoreService";
import {
  ArticleRepository,
  type ArticleRow,
} from "@/server/features/content/repositories/ArticleRepository";
import { InternalLinkRepository } from "@/server/features/content/repositories/InternalLinkRepository";

vi.mock("@/server/features/content/repositories/ArticleRepository", () => ({
  ArticleRepository: { getById: vi.fn(), listTargetKeywords: vi.fn() },
}));
vi.mock(
  "@/server/features/content/repositories/InternalLinkRepository",
  () => ({
    InternalLinkRepository: { listCandidates: vi.fn() },
  }),
);

const articles = vi.mocked(ArticleRepository);
const links = vi.mocked(InternalLinkRepository);

const row = (overrides: Partial<ArticleRow> = {}): ArticleRow => ({
  id: "a1",
  projectId: "p1",
  type: "blog",
  status: "draft",
  title: "Best CRM for startups",
  docJson: JSON.stringify({ type: "doc", content: [] }),
  bodyMarkdown: "",
  metaTitle: null,
  metaDescription: null,
  publishedUrl: null,
  wordCount: 0,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  createdBy: "user",
  updatedBy: "user",
  ...overrides,
});

beforeEach(() => {
  articles.getById.mockResolvedValue(row());
  articles.listTargetKeywords.mockResolvedValue([]);
  links.listCandidates.mockResolvedValue([]);
});

describe("getScore", () => {
  it("scores against the primary keyword when several are set", async () => {
    articles.listTargetKeywords.mockResolvedValue([
      { keyword: "crm software", savedKeywordId: null, isPrimary: false },
      { keyword: "best crm", savedKeywordId: null, isPrimary: true },
    ]);

    const result = await ContentScoreService.getScore("p1", "a1", null);

    expect(result.primaryKeyword).toBe("best crm");
  });

  it("distinguishes no completed audit from no pages left to link", async () => {
    links.listCandidates.mockResolvedValue(null);

    const result = await ContentScoreService.getScore("p1", "a1", null);

    // null tells the panel to say "run a site audit" rather than "all linked".
    expect(result.linkSuggestions).toBeNull();
  });

  it("does not suggest a page the article already links to", async () => {
    articles.getById.mockResolvedValue(
      row({ bodyMarkdown: "See [pricing](https://example.com/pricing)." }),
    );
    links.listCandidates.mockResolvedValue([
      { url: "https://example.com/pricing", title: "Pricing", wordCount: 900 },
      { url: "https://example.com/guide", title: "Guide", wordCount: 800 },
    ]);

    const result = await ContentScoreService.getScore("p1", "a1", null);

    expect(result.linkSuggestions).toEqual([
      { url: "https://example.com/guide", title: "Guide", wordCount: 800 },
    ]);
  });

  it("refuses to score an article from another project", async () => {
    articles.getById.mockResolvedValue(null);

    await expect(
      ContentScoreService.getScore("other", "a1", null),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
