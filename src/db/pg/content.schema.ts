import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { projects, savedKeywords } from "./app.schema";
import {
  ARTICLE_AUTHORS,
  ARTICLE_FINDING_KINDS,
  ARTICLE_MEDIA_SOURCES,
  ARTICLE_PROPOSAL_STATUSES,
  ARTICLE_REVISION_KINDS,
  ARTICLE_RUN_PHASES,
  ARTICLE_RUN_STATUSES,
  ARTICLE_STATUSES,
  ARTICLE_TYPES,
} from "../content.schema";

// See src/db/pg/app.schema.ts for why timestamps are ISO-8601 UTC text.
const isoNow = sql`to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

// Mirror of src/db/content.schema.ts. See that file for the design notes;
// schema-parity.test.ts asserts the two stay structurally interchangeable.

export const articles = pgTable(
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
    wordCount: integer("word_count").notNull().default(0),
    createdAt: text("created_at").notNull().default(isoNow),
    updatedAt: text("updated_at").notNull().default(isoNow),
    createdBy: text("created_by", { enum: ARTICLE_AUTHORS })
      .notNull()
      .default("user"),
    updatedBy: text("updated_by", { enum: ARTICLE_AUTHORS })
      .notNull()
      .default("user"),
  },
  (table) => [
    index("articles_project_updated_idx").on(table.projectId, table.updatedAt),
  ],
);

export const articleRevisions = pgTable(
  "article_revisions",
  {
    id: text("id").primaryKey(),
    articleId: text("article_id")
      .notNull()
      .references(() => articles.id, { onDelete: "cascade" }),
    seq: integer("seq").notNull(),
    kind: text("kind", { enum: ARTICLE_REVISION_KINDS }).notNull(),
    payload: text("payload").notNull(),
    author: text("author", { enum: ARTICLE_AUTHORS }).notNull(),
    label: text("label"),
    createdAt: text("created_at").notNull().default(isoNow),
  },
  (table) => [
    uniqueIndex("article_revisions_article_seq_idx").on(
      table.articleId,
      table.seq,
    ),
  ],
);

export const articleAgentRuns = pgTable(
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
    createdAt: text("created_at").notNull().default(isoNow),
    completedAt: text("completed_at"),
  },
  (table) => [
    index("article_agent_runs_article_created_idx").on(
      table.articleId,
      table.createdAt,
    ),
  ],
);

export const articleResearchFindings = pgTable(
  "article_research_findings",
  {
    articleId: text("article_id")
      .notNull()
      .references(() => articles.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ARTICLE_FINDING_KINDS }).notNull(),
    value: text("value").notNull(),
    createdAt: text("created_at").notNull().default(isoNow),
  },
  (table) => [
    primaryKey({ columns: [table.articleId, table.kind, table.value] }),
  ],
);

export const articleEditProposals = pgTable(
  "article_edit_proposals",
  {
    id: text("id").primaryKey(),
    articleId: text("article_id")
      .notNull()
      .references(() => articles.id, { onDelete: "cascade" }),
    findText: text("find_text").notNull(),
    replaceText: text("replace_text").notNull(),
    reason: text("reason"),
    status: text("status", { enum: ARTICLE_PROPOSAL_STATUSES })
      .notNull()
      .default("pending"),
    createdAt: text("created_at").notNull().default(isoNow),
    resolvedAt: text("resolved_at"),
  },
  (table) => [
    index("article_edit_proposals_article_status_idx").on(
      table.articleId,
      table.status,
    ),
  ],
);

export const articleMedia = pgTable(
  "article_media",
  {
    id: text("id").primaryKey(),
    articleId: text("article_id")
      .notNull()
      .references(() => articles.id, { onDelete: "cascade" }),
    r2Key: text("r2_key").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    alt: text("alt"),
    source: text("source", { enum: ARTICLE_MEDIA_SOURCES }).notNull(),
    prompt: text("prompt"),
    createdAt: text("created_at").notNull().default(isoNow),
  },
  (table) => [index("article_media_article_idx").on(table.articleId)],
);

export const articleTargetKeywords = pgTable(
  "article_target_keywords",
  {
    articleId: text("article_id")
      .notNull()
      .references(() => articles.id, { onDelete: "cascade" }),
    keyword: text("keyword").notNull(),
    savedKeywordId: text("saved_keyword_id").references(
      () => savedKeywords.id,
      { onDelete: "set null" },
    ),
    isPrimary: boolean("is_primary").notNull().default(false),
  },
  (table) => [
    primaryKey({ columns: [table.articleId, table.keyword] }),
    uniqueIndex("article_target_keywords_primary_idx")
      .on(table.articleId)
      .where(sql`${table.isPrimary}`),
  ],
);
