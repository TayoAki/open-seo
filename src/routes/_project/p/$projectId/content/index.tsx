import { createFileRoute } from "@tanstack/react-router";
import { ContentListPage } from "@/client/features/content/ContentListPage";

export const Route = createFileRoute("/_project/p/$projectId/content/")({
  component: ContentIndexRoute,
});

function ContentIndexRoute() {
  const { projectId } = Route.useParams();
  return <ContentListPage projectId={projectId} />;
}
