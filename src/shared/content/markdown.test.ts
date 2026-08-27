import { describe, expect, it } from "vitest";
import {
  countWords,
  deriveTitle,
  docToMarkdown,
  emptyDoc,
  markdownToDoc,
} from "./markdown";

// The invariant these guard: `body_markdown` is a lossless-enough mirror of
// `doc_json` for MCP agents to read AND write back. A node the editor can
// produce but the serializer drops would silently truncate a user's article.

describe("markdown round-trip", () => {
  it("preserves every node type the editor can produce", () => {
    const markdown = [
      "## Heading two",
      "",
      "Text with **bold**, _italic_, ~~strike~~, `code`, and a [link](https://example.com).",
      "",
      "- first",
      "- second",
      "",
      "1. one",
      "2. two",
      "",
      "> quoted",
      "",
      "```ts",
      "const x = 1;",
      "```",
      "",
      "---",
    ].join("\n");

    expect(docToMarkdown(markdownToDoc(markdown)).trim()).toBe(markdown);
  });

  it("keeps heading levels distinct", () => {
    const doc = markdownToDoc("## Two\n\n### Three\n\n#### Four");
    expect(docToMarkdown(doc).trim()).toBe("## Two\n\n### Three\n\n#### Four");
  });
});

describe("countWords", () => {
  it("counts prose, not markdown syntax", () => {
    // Four visible words; the emphasis markers and list bullet are not words.
    expect(countWords(markdownToDoc("- **one** two _three_ four"))).toBe(4);
  });

  it("is zero for an empty document", () => {
    expect(countWords(markdownToDoc(""))).toBe(0);
  });
});

describe("deriveTitle", () => {
  it("prefers the first heading", () => {
    expect(deriveTitle(markdownToDoc("## Real title\n\nBody text"))).toBe(
      "Real title",
    );
  });

  it("falls back to the first paragraph when there is no heading", () => {
    expect(deriveTitle(markdownToDoc("Just a paragraph"))).toBe(
      "Just a paragraph",
    );
  });

  it("is null for an empty document", () => {
    expect(deriveTitle(markdownToDoc(""))).toBeNull();
  });
});

describe("emptyDoc", () => {
  it("satisfies the schema rather than having zero children", () => {
    // `{type:"doc",content:[]}` parses but violates the doc's `block+` content
    // expression, leaving the editor with no block to render.
    expect(() => emptyDoc().check()).not.toThrow();
    expect(emptyDoc().childCount).toBe(1);
  });

  it("serializes to empty markdown", () => {
    expect(docToMarkdown(emptyDoc()).trim()).toBe("");
  });
});

describe("images", () => {
  // The editor can insert an image, so the serializer must handle one: an
  // unhandled node type throws mid-save and loses the write.
  it("round-trips an image with its alt text", () => {
    const markdown = "![A chart of results](/api/media/abc123)";

    expect(docToMarkdown(markdownToDoc(markdown)).trim()).toBe(markdown);
  });

  it("keeps an image with empty alt text serializable", () => {
    const markdown = "![](/api/media/abc123)";

    expect(docToMarkdown(markdownToDoc(markdown)).trim()).toBe(markdown);
  });
});
