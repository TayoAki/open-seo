import { AppError } from "@/server/lib/errors";
import { ArticleService } from "@/server/features/content/services/ArticleService";
import { ArticleRepository } from "@/server/features/content/repositories/ArticleRepository";
import { ProposalRepository } from "@/server/features/content/repositories/ProposalRepository";
import { applyProposal, proposalState } from "@/shared/content/editDiff";

// Edits to existing prose go through review: the agent proposes, the user sees
// a diff, and only an explicit apply changes the document.

async function requireArticle(projectId: string, articleId: string) {
  const article = await ArticleRepository.getById(projectId, articleId);
  if (!article) throw new AppError("NOT_FOUND", "Article not found");
  return article;
}

async function propose(
  articleId: string,
  input: { findText: string; replaceText: string; reason?: string },
) {
  const id = crypto.randomUUID();
  await ProposalRepository.insert({
    id,
    articleId,
    findText: input.findText,
    replaceText: input.replaceText,
    reason: input.reason ?? null,
    status: "pending",
    createdAt: new Date().toISOString(),
  });
  return { id };
}

/**
 * Pending proposals, each annotated with whether it still applies to the
 * document as it stands now. A proposal drafted against a passage the user has
 * since rewritten is surfaced as stale rather than offered as applyable.
 */
async function listPending(projectId: string, articleId: string) {
  const article = await requireArticle(projectId, articleId);
  const rows = await ProposalRepository.listPending(articleId);
  return rows.map((row) => ({
    id: row.id,
    findText: row.findText,
    replaceText: row.replaceText,
    reason: row.reason,
    createdAt: row.createdAt,
    state: proposalState(article.bodyMarkdown, row.findText),
  }));
}

async function apply(projectId: string, proposalId: string) {
  const proposal = await ProposalRepository.getById(proposalId);
  if (!proposal) throw new AppError("NOT_FOUND", "Proposal not found");
  // Scope check via the article: a proposal id alone must not reach another
  // project's document.
  const article = await requireArticle(projectId, proposal.articleId);
  if (proposal.status !== "pending") {
    throw new AppError("CONFLICT", "This suggestion was already resolved");
  }

  const state = proposalState(article.bodyMarkdown, proposal.findText);
  if (state !== "applicable") {
    // Mark it stale so the panel stops offering it, rather than leaving a
    // proposal that will fail every time it is clicked.
    await ProposalRepository.setStatus(
      proposalId,
      "stale",
      new Date().toISOString(),
    );
    throw new AppError(
      "CONFLICT",
      state === "missing"
        ? "That passage has changed since the suggestion was made"
        : "That passage appears more than once, so it is not clear which to change",
    );
  }

  const next = applyProposal(
    article.bodyMarkdown,
    proposal.findText,
    proposal.replaceText,
  );
  if (next === null) throw new AppError("CONFLICT", "That passage has changed");

  // Author "agent": the words are the agent's even though the user approved
  // them, so history attributes and reverts them as an agent edit.
  await ArticleService.saveMarkdown(
    projectId,
    proposal.articleId,
    next,
    "agent",
  );
  await ProposalRepository.setStatus(
    proposalId,
    "applied",
    new Date().toISOString(),
  );
}

async function discard(projectId: string, proposalId: string) {
  const proposal = await ProposalRepository.getById(proposalId);
  if (!proposal) throw new AppError("NOT_FOUND", "Proposal not found");
  await requireArticle(projectId, proposal.articleId);
  await ProposalRepository.setStatus(
    proposalId,
    "discarded",
    new Date().toISOString(),
  );
}

export const ProposalService = { propose, listPending, apply, discard };
