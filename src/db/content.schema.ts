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

export const ARTICLE_REVISION_KINDS = ["delta", "snapshot"] as const;

export const ARTICLE_RUN_PHASES = [
  "research",
  "outline",
  "draft",
  "edit",
] as const;

export const ARTICLE_MEDIA_SOURCES = ["upload", "ai"] as const;

export const ARTICLE_PROPOSAL_STATUSES = [
  "pending",
  "applied",
  "discarded",
  "stale",
] as const;

export const ARTICLE_FINDING_KINDS = [
  "serp_average_word_count",
  "competitor_heading",
] as const;

export const ARTICLE_RUN_STATUSES = [
  "running",
  "done",
  "error",
  "cancelled",
] as const;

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

// One revision per coalesced edit burst. `payload` is ProseMirror Step JSON for
// a delta, or a whole document for a snapshot — steps are the editor's native
// delta format, and the same thing a future Yjs layer would replace, so this
// serves the multiplayer seam too.
//
// Restoring reads the nearest preceding snapshot and replays deltas forward,
// which is what bounds row growth without capping history.
export const articleRevisions = sqliteTable(
  "article_revisions",
  {
    id: text("id").primaryKey(),
    articleId: text("article_id")
      .notNull()
      .references(() => articles.id, { onDelete: "cascade" }),
    // Monotonic per article. Ordering by timestamp would tie under a fast
    // burst of writes; restore has to replay in exactly the recorded order.
    seq: integer("seq").notNull(),
    kind: text("kind", { enum: ARTICLE_REVISION_KINDS }).notNull(),
    payload: text("payload").notNull(),
    author: text("author", { enum: ARTICLE_AUTHORS }).notNull(),
    // Set for named snapshots and for the checkpoint written before an agent
    // run, so an AI change is one click to undo.
    label: text("label"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(current_timestamp)`),
  },
  (table) => [
    uniqueIndex("article_revisions_article_seq_idx").on(
      table.articleId,
      table.seq,
    ),
  ],
);

// One row per agentic run. Exists so a run's cost is estimated before it
// starts and reconciled after it ends, and so research the agent gathered
// (SERP averages, competitor headings) outlives the conversation that produced
// it — the SEO panel reads it long after the chat is gone.
export const articleAgentRuns = sqliteTable(
  "article_agent_runs",
  {
    id: text("id").primaryKey(),
    articleId: text("article_id")
      .notNull()
      .references(() => articles.id, { onDelete: "cascade" }),
    phase: text("phase", { enum: ARTICLE_RUN_PHASES }).notNull(),
    status: text("status", { enum: ARTICLE_RUN_STATUSES })
      .notNull()
      .default("running"),
    creditsEstimated: integer("credits_estimated").notNull().default(0),
    creditsSpent: integer("credits_spent").notNull().default(0),
    model: text("model"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(current_timestamp)`),
    completedAt: text("completed_at"),
  },
  (table) => [
    index("article_agent_runs_article_created_idx").on(
      table.articleId,
      table.createdAt,
    ),
  ],
);

// Facts the agent's research established about the SERP for an article's target
// keyword. Normalized rather than a JSON blob on `articles` so a heading can be
// listed, counted, and compared against the draft's own headings.
export const articleResearchFindings = sqliteTable(
  "article_research_findings",
  {
    articleId: text("article_id")
      .notNull()
      .references(() => articles.id, { onDelete: "cascade" }),
    // "serp_average_word_count" or "competitor_heading"; one row per heading.
    kind: text("kind", { enum: ARTICLE_FINDING_KINDS }).notNull(),
    value: text("value").notNull(),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(current_timestamp)`),
  },
  (table) => [
    primaryKey({ columns: [table.articleId, table.kind, table.value] }),
  ],
);

// A proposed edit the agent has NOT applied.
//
// Edits to existing prose go through review rather than landing directly: the
// agent drafts off-document, the user sees a diff, and only then does the
// document change. Stored rather than held in the chat so a proposal survives a
// reload and cannot be lost by closing the panel.
export const articleEditProposals = sqliteTable(
  "article_edit_proposals",
  {
    id: text("id").primaryKey(),
    articleId: text("article_id")
      .notNull()
      .references(() => articles.id, { onDelete: "cascade" }),
    // The exact existing text to replace, and what to replace it with. Matching
    // on content rather than positions means a proposal that no longer applies
    // (because the user edited that passage) is detected instead of silently
    // corrupting a different part of the document.
    findText: text("find_text").notNull(),
    replaceText: text("replace_text").notNull(),
    reason: text("reason"),
    status: text("status", { enum: ARTICLE_PROPOSAL_STATUSES })
      .notNull()
      .default("pending"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(current_timestamp)`),
    resolvedAt: text("resolved_at"),
  },
  (table) => [
    index("article_edit_proposals_article_status_idx").on(
      table.articleId,
      table.status,
    ),
  ],
);

// Images in an article. The bytes live in R2; this row is the record of what
// exists, who put it there, and the alt text the SEO panel checks for.
export const articleMedia = sqliteTable(
  "article_media",
  {
    id: text("id").primaryKey(),
    articleId: text("article_id")
      .notNull()
      .references(() => articles.id, { onDelete: "cascade" }),
    // Object key in R2. Derived from the id, but stored rather than recomputed
    // so a future change to the key scheme cannot orphan existing objects.
    r2Key: text("r2_key").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    alt: text("alt"),
    source: text("source", { enum: ARTICLE_MEDIA_SOURCES }).notNull(),
    // Provenance for a generated image: what was asked for, kept so a picture
    // in a published article can be traced back to the prompt that made it.
    prompt: text("prompt"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(current_timestamp)`),
  },
  (table) => [index("article_media_article_idx").on(table.articleId)],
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
