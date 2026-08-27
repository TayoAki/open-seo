import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";
import { projects, savedKeywords } from "./app.schema";

// ============================================================================
// Content: articles the user (and, from phase 3, the drafting agent) writes.
//
// `docJson` is the canonical ProseMirror document; `bodyMarkdown` is a derived
// mirror regenerated in the SAME write as `docJson` so MCP tools and exports
// never parse ProseMirror. Both are document blobs, not relational data hidden
// in text — keywords, media, and agent runs live in their own tables.
// ============================================================================

export const ARTICLE_TYPES = [
  "blog",
  "listicle",
  "comparison",
  "how_to",
  "product",
  "glossary",
] as const;

export const ARTICLE_STATUSES = ["draft", "in_review", "published"] as const;

// Every surface that can mutate an article. Mirrors project-context's author
// enum so provenance reads the same across the app.
export const ARTICLE_AUTHORS = ["user", "agent", "mcp"] as const;

export const articles = sqliteTable(
  "articles",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    type: text("type", { enum: ARTICLE_TYPES }).notNull().default("blog"),
    status: text("status", { enum: ARTICLE_STATUSES })
      .notNull()
      .default("draft"),
    title: text("title").notNull().default("Untitled"),
    docJson: text("doc_json").notNull(),
    bodyMarkdown: text("body_markdown").notNull().default(""),
    metaTitle: text("meta_title"),
    metaDescription: text("meta_description"),
    publishedUrl: text("published_url"),
    // Denormalized so the list view sorts and filters without loading docs.
    wordCount: integer("word_count").notNull().default(0),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(current_timestamp)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(current_timestamp)`),
    createdBy: text("created_by", { enum: ARTICLE_AUTHORS })
      .notNull()
      .default("user"),
    updatedBy: text("updated_by", { enum: ARTICLE_AUTHORS })
      .notNull()
      .default("user"),
  },
  // The list view reads a project's articles newest-edited first.
  (table) => [
    index("articles_project_updated_idx").on(table.projectId, table.updatedAt),
  ],
);

// Target keywords as an explicit relationship rather than a JSON column, so an
// article stays joinable to the saved-keyword row it was started from.
export const articleTargetKeywords = sqliteTable(
  "article_target_keywords",
  {
    articleId: text("article_id")
      .notNull()
      .references(() => articles.id, { onDelete: "cascade" }),
    keyword: text("keyword").notNull(),
    // Null when the keyword was typed by hand rather than picked from `saved`,
    // or when the saved row was later deleted.
    savedKeywordId: text("saved_keyword_id").references(
      () => savedKeywords.id,
      { onDelete: "set null" },
    ),
    isPrimary: integer("is_primary", { mode: "boolean" })
      .notNull()
      .default(false),
  },
  (table) => [
    primaryKey({ columns: [table.articleId, table.keyword] }),
    // At most one primary keyword per article; the SEO panel scores against it.
    uniqueIndex("article_target_keywords_primary_idx")
      .on(table.articleId)
      .where(sql`${table.isPrimary}`),
  ],
);
