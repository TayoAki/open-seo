import { Think } from "@cloudflare/think";
import type {
  ChatResponseResult,
  Session,
  StepContext,
  TurnConfig,
  TurnContext,
} from "@cloudflare/think";
import { db, withPgClient } from "@/db";
import { eq } from "drizzle-orm";
import { user } from "@/db/schema";
import { ArticleRepository } from "@/server/features/content/repositories/ArticleRepository";
import { ArticleAgentRepository } from "@/server/features/content/repositories/ArticleAgentRepository";
import { buildArticleAgentPrompt } from "@/server/features/content/articleAgentPrompt";
import { buildArticleDocumentTools } from "@/server/features/content/articleAgentTools";
import { ProjectContextService } from "@/server/features/project-context/services/ProjectContextService";
import { ProjectRepository } from "@/server/features/projects/repositories/ProjectRepository";
import { RevisionService } from "@/server/features/content/services/RevisionService";
import { buildSamMcpTools } from "@/server/features/sam/samChatTools";
import { buildSamSkillSource } from "@/server/features/sam/samSkills";
import { buildSamSystemPrompt } from "@/server/features/sam/samSystemPrompt";
import {
  openRouterCostUsd,
  staticAssistantModel,
} from "@/server/lib/chatAgent";
import { buildChatAgentModel } from "@/server/lib/openrouter";
import {
  getEnvValueSync,
  isHostedServerAuthMode,
} from "@/server/lib/runtime-env";
import {
  checkUsageCreditsDepleted,
  trackUsageCreditSpend,
} from "@/server/billing/subscription";
import { getPublicOrigin } from "@/server/mcp/public-origin";
import { MCP_SCOPE } from "@/lib/oauth-resource";
import type { ToolAuthContext } from "@/server/mcp/context";
import { docFromJson } from "@/shared/content/markdown";
import { docToJson } from "@/shared/content/serialize";

const PROJECT_CONTEXT_BLOCK = "project_context";
const PUBLIC_ORIGIN_KEY = "article-agent-public-origin";

type ArticleContext = {
  article: NonNullable<Awaited<ReturnType<typeof ArticleRepository.getById>>>;
  project: NonNullable<
    Awaited<ReturnType<typeof ProjectRepository.getProjectById>>
  >;
  userId: string;
  userEmail: string;
};

/**
 * Durable Object backing the article drafting agent. One DO per ARTICLE (the
 * instance name is the article id), so a document's working history is its own
 * and two articles being drafted at once cannot interleave.
 *
 * It deliberately shares SAM's foundation — `buildSamSystemPrompt`,
 * `buildSamSkillSource`, and the `project_context` block — so the drafting
 * voice and the memory discipline are identical to the chat agent's. What it
 * adds is a document: the article's own instructions, tools that read and
 * append to it, and a checkpoint before the first write of every turn.
 *
 * Authorization happens in the Worker (`onBeforeConnect`) before any connection
 * reaches here, so this DO trusts that its caller may act on `this.name`.
 */
export class ArticleAgent extends Think {
  // Same reasoning as SAM: the toolset is the MCP tools plus this agent's
  // document tools; Think's workspace bash tool is stubbed out of the bundle.
  override workspaceBash = false;

  private articleContext: ArticleContext | null = null;

  private turnCostUsd = 0;
  private turnMonthlyRemaining: number | null = null;
  private turnRunId: string | null = null;

  async fetch(request: Request): Promise<Response> {
    await this.ctx.storage.put(PUBLIC_ORIGIN_KEY, getPublicOrigin(request));
    return super.fetch(request);
  }

  getModel() {
    const apiKey = getEnvValueSync(this.env, "OPENROUTER_API_KEY");
    if (!apiKey) {
      throw new Error(
        "OPENROUTER_API_KEY is required for the article drafting agent",
      );
    }
    return buildChatAgentModel(
      apiKey,
      getEnvValueSync(this.env, "OPENROUTER_MODEL"),
    );
  }

  override getSkills() {
    return [buildSamSkillSource()];
  }

  configureSession(session: Session): Session {
    return session
      .withContext("soul", { provider: { get: () => this.buildSoulPrompt() } })
      .withContext(PROJECT_CONTEXT_BLOCK, {
        description:
          "This project's shared memory — sections, competitors, key pages and research log, the same records the user sees in the app. Change it with update_project_context.",
        provider: { get: () => this.renderProjectContext() },
      });
  }

  // The article row is re-read every turn rather than cached: the user edits
  // the same document between turns, and a stale word count or title would put
  // the agent to work on a document that no longer exists as it remembers it.
  private async loadContext(): Promise<ArticleContext | null> {
    const article = await ArticleRepository.getByIdUnscoped(this.name);
    if (!article) return null;
    const project = await ProjectRepository.getProjectById(article.projectId);
    if (!project) return null;

    const userId = this.articleContext?.userId ?? article.createdBy;
    const [row] = await db
      .select({ id: user.id, email: user.email })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1);

    this.articleContext = {
      article,
      project,
      // In self-hosted single-user mode the creator may not resolve to a row;
      // the agent still runs, it just has no email to meter against (and
      // metering only happens in hosted mode anyway).
      userId: row?.id ?? userId,
      userEmail: row?.email ?? "",
    };
    return this.articleContext;
  }

  private buildSoulPrompt(): Promise<string> {
    return withPgClient(async () => {
      const ctx = await this.loadContext();
      if (!ctx) {
        return "You are SAM, the SEO agent inside OpenSEO. This article no longer exists; tell the user to open another one.";
      }
      const keywords = await ArticleRepository.listTargetKeywords(
        ctx.article.id,
      );
      const context = await ProjectContextService.getProjectContext(
        ctx.project.id,
      );
      return [
        buildSamSystemPrompt(
          {
            projectId: ctx.project.id,
            projectName: ctx.project.name,
            domain: ctx.project.domain,
            locationCode: ctx.project.locationCode,
            languageCode: ctx.project.languageCode,
          },
          // Intake belongs to the chat agent. Interviewing someone about their
          // business when they asked for a draft would be the wrong job.
          { intakeMode: false },
        ),
        buildArticleAgentPrompt({
          title: ctx.article.title,
          type: ctx.article.type,
          targetKeywords: keywords.map((keyword) => keyword.keyword),
          wordCount: ctx.article.wordCount,
        }),
        context.missingSections.includes("writing_preferences")
          ? "The project has no writing preferences recorded. If the user comments on voice or wording while you draft, offer to save it with update_project_context so every future draft inherits it."
          : "",
      ]
        .filter(Boolean)
        .join("\n\n");
    });
  }

  private renderProjectContext(): Promise<string | null> {
    return withPgClient(async () => {
      const ctx = await this.loadContext();
      if (!ctx) return null;
      return ProjectContextService.renderProjectContextMarkdown(
        await ProjectContextService.getProjectContext(ctx.project.id),
      );
    });
  }

  private refusalTurn(text: string): TurnConfig {
    return { model: staticAssistantModel(text) };
  }

  async beforeTurn(_ctx: TurnContext): Promise<TurnConfig> {
    this.turnCostUsd = 0;
    this.turnMonthlyRemaining = null;
    this.turnRunId = null;

    return withPgClient(async (): Promise<TurnConfig> => {
      const ctx = await this.loadContext();
      if (!ctx) {
        return this.refusalTurn(
          "I couldn't find this article. It may have been deleted.",
        );
      }

      const { organizationId } = ctx.project;
      if (await isHostedServerAuthMode()) {
        const { depleted, monthlyRemaining } = await checkUsageCreditsDepleted({
          userId: ctx.userId,
          userEmail: ctx.userEmail,
          organizationId,
          projectId: ctx.project.id,
        });
        if (depleted) {
          return this.refusalTurn(
            "You're out of credits. Top up to keep drafting.",
          );
        }
        this.turnMonthlyRemaining = monthlyRemaining;
      }

      // Checkpoint BEFORE the agent can touch the document, so everything it
      // does this turn is one restore away from being undone — even if the run
      // fails halfway through a section.
      await RevisionService.checkpoint(
        ctx.article.id,
        docToJson(docFromJson(JSON.parse(ctx.article.docJson))),
        "agent",
        "Before drafting",
      );

      this.turnRunId = crypto.randomUUID();
      await ArticleAgentRepository.startRun({
        id: this.turnRunId,
        articleId: ctx.article.id,
        phase: "draft",
        status: "running",
        creditsEstimated: 0,
        creditsSpent: 0,
        model: getEnvValueSync(this.env, "OPENROUTER_MODEL") ?? null,
        createdAt: new Date().toISOString(),
      });

      const baseUrl =
        (await this.ctx.storage.get<string>(PUBLIC_ORIGIN_KEY)) ??
        "https://app.openseo.so";
      const authContext: ToolAuthContext = {
        userId: ctx.userId,
        userEmail: ctx.userEmail,
        organizationId,
        baseUrl,
        clientId: null,
        scopes: [MCP_SCOPE],
      };

      return {
        tools: {
          ...buildSamMcpTools(authContext, {
            id: ctx.project.id,
            domain: ctx.project.domain,
          }),
          ...buildArticleDocumentTools({
            projectId: ctx.project.id,
            articleId: ctx.article.id,
            siteHost: ctx.project.domain,
          }),
        },
        // Research plus a section-by-section draft is a long chain; the cap is
        // headroom, with cost bounded by per-step metering rather than by it.
        maxSteps: 48,
        maxOutputTokens: 8000,
      };
    });
  }

  onStepFinish(ctx: StepContext): void {
    this.turnCostUsd += openRouterCostUsd(ctx.providerMetadata);
  }

  async onChatResponse(result: ChatResponseResult): Promise<void> {
    await withPgClient(async () => {
      const ctx = await this.loadContext();
      if (!ctx) return;

      if (this.turnRunId) {
        await ArticleAgentRepository.finishRun(this.turnRunId, {
          status: result.status === "completed" ? "done" : "error",
          creditsSpent: Math.round(this.turnCostUsd * 100),
          completedAt: new Date().toISOString(),
        });
      }

      if (this.turnMonthlyRemaining !== null) {
        await trackUsageCreditSpend({
          customer: {
            userId: ctx.userId,
            userEmail: ctx.userEmail,
            organizationId: ctx.project.organizationId,
            projectId: ctx.project.id,
          },
          customerId: ctx.project.organizationId,
          creditFeature: "agent",
          costUsd: this.turnCostUsd,
          monthlyRemaining: this.turnMonthlyRemaining,
          properties: { provider: "openrouter", surface: "article_agent" },
        });
      }
    });

    if (result.status === "completed") {
      await withPgClient(() => this.session.refreshSystemPrompt()).catch(
        (error: unknown) => {
          console.error("[article-agent] context refresh failed", error);
        },
      );
    }
  }
}
