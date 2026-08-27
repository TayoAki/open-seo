import { describe, expect, it } from "vitest";
import type { z } from "zod";
import {
  createArticleSchema,
  deleteArticleSchema,
  getArticleSchema,
  listArticlesSchema,
  updateArticleDocSchema,
  updateArticleMetaSchema,
} from "./content";

// Spec 0001: the global middleware resolves and authorizes the project from
// `projectId` in the request payload. A content schema that omits it compiles,
// passes typecheck, and then fails at runtime with "Project context missing"
// the first time the feature is used — so the requirement is asserted here.

const SCHEMAS: [string, z.ZodType][] = [
  ["listArticles", listArticlesSchema],
  ["getArticle", getArticleSchema],
  ["createArticle", createArticleSchema],
  ["updateArticleDoc", updateArticleDocSchema],
  ["updateArticleMeta", updateArticleMetaSchema],
  ["deleteArticle", deleteArticleSchema],
];

describe.each(SCHEMAS)("%s input", (_name, schema) => {
  it("rejects a payload with no projectId", () => {
    expect(schema.safeParse({ articleId: "a1" }).success).toBe(false);
  });

  it("rejects an empty projectId", () => {
    expect(schema.safeParse({ projectId: "", articleId: "a1" }).success).toBe(
      false,
    );
  });
});
