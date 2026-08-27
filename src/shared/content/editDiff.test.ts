import { describe, expect, it } from "vitest";
import { applyProposal, diffParts, proposalState } from "./editDiff";

describe("diffParts", () => {
  it("marks what changed between two versions", () => {
    const parts = diffParts("the quick brown fox", "the slow brown fox");

    expect(
      parts.filter((p) => p.kind === "removed").map((p) => p.value.trim()),
    ).toEqual(["quick"]);
    expect(
      parts.filter((p) => p.kind === "added").map((p) => p.value.trim()),
    ).toEqual(["slow"]);
  });

  it("keeps unchanged text so the reader sees context", () => {
    const parts = diffParts("one two three", "one two four");

    expect(
      parts.some((p) => p.kind === "unchanged" && p.value.includes("one")),
    ).toBe(true);
  });
});

describe("proposalState", () => {
  it("applies when the passage is present exactly once", () => {
    expect(proposalState("a b c", "b")).toBe("applicable");
  });

  it("reports missing when the user has already rewritten that passage", () => {
    // The agent drafted against text that no longer exists; applying blind
    // would silently do nothing while reporting success.
    expect(proposalState("a x c", "b")).toBe("missing");
  });

  it("refuses an ambiguous match rather than guessing an occurrence", () => {
    expect(proposalState("b and b", "b")).toBe("ambiguous");
  });

  it("treats empty search text as missing", () => {
    expect(proposalState("anything", "")).toBe("missing");
  });
});

describe("applyProposal", () => {
  it("replaces the passage", () => {
    expect(applyProposal("one two three", "two", "TWO")).toBe("one TWO three");
  });

  it("returns null when the passage is gone", () => {
    expect(applyProposal("one three", "two", "TWO")).toBeNull();
  });
});
