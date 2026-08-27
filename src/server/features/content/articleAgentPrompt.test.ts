import { describe, expect, it } from "vitest";
import { buildArticleAgentPrompt } from "./articleAgentPrompt";

const article = {
  title: "Best CRM for startups",
  type: "comparison" as const,
  targetKeywords: ["best crm"],
  wordCount: 0,
};

describe("buildArticleAgentPrompt", () => {
  it("orders the phases so nothing is drafted before the outline is approved", () => {
    const prompt = buildArticleAgentPrompt(article);
    const research = prompt.indexOf("RESEARCH");
    const outline = prompt.indexOf("OUTLINE");
    const draft = prompt.indexOf("DRAFT");

    expect(research).toBeGreaterThan(-1);
    expect(outline).toBeGreaterThan(research);
    expect(draft).toBeGreaterThan(outline);
  });

  it("shapes the outline by article type", () => {
    expect(buildArticleAgentPrompt(article)).toContain("verdict");
    expect(buildArticleAgentPrompt({ ...article, type: "how_to" })).toContain(
      "numbered steps",
    );
  });

  it("forbids inventing figures, the failure that matters most in SEO copy", () => {
    expect(buildArticleAgentPrompt(article)).toMatch(
      /Never invent a statistic/,
    );
  });

  it("tells the agent to read the draft before writing over it", () => {
    expect(buildArticleAgentPrompt(article)).toContain("get_draft");
  });

  it("says when no keyword is set rather than leaving it blank", () => {
    expect(
      buildArticleAgentPrompt({ ...article, targetKeywords: [] }),
    ).toContain("none set");
  });
});
