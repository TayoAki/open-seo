import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { articleAgentRuns, articleResearchFindings } from "@/db/schema";

// Run bookkeeping and the durable half of the agent's research.
//
// Findings outlive the conversation that produced them on purpose: the SEO
// panel compares a draft against the SERP long after the chat is closed, and
// re-researching to redraw a panel would spend the user's credits again.

type FindingKind = (typeof articleResearchFindings.$inferSelect)["kind"];

async function startRun(row: typeof articleAgentRuns.$inferInsert) {
  await db.insert(articleAgentRuns).values(row);
}

async function finishRun(
  id: string,
  values: {
    status: (typeof articleAgentRuns.$inferSelect)["status"];
    creditsSpent?: number;
    completedAt: string;
  },
) {
  await db
    .update(articleAgentRuns)
    .set(values)
    .where(eq(articleAgentRuns.id, id));
}

async function latestRun(articleId: string) {
  const rows = await db
    .select()
    .from(articleAgentRuns)
    .where(eq(articleAgentRuns.articleId, articleId))
    .orderBy(desc(articleAgentRuns.createdAt))
    .limit(1);
  return rows[0] ?? null;
}

/**
 * Replace a kind of finding wholesale. Research re-run for the same article
 * supersedes what it found last time — merging would leave headings from a SERP
 * that has since changed.
 */
async function replaceFindings(
  articleId: string,
  kind: FindingKind,
  values: string[],
) {
  await db
    .delete(articleResearchFindings)
    .where(
      and(
        eq(articleResearchFindings.articleId, articleId),
        eq(articleResearchFindings.kind, kind),
      ),
    );
  if (values.length === 0) return;
  const createdAt = new Date().toISOString();
  await db
    .insert(articleResearchFindings)
    .values(values.map((value) => ({ articleId, kind, value, createdAt })))
    .onConflictDoNothing();
}

async function listFindings(articleId: string) {
  return db
    .select({
      kind: articleResearchFindings.kind,
      value: articleResearchFindings.value,
    })
    .from(articleResearchFindings)
    .where(eq(articleResearchFindings.articleId, articleId));
}

export const ArticleAgentRepository = {
  startRun,
  finishRun,
  latestRun,
  replaceFindings,
  listFindings,
};
