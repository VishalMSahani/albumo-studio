import { ProjectsDashboard } from "@/features/projects/ProjectsDashboard";
import type { ProjectList } from "@/features/projects/api";
import { studioServerRead } from "@/lib/studio-server";

export default async function StudioHome() {
  const initial = await studioServerRead<ProjectList>(
    "render-albums?archived=false&trash=false&limit=12",
  );
  return (
    <div className="page-content albums-home">
      <ProjectsDashboard initial={initial} />
    </div>
  );
}
