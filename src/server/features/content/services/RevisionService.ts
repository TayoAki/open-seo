import { AppError } from "@/server/lib/errors";
import { RevisionRepository } from "@/server/features/content/repositories/RevisionRepository";
import {
  isSnapshotSeq,
  rebuildDoc,
  RevisionReplayError,
  shouldCoalesce,
} from "@/shared/content/revisions";
import { parseSteps } from "@/shared/content/revisionPayload";
import { docToJson } from "@/shared/content/serialize";
import type { ArticleAuthor, ProseMirrorDoc } from "@/types/schemas/content";

// Writes the history. Every article mutation records here, and the cadence
// rules live in @/shared/content/revisions so the same logic is unit-testable
// without a database.

type RecordArgs = {
  articleId: string;
  /** Serialized ProseMirror steps for this edit, in order. */
  steps: unknown[];
  /** The document AFTER the edit — written when this revision is a snapshot. */
  doc: ProseMirrorDoc;
  author: ArticleAuthor;
  label?: string;
};

/**
 * Record an edit.
 *
 * The first revision for an article is always a snapshot: replay needs a base,
 * and deltas recorded before one would be unreachable forever.
 */
async function recordEdit(args: RecordArgs) {
  const latest = await RevisionRepository.latest(args.articleId);
  const now = new Date();

  if (!args.label && shouldCoalesce(latest, args.author, now) && latest) {
    const existing = parseSteps(latest.payload);
    await RevisionRepository.appendPayload(
      latest.id,
      JSON.stringify([...existing, ...args.steps]),
    );
    return { seq: latest.seq, coalesced: true };
  }

  const seq = (latest?.seq ?? 0) + 1;
  // A labelled revision is a checkpoint someone may restore to directly, so it
  // stores the whole document rather than depending on replay.
  const snapshot = !latest || isSnapshotSeq(seq) || Boolean(args.label);

  await RevisionRepository.insert({
    id: crypto.randomUUID(),
    articleId: args.articleId,
    seq,
    kind: snapshot ? "snapshot" : "delta",
    payload: JSON.stringify(snapshot ? args.doc : args.steps),
    author: args.author,
    label: args.label ?? null,
    createdAt: now.toISOString(),
  });

  return { seq, coalesced: false };
}

/**
 * Force a labelled snapshot. Called before an agent run so any AI change is one
 * restore away from being undone.
 */
async function checkpoint(
  articleId: string,
  doc: ProseMirrorDoc,
  author: ArticleAuthor,
  label: string,
) {
  return recordEdit({ articleId, steps: [], doc, author, label });
}

async function listRevisions(articleId: string) {
  return RevisionRepository.list(articleId);
}

/** Rebuild the document as of a revision, without writing anything. */
async function documentAt(articleId: string, seq: number) {
  const window = await RevisionRepository.replayWindow(articleId, seq);
  if (!window) {
    throw new AppError(
      "NOT_FOUND",
      "No snapshot exists at or before that point",
    );
  }

  try {
    const doc = rebuildDoc(
      JSON.parse(window.snapshot.payload),
      window.deltas.map((delta) => parseSteps(delta.payload)),
    );
    return docToJson(doc);
  } catch (cause) {
    if (cause instanceof RevisionReplayError) {
      // A corrupt delta makes every later revision unreachable too. Surface it
      // as a plain failure rather than restoring a half-applied document.
      throw new AppError(
        "INTERNAL_ERROR",
        "This version could not be rebuilt",
        {
          reason: cause.message,
        },
      );
    }
    throw cause;
  }
}

export const RevisionService = {
  recordEdit,
  checkpoint,
  listRevisions,
  documentAt,
};
