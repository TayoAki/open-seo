import { beforeEach, describe, expect, it, vi } from "vitest";
import { ArticleService } from "./ArticleService";
import {
  ArticleRepository,
  type ArticleRow,
} from "@/server/features/content/repositories/ArticleRepository";
import { RevisionService } from "@/server/features/content/services/RevisionService";
import type { JSONContent } from "@tiptap/core";
import type { ProseMirrorDoc } from "@/types/schemas/content";

// RevisionService reaches the database; ArticleService is tested in isolation
// and history has its own suite.
vi.mock("@/server/features/content/services/RevisionService", () => ({
  RevisionService: {
    recordEdit: vi.fn(),
    checkpoint: vi.fn(),
    listRevisions: vi.fn(),
    documentAt: vi.fn(),
  },
}));

vi.mock("@/server/features/content/repositories/ArticleRepository", () => ({
  ArticleRepository: {
    getById: vi.fn(),
    insert: vi.fn(),
    updateById: vi.fn(),
    addTargetKeyword: vi.fn(),
    listTargetKeywords: vi.fn(),
  },
}));

const repo = vi.mocked(ArticleRepository);

// Docs are built literally rather than parsed from markdown, so a test never
// depends on the parser to prove something about the service.
const text = (value: string) => ({ type: "text", text: value });
const heading = (value: string) => ({
  type: "heading",
  attrs: { level: 2 },
  content: [text(value)],
});
const paragraph = (value: string) => ({
  type: "paragraph",
  content: [text(value)],
});
const doc = (...content: JSONContent[]): ProseMirrorDoc => ({
  type: "doc",
  content,
});

const articleRow = (overrides: Partial<ArticleRow> = {}): ArticleRow => ({
  id: "a1",
  projectId: "p1",
  type: "blog",
  status: "draft",
  title: "Untitled",
  docJson: JSON.stringify(doc()),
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

// The contract worth asserting at this boundary is the mirror: a doc write must
// persist docJson, bodyMarkdown, and wordCount together. A caller that could
// update one without the others would leave MCP reads and exports stale.

beforeEach(() => {
  repo.getById.mockResolvedValue(articleRow());
});

describe("saveDoc", () => {
  it("writes markdown and word count derived from the same doc", async () => {
    const edited = doc(
      heading("Title here"),
      paragraph("Body with four words"),
    );

    await ArticleService.saveDoc("p1", "a1", { doc: edited }, "user");

    expect(repo.updateById).toHaveBeenCalledWith(
      "p1",
      "a1",
      expect.objectContaining({
        bodyMarkdown: "## Title here\n\nBody with four words",
        wordCount: 6,
        updatedBy: "user",
      }),
    );
  });

  it("titles the article from its first heading", async () => {
    const edited = doc(heading("Derived title"), paragraph("Body"));

    await ArticleService.saveDoc("p1", "a1", { doc: edited }, "user");

    expect(repo.updateById).toHaveBeenCalledWith(
      "p1",
      "a1",
      expect.objectContaining({ title: "Derived title" }),
    );
  });

  it("prefers an explicit title over the doc's heading", async () => {
    const edited = doc(heading("Ignored"), paragraph("Body"));

    await ArticleService.saveDoc(
      "p1",
      "a1",
      { doc: edited, title: "Chosen" },
      "user",
    );

    expect(repo.updateById).toHaveBeenCalledWith(
      "p1",
      "a1",
      expect.objectContaining({ title: "Chosen" }),
    );
  });

  it("rejects a document that does not fit the editor schema", async () => {
    await expect(
      ArticleService.saveDoc("p1", "a1", { doc: { type: "nonsense" } }, "user"),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect(repo.updateById).not.toHaveBeenCalled();
  });

  it("refuses to write an article belonging to another project", async () => {
    repo.getById.mockResolvedValue(null);

    await expect(
      ArticleService.saveDoc(
        "other",
        "a1",
        { doc: doc(paragraph("x")) },
        "user",
      ),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(repo.updateById).not.toHaveBeenCalled();
  });
});

describe("saveMarkdown", () => {
  it("round-trips markdown through the doc so both columns stay in step", async () => {
    await ArticleService.saveMarkdown(
      "p1",
      "a1",
      "## From MCP\n\n- one\n- two",
      "mcp",
    );

    expect(repo.updateById).toHaveBeenCalledWith(
      "p1",
      "a1",
      expect.objectContaining({
        bodyMarkdown: "## From MCP\n\n- one\n- two",
        updatedBy: "mcp",
      }),
    );
  });
});

describe("history", () => {
  it("records a revision for every document save", async () => {
    const edited = doc(heading("Title"), paragraph("Body"));

    await ArticleService.saveDoc("p1", "a1", { doc: edited }, "user");

    expect(vi.mocked(RevisionService).recordEdit).toHaveBeenCalledWith(
      expect.objectContaining({ articleId: "a1", author: "user" }),
    );
  });

  it("refuses to list another project's revisions", async () => {
    repo.getById.mockResolvedValue(null);

    await expect(
      ArticleService.listRevisions("other", "a1"),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(vi.mocked(RevisionService).listRevisions).not.toHaveBeenCalled();
  });
});

describe("createArticle", () => {
  it("stores a primary target keyword when one is supplied", async () => {
    await ArticleService.createArticle(
      "p1",
      { type: "comparison", targetKeyword: "best crm" },
      "user",
    );

    expect(repo.addTargetKeyword).toHaveBeenCalledWith(
      expect.objectContaining({ keyword: "best crm", isPrimary: true }),
    );
  });

  it("falls back to the target keyword for the title", async () => {
    await ArticleService.createArticle(
      "p1",
      { type: "blog", targetKeyword: "best crm" },
      "user",
    );

    expect(repo.insert).toHaveBeenCalledWith(
      expect.objectContaining({ title: "best crm" }),
    );
  });
});
