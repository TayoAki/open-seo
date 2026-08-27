import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Step } from "@tiptap/pm/transform";
import { contentSchema } from "@/shared/content/schema";

// Replay half of the history model. Kept pure and shared so the same code path
// rebuilds a document on the server (restore) and could preview one on the
// client without a round trip.

/** Edits inside this window, from the same author, fold into one revision. */
const COALESCE_WINDOW_MS = 5 * 60 * 1000;

/** A full document is written every Nth revision to bound replay length. */
const SNAPSHOT_EVERY = 50;

export class RevisionReplayError extends Error {}

/**
 * Apply serialized ProseMirror steps in order.
 *
 * A step that no longer applies (because an earlier revision was corrupt or
 * written out of order) throws rather than silently returning a half-applied
 * document — a wrong restore is worse than a failed one.
 */
export function applySteps(
  doc: ProseMirrorNode,
  steps: unknown[],
): ProseMirrorNode {
  let current = doc;
  for (const [index, raw] of steps.entries()) {
    let step: Step;
    try {
      step = Step.fromJSON(contentSchema, raw);
    } catch (cause) {
      throw new RevisionReplayError(
        `Step ${index} could not be parsed: ${String(cause)}`,
      );
    }
    // `apply` reports an expected mismatch via `result.failed`, but THROWS a
    // RangeError when a position is outside the document entirely. Both mean
    // the same thing to a caller — this revision cannot be replayed — so both
    // surface as RevisionReplayError instead of one escaping as a raw crash.
    let result;
    try {
      result = step.apply(current);
    } catch (cause) {
      throw new RevisionReplayError(
        `Step ${index} could not be applied: ${String(cause)}`,
      );
    }
    if (result.failed !== null || !result.doc) {
      throw new RevisionReplayError(
        `Step ${index} did not apply: ${result.failed ?? "unknown reason"}`,
      );
    }
    current = result.doc;
  }
  return current;
}

/**
 * Rebuild the document as of a revision: start from the nearest preceding
 * snapshot and replay every delta recorded after it.
 */
export function rebuildDoc(
  snapshot: unknown,
  deltas: unknown[][],
): ProseMirrorNode {
  let doc: ProseMirrorNode;
  try {
    doc = contentSchema.nodeFromJSON(snapshot);
  } catch (cause) {
    throw new RevisionReplayError(
      `Snapshot is not a valid document: ${String(cause)}`,
    );
  }
  for (const steps of deltas) doc = applySteps(doc, steps);
  return doc;
}

/**
 * Whether a new edit folds into the open revision instead of starting one.
 *
 * A different author always starts a new revision: attributing someone else's
 * words to the previous editor would make history lie, and the agent's writes
 * must stay separately revertible from the user's.
 */
export function shouldCoalesce(
  latest: { kind: string; author: string; createdAt: string } | null,
  author: string,
  now: Date,
): boolean {
  if (!latest || latest.kind !== "delta" || latest.author !== author) {
    return false;
  }
  const age = now.getTime() - new Date(latest.createdAt).getTime();
  return age >= 0 && age < COALESCE_WINDOW_MS;
}

/** Snapshots land on a fixed cadence so replay never grows unbounded. */
export function isSnapshotSeq(seq: number): boolean {
  return seq % SNAPSHOT_EVERY === 0;
}
