import type { Node as ProseMirrorNode } from "@tiptap/pm/model";

// Deterministic on-page scoring. No model call: a score that changes between
// identical runs cannot be regression-tested, and the user cannot learn what
// moves it.
//
// Split in two on purpose — `extractDocumentFacts` walks ProseMirror once, and
// `scoreArticle` is pure data in, data out, so every rule is testable without
// building a document.

export type Heading = { level: number; text: string };

export type DocumentFacts = {
  wordCount: number;
  headings: Heading[];
  /** Opening prose, used for the "keyword appears early" rule. */
  firstWords: string;
  internalLinkCount: number;
  externalLinkCount: number;
  imageCount: number;
  imagesMissingAlt: number;
};

export type ScoreTargets = {
  primaryKeyword: string | null;
  title: string;
  metaTitle: string | null;
  metaDescription: string | null;
  /** Average word count of the pages currently ranking. Null until researched. */
  serpAverageWordCount: number | null;
  /** Headings competitors rank with. Empty until researched. */
  competitorHeadings: string[];
};

export type CheckStatus = "pass" | "warn" | "fail" | "unknown";

type Check = {
  id: string;
  label: string;
  status: CheckStatus;
  detail: string;
};

const FIRST_WORDS_LIMIT = 100;

// Google truncates around these lengths; the ranges are guidance, not rules,
// so being outside them warns rather than fails.
const META_TITLE_RANGE = [30, 60] as const;
const META_DESCRIPTION_RANGE = [70, 160] as const;
const INTERNAL_LINK_TARGET = 3;

function words(text: string): string[] {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/) : [];
}

function includesKeyword(haystack: string, keyword: string): boolean {
  return haystack.toLowerCase().includes(keyword.toLowerCase());
}

/** Walk the document once, collecting everything the rules below need. */
export function extractDocumentFacts(
  doc: ProseMirrorNode,
  siteHost: string | null,
): DocumentFacts {
  const headings: Heading[] = [];
  let internalLinkCount = 0;
  let externalLinkCount = 0;
  let imageCount = 0;
  let imagesMissingAlt = 0;

  doc.descendants((node) => {
    if (node.type.name === "heading") {
      headings.push({
        level: Number(node.attrs.level) || 2,
        text: node.textContent.trim(),
      });
    }
    if (node.type.name === "image") {
      imageCount += 1;
      if (!String(node.attrs.alt ?? "").trim()) imagesMissingAlt += 1;
    }
    for (const mark of node.marks) {
      if (mark.type.name !== "link") continue;
      const href = String(mark.attrs.href ?? "");
      // A relative href is always this site; an absolute one counts as
      // internal only when it points at the project's own domain.
      const isInternal = href.startsWith("/")
        ? true
        : siteHost !== null &&
          href.toLowerCase().includes(siteHost.toLowerCase());
      if (isInternal) internalLinkCount += 1;
      else externalLinkCount += 1;
    }
    return true;
  });

  const text = doc.textBetween(0, doc.content.size, " ", " ");
  const allWords = words(text);

  return {
    wordCount: allWords.length,
    headings,
    firstWords: allWords.slice(0, FIRST_WORDS_LIMIT).join(" "),
    internalLinkCount,
    externalLinkCount,
    imageCount,
    imagesMissingAlt,
  };
}

function keywordChecks(facts: DocumentFacts, targets: ScoreTargets): Check[] {
  const keyword = targets.primaryKeyword?.trim();
  if (!keyword) {
    return [
      {
        id: "keyword_set",
        label: "Target keyword",
        status: "unknown",
        detail: "Set a target keyword to score this article against it.",
      },
    ];
  }

  // Detail always describes the CURRENT state. Writing it as fix-instructions
  // regardless of status produces lines like "[pass] ... No heading mentions
  // X", which contradicts itself for a reader and misleads an MCP agent into
  // "fixing" something that already passes.
  const inTitle = includesKeyword(targets.title, keyword);
  const inOpening = includesKeyword(facts.firstWords, keyword);
  const inHeading = facts.headings.some((heading) =>
    includesKeyword(heading.text, keyword),
  );

  return [
    {
      id: "keyword_in_title",
      label: "Keyword in title",
      status: inTitle ? "pass" : "fail",
      detail: inTitle
        ? `Title contains "${keyword}".`
        : `Title should contain "${keyword}".`,
    },
    {
      id: "keyword_early",
      label: "Keyword in opening",
      status: inOpening ? "pass" : "warn",
      detail: inOpening
        ? `Appears in the first ${FIRST_WORDS_LIMIT} words.`
        : `Mention "${keyword}" in the first ${FIRST_WORDS_LIMIT} words.`,
    },
    {
      id: "keyword_in_heading",
      label: "Keyword in a heading",
      status: inHeading ? "pass" : "warn",
      detail: inHeading
        ? `A heading mentions "${keyword}".`
        : `No heading mentions "${keyword}".`,
    },
  ];
}

function structureChecks(facts: DocumentFacts, targets: ScoreTargets): Check[] {
  const checks: Check[] = [
    {
      id: "has_headings",
      label: "Uses headings",
      status: facts.headings.length >= 2 ? "pass" : "warn",
      detail:
        facts.headings.length >= 2
          ? `${facts.headings.length} headings.`
          : "Break the article up with at least two headings.",
    },
  ];

  if (targets.serpAverageWordCount === null) {
    checks.push({
      id: "word_count",
      label: "Length vs competitors",
      status: "unknown",
      detail: "Run research to compare length against the pages ranking now.",
    });
  } else {
    // Being longer than the SERP average is not a problem; being far shorter is.
    const ratio = facts.wordCount / targets.serpAverageWordCount;
    checks.push({
      id: "word_count",
      label: "Length vs competitors",
      status: ratio >= 0.8 ? "pass" : ratio >= 0.5 ? "warn" : "fail",
      detail: `${facts.wordCount} words against a SERP average of ${targets.serpAverageWordCount}.`,
    });
  }

  const missingHeadings = targets.competitorHeadings.filter(
    (heading) =>
      !facts.headings.some((own) => includesKeyword(own.text, heading)),
  );
  if (targets.competitorHeadings.length > 0) {
    checks.push({
      id: "competitor_headings",
      label: "Topics competitors cover",
      status: missingHeadings.length === 0 ? "pass" : "warn",
      detail:
        missingHeadings.length === 0
          ? "Covers the themes competitors rank with."
          : `Missing: ${missingHeadings.slice(0, 3).join(", ")}`,
    });
  }

  return checks;
}

function lengthCheck(
  id: string,
  label: string,
  value: string | null,
  [min, max]: readonly [number, number],
): Check {
  if (!value?.trim()) {
    return { id, label, status: "fail", detail: `${label} is empty.` };
  }
  const length = value.trim().length;
  return {
    id,
    label,
    // Length guidance, not a rule: outside the range warns, it does not fail.
    status: length >= min && length <= max ? "pass" : "warn",
    detail: `${length} characters (aim for ${min}–${max}).`,
  };
}

function metaChecks(targets: ScoreTargets): Check[] {
  return [
    lengthCheck(
      "meta_title",
      "Meta title",
      targets.metaTitle,
      META_TITLE_RANGE,
    ),
    lengthCheck(
      "meta_description",
      "Meta description",
      targets.metaDescription,
      META_DESCRIPTION_RANGE,
    ),
  ];
}

function linkAndMediaChecks(facts: DocumentFacts): Check[] {
  return [
    {
      id: "internal_links",
      label: "Internal links",
      status:
        facts.internalLinkCount >= INTERNAL_LINK_TARGET
          ? "pass"
          : facts.internalLinkCount > 0
            ? "warn"
            : "fail",
      detail: `${facts.internalLinkCount} of ${INTERNAL_LINK_TARGET} suggested internal links.`,
    },
    {
      id: "image_alt",
      label: "Image alt text",
      status: facts.imagesMissingAlt === 0 ? "pass" : "fail",
      detail:
        facts.imageCount === 0
          ? "No images yet."
          : `${facts.imagesMissingAlt} of ${facts.imageCount} images have no alt text.`,
    },
  ];
}

const STATUS_POINTS: Record<CheckStatus, number> = {
  pass: 1,
  warn: 0.5,
  fail: 0,
  unknown: 0,
};

/**
 * Score an article out of 100.
 *
 * Checks that cannot be evaluated yet (no keyword, no research) are excluded
 * from the denominator rather than counted as failures — scoring an article
 * down for data the user has not gathered would make the number meaningless.
 */
export function scoreArticle(facts: DocumentFacts, targets: ScoreTargets) {
  const checks = [
    ...keywordChecks(facts, targets),
    ...structureChecks(facts, targets),
    ...metaChecks(targets),
    ...linkAndMediaChecks(facts),
  ];

  const scored = checks.filter((check) => check.status !== "unknown");
  const points = scored.reduce(
    (total, check) => total + STATUS_POINTS[check.status],
    0,
  );
  const score =
    scored.length === 0 ? null : Math.round((points / scored.length) * 100);

  return { score, checks, wordCount: facts.wordCount };
}
