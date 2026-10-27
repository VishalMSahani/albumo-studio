import type { Metadata } from "next";
import Link from "next/link";
import { NewProject } from "@/features/projects/NewProject";
export const metadata: Metadata = { title: "Start an album" };
export default function NewAlbumPage() {
  return (
    <div className="page-content project-page">
      <Link href="/" className="text-link">
        ← My albums
      </Link>
      <div className="project-heading">
        <h1>New album</h1>
      </div>
      <NewProject />
    </div>
  );
}
