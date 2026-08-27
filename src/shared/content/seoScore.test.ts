import { describe, expect, it } from "vitest";
import { markdownToDoc } from "@/shared/content/markdown";
import {
  extractDocumentFacts,
  scoreArticle,
  type DocumentFacts,
  type ScoreTargets,
} from "@/shared/content/seoScore";

const facts = (overrides: Partial<DocumentFacts> = {}): DocumentFacts => ({
  wordCount: 1000,
  headings: [{ level: 2, text: "A heading" }],
  firstWords: "opening prose",
  internalLinkCount: 3,
  externalLinkCount: 1,
  imageCount: 0,
  imagesMissingAlt: 0,
  ...overrides,
});

const targets = (overrides: Partial<ScoreTargets> = {}): ScoreTargets => ({
  primaryKeyword: "best crm",
  title: "The best crm for startups",
  metaTitle: "The best CRM for startups in 2026 — a practical guide",
  metaDescription:
    "A hands-on comparison of the CRMs startups actually use, with pricing, limits, and who each one suits.",
  serpAverageWordCount: null,
  competitorHeadings: [],
  ...overrides,
});

const statusOf = (result: ReturnType<typeof scoreArticle>, id: string) =>
  result.checks.find((check) => check.id === id)?.status;

describe("extractDocumentFacts", () => {
  it("counts prose words, not markdown syntax", () => {
    const result = extractDocumentFacts(
      markdownToDoc("## Title\n\n**one** two _three_"),
      null,
    );
    expect(result.wordCount).toBe(4);
  });

  it("collects headings with their levels", () => {
    const result = extractDocumentFacts(
      markdownToDoc("## Two\n\n### Three"),
      null,
    );
    expect(result.headings).toEqual([
      { level: 2, text: "Two" },
      { level: 3, text: "Three" },
    ]);
  });

  it("treats a relative link as internal and another domain as external", () => {
    const result = extractDocumentFacts(
      markdownToDoc("[a](/pricing) and [b](https://competitor.com/x)"),
      "example.com",
    );
    expect(result).toMatchObject({
      internalLinkCount: 1,
      externalLinkCount: 1,
    });
  });

  it("counts an absolute link to the project's own domain as internal", () => {
    const result = extractDocumentFacts(
      markdownToDoc("[a](https://example.com/pricing)"),
      "example.com",
    );
    expect(result.internalLinkCount).toBe(1);
  });

  it("only looks at the opening words for the early-keyword rule", () => {
    const long = `${"filler ".repeat(120)}keyword`;
    const result = extractDocumentFacts(markdownToDoc(long), null);
    expect(result.firstWords).not.toContain("keyword");
  });
});

describe("scoreArticle", () => {
  it("excludes unevaluated checks from the score rather than failing them", () => {
    // An article is not marked down for data the user has not gathered. A
    // keyword-less article and one that fully satisfies its keyword both score
    // 100 — adding a keyword only introduces checks, it never taxes you.
    const wellFormed = facts({
      headings: [
        { level: 2, text: "Why best crm matters" },
        { level: 2, text: "Pricing" },
      ],
      firstWords: "best crm explained",
    });

    const withoutKeyword = scoreArticle(
      wellFormed,
      targets({ primaryKeyword: null }),
    );
    const withKeyword = scoreArticle(wellFormed, targets());

    expect(statusOf(withoutKeyword, "keyword_set")).toBe("unknown");
    expect(withoutKeyword.score).toBe(100);
    expect(withKeyword.score).toBe(100);
  });

  it("fails a title that omits the target keyword", () => {
    const result = scoreArticle(facts(), targets({ title: "Something else" }));
    expect(statusOf(result, "keyword_in_title")).toBe("fail");
  });

  it("matches the keyword case-insensitively", () => {
    const result = scoreArticle(
      facts({ firstWords: "The Best CRM around" }),
      targets(),
    );
    expect(statusOf(result, "keyword_early")).toBe("pass");
  });

  it("does not penalise an article for being longer than the SERP average", () => {
    const result = scoreArticle(
      facts({ wordCount: 3000 }),
      targets({ serpAverageWordCount: 1800 }),
    );
    expect(statusOf(result, "word_count")).toBe("pass");
  });

  it("fails an article far shorter than the pages ranking now", () => {
    const result = scoreArticle(
      facts({ wordCount: 400 }),
      targets({ serpAverageWordCount: 1800 }),
    );
    expect(statusOf(result, "word_count")).toBe("fail");
  });

  it("reports length as unknown until research has run", () => {
    const result = scoreArticle(facts(), targets());
    expect(statusOf(result, "word_count")).toBe("unknown");
  });

  it("flags themes competitors cover that the draft does not", () => {
    const result = scoreArticle(
      facts({ headings: [{ level: 2, text: "Pricing comparison" }] }),
      targets({
        competitorHeadings: ["Pricing comparison", "Free tier limits"],
      }),
    );
    expect(statusOf(result, "competitor_headings")).toBe("warn");
    expect(
      result.checks.find((check) => check.id === "competitor_headings")?.detail,
    ).toContain("Free tier limits");
  });

  it("fails when an image has no alt text", () => {
    const result = scoreArticle(
      facts({ imageCount: 2, imagesMissingAlt: 1 }),
      targets(),
    );
    expect(statusOf(result, "image_alt")).toBe("fail");
  });

  it("does not fail alt text when there are no images", () => {
    const result = scoreArticle(facts(), targets());
    expect(statusOf(result, "image_alt")).toBe("pass");
  });

  it("fails an empty meta description", () => {
    const result = scoreArticle(facts(), targets({ metaDescription: null }));
    expect(statusOf(result, "meta_description")).toBe("fail");
  });

  it("warns rather than fails when meta length is merely off", () => {
    const result = scoreArticle(facts(), targets({ metaTitle: "Short" }));
    expect(statusOf(result, "meta_title")).toBe("warn");
  });

  it("scores a fully optimised article at 100", () => {
    const result = scoreArticle(
      facts({
        headings: [
          { level: 2, text: "Why best crm matters" },
          { level: 2, text: "Pricing comparison" },
        ],
        firstWords: "best crm explained",
        wordCount: 2000,
        internalLinkCount: 4,
      }),
      targets({
        serpAverageWordCount: 1800,
        competitorHeadings: ["Pricing comparison"],
      }),
    );
    expect(result.score).toBe(100);
  });
});

describe("check details", () => {
  // A passing check whose detail reads like a failure ("[pass] ... No heading
  // mentions X") misleads both the panel's reader and an MCP agent.
  it("describes the current state, not the fix, when a check passes", () => {
    const result = scoreArticle(
      facts({
        headings: [
          { level: 2, text: "About best crm" },
          { level: 2, text: "Pricing" },
        ],
        firstWords: "best crm intro",
      }),
      targets(),
    );

    for (const check of result.checks.filter((c) => c.status === "pass")) {
      expect(check.detail).not.toMatch(
        /^(Mention|Break|No heading|Title should)/,
      );
    }
  });
});
