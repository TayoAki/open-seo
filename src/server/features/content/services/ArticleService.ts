import { AppError } from "@/server/lib/errors";
import { ArticleRepository } from "@/server/features/content/repositories/ArticleRepository";
import {
  countWords,
  deriveTitle,
  docFromJson,
  docToMarkdown,
  emptyDoc,
  markdownToDoc,
} from "@/shared/content/markdown";
import type {
  ArticleAuthor,
  ArticleStatus,
  ArticleType,
  ProseMirrorDoc,
} from "@/types/schemas/content";

// Owns the one invariant that matters here: `bodyMarkdown` and `wordCount` are
// derived from `docJson` and written in the SAME update. No caller may set one
// without the others, so every write funnels through `docFields` below.

function nowIso() {
  return new Date().toISOString();
}

function docFields(doc: unknown) {
  let node;
  try {
    node = docFromJson(doc);
  } catch (cause) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Document does not match the editor schema",
      { reason: cause instanceof Error ? cause.message : String(cause) },
    );
  }
  return {
    docJson: JSON.stringify(node.toJSON()),
    bodyMarkdown: docToMarkdown(node),
    wordCount: countWords(node),
    derivedTitle: deriveTitle(node),
  };
}

async function requireArticle(projectId: string, articleId: string) {
  const row = await ArticleRepository.getById(projectId, articleId);
  if (!row) throw new AppError("NOT_FOUND", "Article not found");
  return row;
}

async function listArticles(projectId: string, status?: ArticleStatus) {
  return ArticleRepository.listByProject(projectId, status);
}

async function getArticle(projectId: string, articleId: string) {
  const row = await requireArticle(projectId, articleId);
  const keywords = await ArticleRepository.listTargetKeywords(articleId);
  return {
    ...row,
    // `docJson` is only ever written by `docFields` below, which serializes a
    // node ProseMirror has already validated against the shared schema, so the
    // stored string is a well-formed doc by construction.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- see above
    doc: JSON.parse(row.docJson) as ProseMirrorDoc,
    targetKeywords: keywords,
  };
}

async function createArticle(
  projectId: string,
  input: {
    type: ArticleType;
    title?: string;
    targetKeyword?: string;
    savedKeywordId?: string;
  },
  author: ArticleAuthor,
) {
  const id = crypto.randomUUID();
  const timestamp = nowIso();
  const fields = docFields(emptyDoc().toJSON());

  await ArticleRepository.insert({
    id,
    projectId,
    type: input.type,
    status: "draft",
    title: input.title?.trim() || input.targetKeyword?.trim() || "Untitled",
    docJson: fields.docJson,
    bodyMarkdown: fields.bodyMarkdown,
    wordCount: fields.wordCount,
    createdAt: timestamp,
    updatedAt: timestamp,
    createdBy: author,
    updatedBy: author,
  });

  if (input.targetKeyword?.trim()) {
    await ArticleRepository.addTargetKeyword({
      articleId: id,
      keyword: input.targetKeyword.trim(),
      savedKeywordId: input.savedKeywordId ?? null,
      isPrimary: true,
    });
  }

  return { id };
}

/**
 * Persist an edited document. The title follows the doc's first heading unless
 * the caller passed one explicitly, so renaming the H1 renames the article.
 */
async function saveDoc(
  projectId: string,
  articleId: string,
  input: { doc: unknown; title?: string },
  author: ArticleAuthor,
) {
  await requireArticle(projectId, articleId);
  const fields = docFields(input.doc);

  await ArticleRepository.updateById(projectId, articleId, {
    docJson: fields.docJson,
    bodyMarkdown: fields.bodyMarkdown,
    wordCount: fields.wordCount,
    title: input.title?.trim() || fields.derivedTitle || "Untitled",
    updatedAt: nowIso(),
    updatedBy: author,
  });

  return { wordCount: fields.wordCount, updatedAt: nowIso() };
}

/** Replace a document from markdown. The write path MCP tools will use. */
async function saveMarkdown(
  projectId: string,
  articleId: string,
  markdown: string,
  author: ArticleAuthor,
) {
  return saveDoc(
    projectId,
    articleId,
    { doc: markdownToDoc(markdown).toJSON() },
    author,
  );
}

async function updateMeta(
  projectId: string,
  articleId: string,
  input: {
    title?: string;
    type?: ArticleType;
    status?: ArticleStatus;
    metaTitle?: string | null;
    metaDescription?: string | null;
    publishedUrl?: string | null;
  },
  author: ArticleAuthor,
) {
  await requireArticle(projectId, articleId);
  const values: Record<string, unknown> = {
    updatedAt: nowIso(),
    updatedBy: author,
  };
  if (input.title !== undefined) values.title = input.title || "Untitled";
  if (input.type !== undefined) values.type = input.type;
  if (input.status !== undefined) values.status = input.status;
  if (input.metaTitle !== undefined) values.metaTitle = input.metaTitle;
  if (input.metaDescription !== undefined)
    values.metaDescription = input.metaDescription;
  if (input.publishedUrl !== undefined)
    values.publishedUrl = input.publishedUrl;

  await ArticleRepository.updateById(projectId, articleId, values);
}

async function deleteArticle(projectId: string, articleId: string) {
  await requireArticle(projectId, articleId);
  await ArticleRepository.deleteById(projectId, articleId);
}

export const ArticleService = {
  listArticles,
  getArticle,
  createArticle,
  saveDoc,
  saveMarkdown,
  updateMeta,
  deleteArticle,
};
