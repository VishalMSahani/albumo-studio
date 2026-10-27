import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ProjectDetails } from "@/features/projects/ProjectDetails";
export const metadata: Metadata = { title: "Your album" };
export default async function ProjectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
  )
    notFound();
  return (
    <div className="page-content project-page">
      <Link href="/" className="text-link">
        ← My albums
      </Link>
      <div className="project-heading">
        <h1>Your album</h1>
      </div>
      <ProjectDetails id={id} />
    </div>
  );
}
