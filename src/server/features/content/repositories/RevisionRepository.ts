import { and, asc, desc, eq, lte } from "drizzle-orm";
import { db } from "@/db";
import { articleRevisions } from "@/db/schema";

// Append-only history for one article. Ordering is by `seq`, never by
// timestamp: two writes inside the same millisecond would tie, and replay has
// to happen in exactly the recorded order.

export type RevisionRow = typeof articleRevisions.$inferSelect;

async function latest(articleId: string): Promise<RevisionRow | null> {
  const rows = await db
    .select()
    .from(articleRevisions)
    .where(eq(articleRevisions.articleId, articleId))
    .orderBy(desc(articleRevisions.seq))
    .limit(1);
  return rows[0] ?? null;
}

async function list(articleId: string) {
  return db
    .select({
      id: articleRevisions.id,
      seq: articleRevisions.seq,
      kind: articleRevisions.kind,
      author: articleRevisions.author,
      label: articleRevisions.label,
      createdAt: articleRevisions.createdAt,
    })
    .from(articleRevisions)
    .where(eq(articleRevisions.articleId, articleId))
    .orderBy(desc(articleRevisions.seq));
}

async function insert(row: typeof articleRevisions.$inferInsert) {
  await db.insert(articleRevisions).values(row);
}

/** Fold more steps into the open revision. */
async function appendPayload(id: string, payload: string) {
  await db
    .update(articleRevisions)
    .set({ payload })
    .where(eq(articleRevisions.id, id));
}

/**
 * The nearest snapshot at or before `seq`, plus every delta between it and
 * `seq` — exactly the inputs `rebuildDoc` needs.
 */
async function replayWindow(articleId: string, seq: number) {
  const [snapshot] = await db
    .select()
    .from(articleRevisions)
    .where(
      and(
        eq(articleRevisions.articleId, articleId),
        eq(articleRevisions.kind, "snapshot"),
        lte(articleRevisions.seq, seq),
      ),
    )
    .orderBy(desc(articleRevisions.seq))
    .limit(1);

  if (!snapshot) return null;

  const deltas = await db
    .select({ payload: articleRevisions.payload, seq: articleRevisions.seq })
    .from(articleRevisions)
    .where(
      and(
        eq(articleRevisions.articleId, articleId),
        eq(articleRevisions.kind, "delta"),
        lte(articleRevisions.seq, seq),
      ),
    )
    .orderBy(asc(articleRevisions.seq));

  return {
    snapshot,
    deltas: deltas.filter((delta) => delta.seq > snapshot.seq),
  };
}

export const RevisionRepository = {
  latest,
  list,
  insert,
  appendPayload,
  replayWindow,
};
