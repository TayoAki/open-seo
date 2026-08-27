import { diffWords } from "diff";

// Word-level diff for the review panel. Rendering happens on the client, but
// the shape is shared so a future server-rendered preview uses the same parts.

type DiffPart = {
  value: string;
  kind: "added" | "removed" | "unchanged";
};

export function diffParts(before: string, after: string): DiffPart[] {
  return diffWords(before, after).map((part) => ({
    value: part.value,
    kind: part.added ? "added" : part.removed ? "removed" : "unchanged",
  }));
}

/**
 * Whether a proposal still applies to the document.
 *
 * Proposals match on content, not positions: if the user edited that passage
 * while the agent was drafting, `findText` is gone and applying would either
 * do nothing or hit a different occurrence. Detecting that is the difference
 * between a stale proposal and a corrupted document.
 */
export function proposalState(
  markdown: string,
  findText: string,
): "applicable" | "missing" | "ambiguous" {
  if (!findText) return "missing";
  const first = markdown.indexOf(findText);
  if (first === -1) return "missing";
  return markdown.indexOf(findText, first + findText.length) === -1
    ? "applicable"
    : "ambiguous";
}

/** Replace the FIRST occurrence only; callers must check `proposalState`. */
export function applyProposal(
  markdown: string,
  findText: string,
  replaceText: string,
) {
  const index = markdown.indexOf(findText);
  if (index === -1) return null;
  return (
    markdown.slice(0, index) +
    replaceText +
    markdown.slice(index + findText.length)
  );
}
