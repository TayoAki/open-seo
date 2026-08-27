import { and, desc, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { auditPages, audits } from "@/db/schema";

// Internal-link candidates come from the project's own most recent completed
// crawl. No extra crawling, no paid lookup — `audit_pages` already holds every
// indexable URL on the site with its title and headings.

type LinkCandidate = {
  url: string;
  title: string | null;
  wordCount: number;
};

async function latestCompletedAuditId(projectId: string) {
  const rows = await db
    .select({ id: audits.id })
    .from(audits)
    .where(and(eq(audits.projectId, projectId), eq(audits.status, "completed")))
    .orderBy(desc(audits.startedAt))
    .limit(1);
  return rows[0]?.id ?? null;
}

/**
 * Indexable, successfully-crawled pages worth linking to. Returns an empty list
 * when the project has never completed an audit, which the panel reports as
 * "run a site audit" rather than as zero candidates.
 */
async function listCandidates(
  projectId: string,
  limit: number,
): Promise<LinkCandidate[] | null> {
  const auditId = await latestCompletedAuditId(projectId);
  if (!auditId) return null;

  return db
    .select({
      url: auditPages.url,
      title: auditPages.title,
      wordCount: auditPages.wordCount,
    })
    .from(auditPages)
    .where(
      and(
        eq(auditPages.auditId, auditId),
        eq(auditPages.isIndexable, true),
        eq(auditPages.statusCode, 200),
        // A redirecting page is a poor link target even when it is indexable.
        ne(auditPages.url, ""),
      ),
    )
    .orderBy(desc(auditPages.wordCount))
    .limit(limit);
}

export const InternalLinkRepository = { listCandidates };
