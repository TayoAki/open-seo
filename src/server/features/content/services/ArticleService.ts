import { AppError } from "@/server/lib/errors";
import { ArticleRepository } from "@/server/features/content/repositories/ArticleRepository";
import { RevisionService } from "@/server/features/content/services/RevisionService";
import { docToJson } from "@/shared/content/serialize";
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
  const json = docToJson(node);
  return {
    doc: json,
    docJson: JSON.stringify(json),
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
  // `crypto.randomUUID()` is typed as a UUID template literal; an article id is
  // just a string as far as every caller is concerned.
): Promise<{ id: string }> {
  const id: string = crypto.randomUUID();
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

  // The base every later delta replays onto.
  await RevisionService.recordEdit({
    articleId: id,
    steps: [],
    doc: fields.doc,
    author,
    label: "Created",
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
  input: { doc: unknown; title?: string; steps?: unknown[] },
  author: ArticleAuthor,
) {
  await requireArticle(projectId, articleId);
  const fields = docFields(input.doc);
  const updatedAt = nowIso();

  await ArticleRepository.updateById(projectId, articleId, {
    docJson: fields.docJson,
    bodyMarkdown: fields.bodyMarkdown,
    wordCount: fields.wordCount,
    title: input.title?.trim() || fields.derivedTitle || "Untitled",
    updatedAt,
    updatedBy: author,
  });

  // History is recorded after the document lands. A revision referring to an
  // edit that was never persisted would be worse than a missing revision:
  // replaying it would produce a document that never existed.
  await RevisionService.recordEdit({
    articleId,
    steps: input.steps ?? [],
    doc: fields.doc,
    author,
  });

  return { wordCount: fields.wordCount, updatedAt };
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

/**
 * History for an article, scoped to the project that owns it. Going through
 * `requireArticle` matters: the middleware only proves the caller may use this
 * PROJECT, so reading revisions by article id alone would expose another
 * project's history to anyone who guessed an id.
 */
async function listRevisions(projectId: string, articleId: string) {
  await requireArticle(projectId, articleId);
  return RevisionService.listRevisions(articleId);
}

/**
 * Restore an earlier version by saving it as a NEW edit rather than rewinding.
 * History stays append-only, so restoring to the wrong version is itself
 * undoable.
 */
async function restoreRevision(
  projectId: string,
  articleId: string,
  seq: number,
  author: ArticleAuthor,
) {
  await requireArticle(projectId, articleId);
  const doc = await RevisionService.documentAt(articleId, seq);
  return saveDoc(projectId, articleId, { doc }, author);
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
  listRevisions,
  restoreRevision,
  updateMeta,
  deleteArticle,
};
