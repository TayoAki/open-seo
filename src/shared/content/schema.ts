import { getSchema } from "@tiptap/core";
import { contentEditorExtensions } from "@/shared/content/editorExtensions";

// The ProseMirror schema behind the editor. Built once from the shared
// extension list and used everywhere a document is parsed, serialized, or
// replayed, so the editor, the markdown mirror, and revision replay can never
// disagree about what a valid document is.
export const contentSchema = getSchema(contentEditorExtensions);
