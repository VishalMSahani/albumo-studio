import type { Metadata } from "next";
import { PhotographerWorkspace } from "@/features/business/PhotographerWorkspace";

export const metadata: Metadata = { title: "Business profile" };

export default function BusinessProfilePage() {
  return <PhotographerWorkspace mode="settings" />;
}
