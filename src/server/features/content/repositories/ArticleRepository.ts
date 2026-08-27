import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { articles, articleTargetKeywords } from "@/db/schema";
import type {
  ArticleAuthor,
  ArticleStatus,
  ArticleType,
} from "@/types/schemas/content";

// Backing store for articles. Every write goes through ArticleService, which
// owns the docJson/bodyMarkdown mirror invariant — this layer never derives one
// from the other, it only persists what it is handed.

export type ArticleRow = typeof articles.$inferSelect;

type ArticleListRow = {
  id: string;
  title: string;
  type: ArticleType;
  status: ArticleStatus;
  wordCount: number;
  updatedAt: string;
  updatedBy: ArticleAuthor;
};

const LIST_COLUMNS = {
  id: articles.id,
  title: articles.title,
  type: articles.type,
  status: articles.status,
  wordCount: articles.wordCount,
  updatedAt: articles.updatedAt,
  updatedBy: articles.updatedBy,
} as const;

async function listByProject(
  projectId: string,
  status?: ArticleStatus,
): Promise<ArticleListRow[]> {
  return db
    .select(LIST_COLUMNS)
    .from(articles)
    .where(
      status
        ? and(eq(articles.projectId, projectId), eq(articles.status, status))
        : eq(articles.projectId, projectId),
    )
    .orderBy(desc(articles.updatedAt));
}

// Project-scoped by design: the id alone is never enough to read a row, so a
// guessed id from another project cannot leak a document. The explicit return
// type keeps the `null` branch real — destructuring a Drizzle result types the
// element as present, which would collapse `row ?? null` to a non-null type.
async function getById(
  projectId: string,
  articleId: string,
): Promise<ArticleRow | null> {
  const [row] = await db
    .select()
    .from(articles)
    .where(and(eq(articles.id, articleId), eq(articles.projectId, projectId)))
    .limit(1);
  return row ?? null;
}

/**
 * Read an article by id WITHOUT a project scope.
 *
 * Only for callers that have already been authorized by other means and do not
 * yet know the project — specifically the drafting agent's Durable Object,
 * whose caller is authorized in the Worker before the connection reaches it and
 * which derives the project FROM this row. Everything reachable from a request
 * must use `getById`, which requires the project to match.
 */
async function getByIdUnscoped(articleId: string): Promise<ArticleRow | null> {
  const rows = await db
    .select()
    .from(articles)
    .where(eq(articles.id, articleId))
    .limit(1);
  return rows[0] ?? null;
}

async function insert(row: typeof articles.$inferInsert) {
  await db.insert(articles).values(row);
}

async function updateById(
  projectId: string,
  articleId: string,
  values: Partial<typeof articles.$inferInsert>,
) {
  await db
    .update(articles)
    .set(values)
    .where(and(eq(articles.id, articleId), eq(articles.projectId, projectId)));
}

async function deleteById(projectId: string, articleId: string) {
  await db
    .delete(articles)
    .where(and(eq(articles.id, articleId), eq(articles.projectId, projectId)));
}

async function listTargetKeywords(articleId: string) {
  return db
    .select({
      keyword: articleTargetKeywords.keyword,
      savedKeywordId: articleTargetKeywords.savedKeywordId,
      isPrimary: articleTargetKeywords.isPrimary,
    })
    .from(articleTargetKeywords)
    .where(eq(articleTargetKeywords.articleId, articleId));
}

async function addTargetKeyword(
  row: typeof articleTargetKeywords.$inferInsert,
) {
  await db.insert(articleTargetKeywords).values(row).onConflictDoNothing();
}

export const ArticleRepository = {
  listByProject,
  getById,
  getByIdUnscoped,
  insert,
  updateById,
  deleteById,
  listTargetKeywords,
  addTargetKeyword,
};
