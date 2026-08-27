import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import MarkdownIt from "markdown-it";
import {
  MarkdownParser,
  MarkdownSerializer,
  type MarkdownSerializerState,
} from "prosemirror-markdown";
import { contentSchema } from "@/shared/content/schema";

// `bodyMarkdown` is a derived mirror of `docJson`. Everything that writes an
// article renders it here in the same write, so MCP tools and exports never
// parse ProseMirror and never read a stale body.
//
// Shared rather than server-only: the server renders the stored mirror, and the
// client renders the same markdown for export from the live (possibly unsaved)
// document. One serializer means the exported file matches what gets stored.
//
// prosemirror-markdown's defaults target its own demo schema (`bullet_list`,
// `code_block`); TipTap uses camelCase node names, so both directions are
// mapped explicitly below rather than relying on those defaults.

const serializer = new MarkdownSerializer(
  {
    doc(state, node) {
      state.renderContent(node);
    },
    paragraph(state, node) {
      state.renderInline(node);
      state.closeBlock(node);
    },
    heading(state, node) {
      state.write(`${"#".repeat(Number(node.attrs.level) || 2)} `);
      state.renderInline(node);
      state.closeBlock(node);
    },
    blockquote(state, node) {
      state.wrapBlock("> ", null, node, () => state.renderContent(node));
    },
    bulletList(state, node) {
      state.renderList(node, "  ", () => "- ");
    },
    orderedList(state, node) {
      const start = Number(node.attrs.start) || 1;
      const maxWidth = String(start + node.childCount - 1).length;
      const space = " ".repeat(maxWidth + 2);
      state.renderList(node, space, (i) => {
        const label = String(start + i);
        return `${label.padStart(maxWidth)}. `;
      });
    },
    listItem(state, node) {
      state.renderContent(node);
    },
    codeBlock(state, node) {
      const language = String(node.attrs.language ?? "");
      state.write(`\`\`\`${language}\n`);
      state.text(node.textContent, false);
      state.ensureNewLine();
      state.write("```");
      state.closeBlock(node);
    },
    image(state, node) {
      const alt = state.esc(String(node.attrs.alt ?? ""));
      const src = state.esc(String(node.attrs.src ?? ""));
      const title = node.attrs.title
        ? ` "${String(node.attrs.title).replace(/"/g, '\\"')}"`
        : "";
      state.write(`![${alt}](${src}${title})`);
    },
    horizontalRule(state, node) {
      state.write("---");
      state.closeBlock(node);
    },
    hardBreak(state, node, parent, index) {
      // A trailing hard break has nothing to separate; drop it rather than
      // emitting a dangling backslash.
      for (let i = index + 1; i < parent.childCount; i += 1) {
        if (parent.child(i).type !== node.type) {
          state.write("\\\n");
          return;
        }
      }
    },
    text(state, node) {
      state.text(node.text ?? "");
    },
  },
  {
    bold: {
      open: "**",
      close: "**",
      mixable: true,
      expelEnclosingWhitespace: true,
    },
    italic: {
      open: "_",
      close: "_",
      mixable: true,
      expelEnclosingWhitespace: true,
    },
    strike: {
      open: "~~",
      close: "~~",
      mixable: true,
      expelEnclosingWhitespace: true,
    },
    code: { open: "`", close: "`", escape: false },
    underline: { open: "", close: "", mixable: true },
    link: {
      open: "[",
      close(state: MarkdownSerializerState, mark) {
        const href = String(mark.attrs.href ?? "");
        const title = mark.attrs.title
          ? ` "${String(mark.attrs.title).replace(/"/g, '\\"')}"`
          : "";
        return `](${state.esc(href)}${title})`;
      },
    },
  },
);

// The "default" preset, not prosemirror-markdown's CommonMark tokenizer:
// CommonMark has no strikethrough, so `~~text~~` would survive parsing as
// literal text and come back out escaped.
const tokenizer = MarkdownIt("default", { html: false, linkify: false });

const parser = new MarkdownParser(contentSchema, tokenizer, {
  paragraph: { block: "paragraph" },
  heading: {
    block: "heading",
    getAttrs: (token) => ({ level: Number(token.tag.slice(1)) || 2 }),
  },
  blockquote: { block: "blockquote" },
  bullet_list: { block: "bulletList" },
  ordered_list: {
    block: "orderedList",
    getAttrs: (token) => ({ start: Number(token.attrGet("start")) || 1 }),
  },
  list_item: { block: "listItem" },
  fence: {
    block: "codeBlock",
    getAttrs: (token) => ({ language: token.info || null }),
    noCloseToken: true,
  },
  code_block: { block: "codeBlock", noCloseToken: true },
  hr: { node: "horizontalRule" },
  image: {
    node: "image",
    getAttrs: (token) => ({
      src: token.attrGet("src"),
      alt: token.children?.[0]?.content ?? null,
      title: token.attrGet("title") || null,
    }),
  },
  hardbreak: { node: "hardBreak" },
  em: { mark: "italic" },
  strong: { mark: "bold" },
  s: { mark: "strike" },
  code_inline: { mark: "code", noCloseToken: true },
  link: {
    mark: "link",
    getAttrs: (token) => ({
      href: token.attrGet("href"),
      title: token.attrGet("title") || null,
    }),
  },
});

/** Parse a stored ProseMirror doc. Throws if it does not fit the schema. */
export function docFromJson(doc: unknown): ProseMirrorNode {
  return contentSchema.nodeFromJSON(doc);
}

export function docToMarkdown(doc: ProseMirrorNode): string {
  // TipTap's list nodes carry no `tight` attr, so without this every list
  // round-trips with a blank line injected between its items.
  return serializer.serialize(doc, { tightLists: true });
}

export function markdownToDoc(markdown: string): ProseMirrorNode {
  return parser.parse(markdown);
}

/**
 * A valid empty document — one empty paragraph, not zero children.
 *
 * The doc node's content expression is `block+`, so `{type:"doc",content:[]}`
 * is schema-invalid: `nodeFromJSON` accepts it without complaint, but the
 * editor then renders no block for the caret or the placeholder to live in.
 */
export function emptyDoc(): ProseMirrorNode {
  const doc = contentSchema.topNodeType.createAndFill();
  if (!doc) throw new Error("Editor schema cannot produce an empty document");
  return doc;
}

/**
 * Words in the document's visible text. Drives the list view's sort and the
 * SEO panel's word-count target, so it counts prose, not markdown syntax.
 */
export function countWords(doc: ProseMirrorNode): number {
  const text = doc.textBetween(0, doc.content.size, " ", " ").trim();
  return text ? text.split(/\s+/).length : 0;
}

/** Title from the doc's first heading, falling back to its first text. */
export function deriveTitle(doc: ProseMirrorNode): string | null {
  let title: string | null = null;
  doc.descendants((node) => {
    if (title) return false;
    if (node.type.name === "heading" || node.type.name === "paragraph") {
      const text = node.textContent.trim();
      if (text) {
        title = text.length > 300 ? text.slice(0, 300) : text;
        return false;
      }
    }
    return true;
  });
  return title;
}
