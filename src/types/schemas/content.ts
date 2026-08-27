import type { JSONContent } from "@tiptap/core";
import { z } from "zod";
import {
  ARTICLE_AUTHORS,
  ARTICLE_STATUSES,
  ARTICLE_TYPES,
} from "@/db/content.schema";

export const articleTypeSchema = z.enum(ARTICLE_TYPES);
export const articleStatusSchema = z.enum(ARTICLE_STATUSES);
export const articleAuthorSchema = z.enum(ARTICLE_AUTHORS);

export type ArticleType = z.infer<typeof articleTypeSchema>;
export type ArticleStatus = z.infer<typeof articleStatusSchema>;
export type ArticleAuthor = z.infer<typeof articleAuthorSchema>;

// The editor posts whatever ProseMirror produced. Validating the full node tree
// here would duplicate ProseMirror's own schema check, which the service runs
// when it parses the doc to render markdown — so this only narrows the shape
// far enough to be safely handed to that parser.
// TipTap's own node type, narrowed to a top-level document. Deriving it from
// JSONContent (rather than restating a JSON shape) is what lets the editor's
// `getJSON()` and the stored doc flow in and out without a cast at either end.
export type ProseMirrorDoc = JSONContent & { type: "doc" };

// Deliberately permissive: this only proves the payload is a document-shaped
// object. ProseMirror is the authority on whether the node tree is actually
// valid, and ArticleService raises VALIDATION_ERROR when it is not — restating
// the node schema here would duplicate that check and reject documents the
// editor can legitimately produce.
const proseMirrorDocSchema = z.looseObject({
  type: z.string().optional(),
  content: z.array(z.unknown()).optional(),
});

// Every schema here carries `projectId`: the global middleware resolves and
// authorizes the project from the request payload (spec 0001), so a function
// using `requireProjectContext` without it fails at runtime.
export const listArticlesSchema = z.object({
  projectId: z.string().min(1),
  status: articleStatusSchema.optional(),
});

export const getArticleSchema = z.object({
  projectId: z.string().min(1),
  articleId: z.string().min(1),
});

export const createArticleSchema = z.object({
  projectId: z.string().min(1),
  type: articleTypeSchema.default("blog"),
  title: z.string().trim().max(300).optional(),
  targetKeyword: z.string().trim().min(1).max(300).optional(),
  savedKeywordId: z.string().min(1).optional(),
});

export const updateArticleDocSchema = z.object({
  projectId: z.string().min(1),
  articleId: z.string().min(1),
  doc: proseMirrorDocSchema,
  // Serialized ProseMirror steps for this edit. Optional: a client that cannot
  // supply them still saves, it just records a coarser revision.
  steps: z.array(z.unknown()).optional(),
  // Sent alongside the doc so the title stays editable from the doc's own
  // heading without a second round trip.
  title: z.string().trim().max(300).optional(),
});

export const updateArticleMetaSchema = z.object({
  projectId: z.string().min(1),
  articleId: z.string().min(1),
  title: z.string().trim().max(300).optional(),
  type: articleTypeSchema.optional(),
  status: articleStatusSchema.optional(),
  metaTitle: z.string().trim().max(300).nullish(),
  metaDescription: z.string().trim().max(1000).nullish(),
  publishedUrl: z.url().max(2000).nullish(),
});

export const getArticleScoreSchema = z.object({
  projectId: z.string().min(1),
  articleId: z.string().min(1),
});

export const listProposalsSchema = z.object({
  projectId: z.string().min(1),
  articleId: z.string().min(1),
});

export const resolveProposalSchema = z.object({
  projectId: z.string().min(1),
  proposalId: z.string().min(1),
});

export const listRevisionsSchema = z.object({
  projectId: z.string().min(1),
  articleId: z.string().min(1),
});

export const restoreRevisionSchema = z.object({
  projectId: z.string().min(1),
  articleId: z.string().min(1),
  seq: z.number().int().positive(),
});

export const deleteArticleSchema = z.object({
  projectId: z.string().min(1),
  articleId: z.string().min(1),
});
