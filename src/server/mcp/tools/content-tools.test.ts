import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createArticleTool,
  getArticleTool,
  listArticlesTool,
  updateArticleTool,
} from "./content-tools";
import { makeToolContext, textContent } from "./tool-test-support";
import { ArticleService } from "@/server/features/content/services/ArticleService";
import { ProjectService } from "@/server/features/projects/services/ProjectService";
import { AppError } from "@/server/lib/errors";

vi.mock("@/server/features/content/services/ArticleService", () => ({
  ArticleService: {
    listArticles: vi.fn(),
    createArticle: vi.fn(),
    getArticle: vi.fn(),
    saveMarkdown: vi.fn(),
  },
}));
// Reaches repositories (and therefore the database) at import time; the score
// tool has its own suite against the service.
vi.mock("@/server/features/content/services/ContentScoreService", () => ({
  ContentScoreService: { getScore: vi.fn() },
}));
vi.mock("@/server/features/projects/services/ProjectService", () => ({
  ProjectService: { getProjectForOrganization: vi.fn() },
}));

const articles = vi.mocked(ArticleService);
const projects = vi.mocked(ProjectService);

type Project = Awaited<
  ReturnType<typeof ProjectService.getProjectForOrganization>
>;
type Article = Awaited<ReturnType<typeof ArticleService.getArticle>>;

const project = (): Project => ({
  id: "p1",
  name: "Example",
  domain: "example.com",
  locationCode: 2840,
  languageCode: "en",
  createdAt: "2026-01-01T00:00:00.000Z",
});

const article = (overrides: Partial<Article> = {}): Article => ({
  id: "a1",
  projectId: "p1",
  type: "blog",
  status: "draft",
  title: "Best CRM",
  docJson: JSON.stringify({ type: "doc", content: [] }),
  bodyMarkdown: "## Best CRM\n\nBody.",
  metaTitle: null,
  metaDescription: null,
  publishedUrl: null,
  wordCount: 3,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  createdBy: "user",
  updatedBy: "user",
  doc: { type: "doc", content: [] },
  targetKeywords: [
    { keyword: "best crm", savedKeywordId: null, isPrimary: true },
  ],
  ...overrides,
});

beforeEach(() => {
  projects.getProjectForOrganization.mockResolvedValue(project());
  articles.listArticles.mockResolvedValue([]);
});

describe("project authorization", () => {
  it("refuses an article in a project outside the caller's organization", async () => {
    // The lookup itself rejects for a project the token's org does not own;
    // project-auth's own null check is a second gate behind it.
    projects.getProjectForOrganization.mockRejectedValue(
      new AppError("NOT_FOUND"),
    );

    await expect(
      listArticlesTool.handler(
        { projectId: "someone-else" },
        makeToolContext(),
      ),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(articles.listArticles).not.toHaveBeenCalled();
  });
});

describe("list_articles", () => {
  it("tells an agent what to do when the project has no articles", async () => {
    const result = await listArticlesTool.handler(
      { projectId: "p1" },
      makeToolContext(),
    );

    expect(textContent(result)).toContain("create_article");
  });
});

describe("create_article", () => {
  it("records the author as mcp so the edit is attributable", async () => {
    articles.createArticle.mockResolvedValue({ id: "a1" });

    await createArticleTool.handler(
      { projectId: "p1", targetKeyword: "best crm" },
      makeToolContext(),
    );

    expect(articles.createArticle).toHaveBeenCalledWith(
      "p1",
      expect.objectContaining({ targetKeyword: "best crm", type: "blog" }),
      "mcp",
    );
  });
});

describe("get_article", () => {
  it("returns the body as markdown, not ProseMirror JSON", async () => {
    articles.getArticle.mockResolvedValue(article());

    const result = await getArticleTool.handler(
      { projectId: "p1", articleId: "a1" },
      makeToolContext(),
    );

    expect(textContent(result)).toContain("## Best CRM");
    expect(textContent(result)).toContain("best crm");
  });
});

describe("update_article", () => {
  it("writes through the same service the editor uses, as mcp", async () => {
    articles.saveMarkdown.mockResolvedValue({
      wordCount: 12,
      updatedAt: "2026-08-27T00:00:00.000Z",
    });

    await updateArticleTool.handler(
      { projectId: "p1", articleId: "a1", markdown: "## New\n\nBody." },
      makeToolContext(),
    );

    expect(articles.saveMarkdown).toHaveBeenCalledWith(
      "p1",
      "a1",
      "## New\n\nBody.",
      "mcp",
    );
  });

  it("is flagged destructive, because it replaces the whole body", () => {
    // The description tells the agent to send a complete document; the
    // annotation is what makes a client warn before it happens.
    expect(updateArticleTool.config.annotations.destructiveHint).toBe(true);
    expect(updateArticleTool.config.description).toContain("complete document");
    // The field description is what an agent reads when filling the argument.
    expect(updateArticleTool.config.inputSchema.markdown.description).toContain(
      "REPLACES",
    );
  });
});
