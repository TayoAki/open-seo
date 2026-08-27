import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProposalService } from "./ProposalService";
import {
  ArticleRepository,
  type ArticleRow,
} from "@/server/features/content/repositories/ArticleRepository";
import {
  ProposalRepository,
  type ProposalRow,
} from "@/server/features/content/repositories/ProposalRepository";
import { ArticleService } from "@/server/features/content/services/ArticleService";

vi.mock("@/server/features/content/repositories/ArticleRepository", () => ({
  ArticleRepository: { getById: vi.fn() },
}));
vi.mock("@/server/features/content/repositories/ProposalRepository", () => ({
  ProposalRepository: {
    insert: vi.fn(),
    listPending: vi.fn(),
    getById: vi.fn(),
    setStatus: vi.fn(),
  },
}));
vi.mock("@/server/features/content/services/ArticleService", () => ({
  ArticleService: { saveMarkdown: vi.fn() },
}));

const articles = vi.mocked(ArticleRepository);
const proposals = vi.mocked(ProposalRepository);
const service = vi.mocked(ArticleService);

const article = (bodyMarkdown: string): ArticleRow => ({
  id: "a1",
  projectId: "p1",
  type: "blog",
  status: "draft",
  title: "Article",
  docJson: JSON.stringify({ type: "doc", content: [] }),
  bodyMarkdown,
  metaTitle: null,
  metaDescription: null,
  publishedUrl: null,
  wordCount: 0,
  createdAt: "2026-08-27T00:00:00.000Z",
  updatedAt: "2026-08-27T00:00:00.000Z",
  createdBy: "user",
  updatedBy: "user",
});

const proposal = (overrides: Partial<ProposalRow> = {}): ProposalRow => ({
  id: "prop1",
  articleId: "a1",
  findText: "the quick brown fox",
  replaceText: "the slow brown fox",
  reason: null,
  status: "pending",
  createdAt: "2026-08-27T00:00:00.000Z",
  resolvedAt: null,
  ...overrides,
});

beforeEach(() => {
  articles.getById.mockResolvedValue(
    article("before the quick brown fox after"),
  );
  proposals.getById.mockResolvedValue(proposal());
  proposals.listPending.mockResolvedValue([proposal()]);
});

describe("apply", () => {
  it("writes the replacement as an agent edit", async () => {
    await ProposalService.apply("p1", "prop1");

    expect(service.saveMarkdown).toHaveBeenCalledWith(
      "p1",
      "a1",
      "before the slow brown fox after",
      "agent",
    );
    expect(proposals.setStatus).toHaveBeenCalledWith(
      "prop1",
      "applied",
      expect.any(String),
    );
  });

  it("refuses when the user has rewritten that passage, and marks it stale", async () => {
    articles.getById.mockResolvedValue(article("completely different text"));

    await expect(ProposalService.apply("p1", "prop1")).rejects.toMatchObject({
      code: "CONFLICT",
    });
    // Marked stale so the panel stops offering something that can never apply.
    expect(proposals.setStatus).toHaveBeenCalledWith(
      "prop1",
      "stale",
      expect.any(String),
    );
    expect(service.saveMarkdown).not.toHaveBeenCalled();
  });

  it("refuses an ambiguous match rather than editing the wrong occurrence", async () => {
    articles.getById.mockResolvedValue(
      article("the quick brown fox and the quick brown fox"),
    );

    await expect(ProposalService.apply("p1", "prop1")).rejects.toMatchObject({
      code: "CONFLICT",
    });
    expect(service.saveMarkdown).not.toHaveBeenCalled();
  });

  it("will not apply the same suggestion twice", async () => {
    proposals.getById.mockResolvedValue(proposal({ status: "applied" }));

    await expect(ProposalService.apply("p1", "prop1")).rejects.toMatchObject({
      code: "CONFLICT",
    });
    expect(service.saveMarkdown).not.toHaveBeenCalled();
  });

  it("refuses a proposal belonging to another project's article", async () => {
    articles.getById.mockResolvedValue(null);

    await expect(ProposalService.apply("other", "prop1")).rejects.toMatchObject(
      {
        code: "NOT_FOUND",
      },
    );
    expect(service.saveMarkdown).not.toHaveBeenCalled();
  });
});

describe("listPending", () => {
  it("marks a proposal stale-looking when its passage no longer exists", async () => {
    articles.getById.mockResolvedValue(article("nothing matching here"));

    const [pending] = await ProposalService.listPending("p1", "a1");

    expect(pending.state).toBe("missing");
  });
});
