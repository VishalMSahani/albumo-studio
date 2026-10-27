import type { StudioProject } from "./api";
import { storefrontUrl } from "@/lib/config";
export function albumAction(project: StudioProject) {
  if (project.trashedAt || project.archivedAt)
    return {
      label: "Album details",
      href: `/projects/${project.id}`,
      external: false,
    };
  if (project.inCart)
    return { label: "View cart", href: storefrontUrl("/cart"), external: true };
  if (project.order && project.order.status !== "CANCELLED")
    return {
      label:
        project.order.status === "PENDING_PAYMENT"
          ? "Complete payment"
          : "View order",
      href: storefrontUrl(`/orders/${project.order.id}`),
      external: true,
    };
  return designAction(project);
}
export function designAction(project: StudioProject) {
  const base = `/projects/${project.id}`;
  if (!project.configuration || project.designState === "SETUP")
    return {
      label: "Choose album format",
      href: `${base}/configure`,
      external: false,
    };
  if (project.designState === "PHOTOS")
    return {
      label: "Add photos",
      href: `${base}/photos?auto=1`,
      external: false,
    };
  return {
    label: project.designState === "READY" ? "Review album" : "Continue design",
    href: `${base}/edit${project.designState === "READY" ? "?preview=1" : ""}`,
    external: false,
  };
}
export function albumStatus(project: StudioProject) {
  if (project.trashedAt) return "In Trash";
  if (project.archivedAt) return "Archived";
  if (project.inCart) return "Added to cart";
  if (project.order)
    return project.order.status === "PENDING_PAYMENT"
      ? "Awaiting payment"
      : project.order.status === "CANCELLED"
        ? "Order cancelled"
        : "Ordered";
  return project.designState === "READY" ? "Ready to review" : "Draft";
}
