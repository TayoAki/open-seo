import type { Editor } from "@tiptap/react";
import { Download } from "lucide-react";
import { docToMarkdown } from "@/shared/content/markdown";

// Exports the LIVE document, not the stored mirror, so a file downloaded
// mid-edit matches what is on screen rather than the last autosave.

function slugify(title: string) {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "article"
  );
}

function download(filename: string, contents: string, mime: string) {
  const url = URL.createObjectURL(new Blob([contents], { type: mime }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function ArticleExportMenu({
  editor,
  title,
}: {
  editor: Editor;
  title: string;
}) {
  const slug = slugify(title);

  return (
    <div className="dropdown dropdown-end">
      <button type="button" tabIndex={0} className="btn btn-ghost btn-sm">
        <Download className="size-4" />
        Export
      </button>
      <ul
        tabIndex={0}
        className="menu dropdown-content z-10 w-44 rounded-box bg-base-100 p-2 shadow"
      >
        <li>
          <button
            type="button"
            onClick={() =>
              download(
                `${slug}.md`,
                docToMarkdown(editor.state.doc),
                "text/markdown",
              )
            }
          >
            Markdown (.md)
          </button>
        </li>
        <li>
          <button
            type="button"
            onClick={() =>
              download(`${slug}.html`, editor.getHTML(), "text/html")
            }
          >
            HTML (.html)
          </button>
        </li>
        <li>
          <button
            type="button"
            onClick={() =>
              void navigator.clipboard.writeText(
                docToMarkdown(editor.state.doc),
              )
            }
          >
            Copy markdown
          </button>
        </li>
      </ul>
    </div>
  );
}
