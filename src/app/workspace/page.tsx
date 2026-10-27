import type { Metadata } from "next";
import { WorkspacePreview } from "@/components/WorkspacePreview";

export const metadata: Metadata = { title: "Workspace preview" };
export default function WorkspacePage() {
  return <WorkspacePreview />;
}
