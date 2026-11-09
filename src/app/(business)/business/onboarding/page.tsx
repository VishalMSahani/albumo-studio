import type { Metadata } from "next";
import { PhotographerWorkspace } from "@/features/business/PhotographerWorkspace";

export const metadata: Metadata = { title: "Business setup" };

export default function BusinessOnboardingPage() {
  return <PhotographerWorkspace mode="setup" />;
}
