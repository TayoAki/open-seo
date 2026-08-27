import { EditorContent, useEditor } from "@tiptap/react";
import { useCallback, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import { Sparkles } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { ArticleEditorToolbar } from "@/client/features/content/ArticleEditorToolbar";
import { ArticleExportMenu } from "@/client/features/content/ArticleExportMenu";
import { ArticleAgentPanel } from "@/client/features/content/ArticleAgentPanel";
import { ArticleHistoryPanel } from "@/client/features/content/ArticleHistoryPanel";
import { EditProposals } from "@/client/features/content/EditProposals";
import { ArticleStatusSelect } from "@/client/features/content/ArticleStatusSelect";
import { SaveIndicator } from "@/client/features/content/SaveIndicator";
import { SeoPanel } from "@/client/features/content/SeoPanel";
import {
  articleQueryOptions,
  invalidateArticleProposals,
} from "@/client/features/content/contentQueries";
import { useArticleAutosave } from "@/client/features/content/useArticleAutosave";
import { contentEditorExtensions } from "@/shared/content/editorExtensions";
import { stepsToJson } from "@/shared/content/serialize";
import { useImageUpload } from "@/client/features/content/useImageUpload";
import { useSamAccess } from "@/client/features/sam/useSamAccess";
import type { ArticleStatus, ProseMirrorDoc } from "@/types/schemas/content";

type Props = { projectId: string; articleId: string };

export function ArticleEditor({ projectId, articleId }: Props) {
  const { data, isPending, error } = useQuery(
    articleQueryOptions(projectId, articleId),
  );

  if (isPending) {
    return (
      <div className="flex h-64 items-center justify-center">
        <span className="loading loading-spinner" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="alert alert-error m-6">
        <span>This article could not be loaded.</span>
      </div>
    );
  }

  // Keyed on the article id so switching documents remounts the editor with the
  // new doc rather than reusing the previous one's ProseMirror state.
  return (
    <ArticleEditorSurface
      key={articleId}
      projectId={projectId}
      articleId={articleId}
      initialDoc={data.doc}
      title={data.title}
      status={data.status}
    />
  );
}

function ArticleEditorSurface({
  projectId,
  articleId,
  initialDoc,
  title,
  status,
}: Props & {
  initialDoc: ProseMirrorDoc;
  title: string;
  status: ArticleStatus;
}) {
  const autosave = useArticleAutosave(projectId, articleId);
  const [agentOpen, setAgentOpen] = useState(false);
  const { insertFiles } = useImageUpload(projectId, articleId);
  // Everything else in this editor works without an OpenRouter key. Only the
  // drafting control is hidden when the key is confirmed missing, so a
  // self-hoster is not offered a button that can do nothing. `showSetupGate`
  // stays false while the check is in flight, so the button does not flicker.
  const aiUnavailable = useSamAccess(projectId).showSetupGate;

  // handlePaste/handleDrop are created before `editor` exists, so they read it
  // through a ref rather than closing over an undefined binding.
  const editorRef = useRef<Editor | null>(null);

  const editor = useEditor({
    extensions: contentEditorExtensions,
    content: initialDoc,
    editorProps: {
      // Returning true tells ProseMirror we handled it, so the browser does not
      // also insert the image as a base64 data URI alongside the uploaded one.
      handlePaste: (_view, event) => {
        const files = event.clipboardData?.files;
        if (!files?.length) return false;
        void insertFiles(editorRef.current!, files);
        return true;
      },
      handleDrop: (_view, event) => {
        const files = event.dataTransfer?.files;
        if (!files?.length) return false;
        event.preventDefault();
        void insertFiles(editorRef.current!, files);
        return true;
      },
      attributes: {
        class: "article-editor min-h-[60vh] px-6 py-6 focus:outline-none",
        "aria-label": "Article body",
      },
    },
    onUpdate: ({ editor: instance, transaction }) => {
      // Steps carry the edit itself; docChanged filters out selection-only
      // transactions, which would otherwise record empty revisions.
      if (transaction.docChanged) {
        autosave.recordSteps(stepsToJson(transaction.steps));
      }
      autosave.schedule(instance.getJSON());
    },
  });

  // The agent writes through tools, so its sections are in the database but not
  // in this editor's ProseMirror state. Reloading is the honest way to adopt
  // them: merging a server document into a live editor would either clobber
  // whatever the user typed meanwhile or silently drop what the agent wrote.
  const reloadDocument = useCallback(() => {
    window.location.reload();
  }, []);

  // A turn can end with sections written AND edits proposed; the proposal list
  // is cheap to refetch and must not wait for a reload the user may not do.
  const onTurnSettled = useCallback(() => {
    invalidateArticleProposals(projectId, articleId);
    reloadDocument();
  }, [projectId, articleId, reloadDocument]);

  editorRef.current = editor;

  return (
    <div className="flex flex-col">
      <div className="flex items-center gap-3 px-4 py-3">
        <Link
          to="/p/$projectId/content"
          params={{ projectId }}
          className="btn btn-ghost btn-sm"
          aria-label="Back to content"
        >
          <ArrowLeft className="size-4" />
        </Link>
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">
          {title}
        </h1>
        <SaveIndicator state={autosave.state} />
        <ArticleStatusSelect
          projectId={projectId}
          articleId={articleId}
          status={status}
        />
        {!aiUnavailable && (
          <button
            type="button"
            className={`btn btn-sm ${agentOpen ? "btn-primary" : "btn-ghost"}`}
            aria-pressed={agentOpen}
            onClick={() => setAgentOpen((open) => !open)}
          >
            <Sparkles className="size-4" />
            Draft with SAM
          </button>
        )}
        <ArticleHistoryPanel projectId={projectId} articleId={articleId} />
        {editor && <ArticleExportMenu editor={editor} title={title} />}
      </div>

      <EditProposals
        projectId={projectId}
        articleId={articleId}
        onApplied={reloadDocument}
      />

      <div className="flex items-start gap-2">
        <div className="mx-4 mb-6 min-w-0 flex-1 overflow-hidden rounded-lg border border-base-300 bg-base-100">
          {editor && <ArticleEditorToolbar editor={editor} />}
          <EditorContent editor={editor} />
        </div>
        <SeoPanel projectId={projectId} articleId={articleId} />
        {agentOpen && !aiUnavailable && (
          <ArticleAgentPanel
            projectId={projectId}
            articleId={articleId}
            onClose={() => setAgentOpen(false)}
            onDocumentChanged={onTurnSettled}
          />
        )}
      </div>
    </div>
  );
}
