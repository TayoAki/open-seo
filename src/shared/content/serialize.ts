import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { Step } from "@tiptap/pm/transform";
import type { ProseMirrorDoc } from "@/types/schemas/content";

// ProseMirror's `toJSON()` is typed `any`. These two helpers are the single
// place that crossing is asserted, so every caller gets a real type and the
// codebase has one documented boundary instead of an assertion per call site.

// A document node always serializes to a doc-shaped object; the assertion is
// the `any` from ProseMirror's own signature, not a claim about the value.
export function docToJson(doc: ProseMirrorNode): ProseMirrorDoc {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- see above
  return doc.toJSON() as ProseMirrorDoc;
}

export function stepsToJson(steps: readonly Step[]): unknown[] {
  return steps.map((step): unknown => step.toJSON());
}
