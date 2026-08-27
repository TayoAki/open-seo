import { Placeholder } from "@tiptap/extensions";
import { StarterKit } from "@tiptap/starter-kit";
import type { Extensions } from "@tiptap/core";

// The ONE extension list. The client builds the editor from it and the server
// builds the ProseMirror schema from it (`getSchema`) to parse stored docs and
// render markdown. If these ever diverge, a doc the editor can produce becomes
// a doc the server cannot serialize, so both sides import this.
//
// StarterKit v3 already bundles link, underline, and the list/code/quote nodes;
// adding them separately would register duplicates.
export const contentEditorExtensions: Extensions = [
  StarterKit.configure({
    heading: { levels: [2, 3, 4] },
    link: { openOnClick: false },
  }),
  // Rendered by the `.article-editor p.is-editor-empty` rule in app.css.
  Placeholder.configure({
    placeholder: "Start writing, or let SAM draft it for you…",
  }),
];
