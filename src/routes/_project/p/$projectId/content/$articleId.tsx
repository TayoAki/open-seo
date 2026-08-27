import { createFileRoute } from "@tanstack/react-router";
import { ArticleEditor } from "@/client/features/content/ArticleEditor";

export const Route = createFileRoute(
  "/_project/p/$projectId/content/$articleId",
)({
  component: ArticleEditorRoute,
});

function ArticleEditorRoute() {
  const { projectId, articleId } = Route.useParams();
  return <ArticleEditor projectId={projectId} articleId={articleId} />;
}
