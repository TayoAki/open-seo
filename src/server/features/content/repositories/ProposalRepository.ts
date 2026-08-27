import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { articleEditProposals } from "@/db/schema";

export type ProposalRow = typeof articleEditProposals.$inferSelect;

async function insert(row: typeof articleEditProposals.$inferInsert) {
  await db.insert(articleEditProposals).values(row);
}

async function listPending(articleId: string): Promise<ProposalRow[]> {
  return db
    .select()
    .from(articleEditProposals)
    .where(
      and(
        eq(articleEditProposals.articleId, articleId),
        eq(articleEditProposals.status, "pending"),
      ),
    )
    .orderBy(desc(articleEditProposals.createdAt));
}

async function getById(id: string): Promise<ProposalRow | null> {
  const rows = await db
    .select()
    .from(articleEditProposals)
    .where(eq(articleEditProposals.id, id))
    .limit(1);
  return rows[0] ?? null;
}

async function setStatus(
  id: string,
  status: ProposalRow["status"],
  resolvedAt: string,
) {
  await db
    .update(articleEditProposals)
    .set({ status, resolvedAt })
    .where(eq(articleEditProposals.id, id));
}

export const ProposalRepository = { insert, listPending, getById, setStatus };
