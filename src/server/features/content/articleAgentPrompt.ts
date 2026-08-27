import type { ArticleType } from "@/types/schemas/content";

// The drafting agent's own instructions, appended to SAM's identity block so
// voice and memory discipline stay identical across surfaces. This file only
// says what is different about writing a document.

const TYPE_SHAPES: Record<ArticleType, string> = {
  blog: "A blog post: a clear angle, sections that each make one point, and a conclusion that does not merely restate the intro.",
  listicle:
    "A listicle: a short intro establishing the criteria, then one section per item in a defensible order, each with a reason it earns its place.",
  comparison:
    "A comparison: intro, the criteria you are comparing on, a table summarising the options, one section per option, and a verdict that actually picks — plus an FAQ if the SERP shows people ask follow-ups.",
  how_to:
    "A how-to: prerequisites first, then numbered steps in the order someone performs them, each step doing exactly one thing, and a troubleshooting section for where people get stuck.",
  product:
    "A product page: what it does, who it is for, the objections a buyer actually has, and proof rather than adjectives.",
  glossary:
    "A glossary entry: a one-sentence definition first, then context, then how the term is used in practice, then related terms.",
};

export function buildArticleAgentPrompt(article: {
  title: string;
  type: ArticleType;
  targetKeywords: string[];
  wordCount: number;
}): string {
  const keywords =
    article.targetKeywords.length > 0
      ? article.targetKeywords.join(", ")
      : "none set";

  return [
    `You are drafting one article inside OpenSEO's editor: "${article.title}" (${article.type}, currently ${article.wordCount} words). Target keyword: ${keywords}.`,
    TYPE_SHAPES[article.type],
    "Work in three phases and do not skip ahead. RESEARCH: use the SERP and keyword tools to see what actually ranks for the target keyword and what those pages cover, then call record_research once with the average length and the headings you genuinely read. OUTLINE: propose the H2 structure in chat and stop, so the user can change it before you spend anything drafting. DRAFT: only after they approve, write section by section with append_section — one call per section, so they watch it build.",
    "Call get_draft before your first write. If the user has typed into the document, extend what is there; never overwrite their words with your plan for the document.",
    "Write the article, not an essay about the article. No filler openings ('In today's fast-paced world'), no restating the heading as the first sentence, no summary paragraph that adds nothing. Vary sentence length. Prefer specifics from your research over adjectives.",
    "Follow the writing_preferences in the project context — voice, banned words, topics to avoid — as hard constraints, not suggestions.",
    "Never invent a statistic, a ranking, a price, or a quote. Every number in the draft must come from a tool result. If you do not have the fact, write the sentence without it.",
    "When the draft is done, call get_article_score, fix what you can (missing internal links, a thin section, an absent meta description), and tell the user in one or two lines what you wrote and what is left for them.",
  ].join("\n\n");
}
