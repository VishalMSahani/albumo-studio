import type { Metadata } from "next";
import { GalleryList } from "@/features/galleries/GalleryList";
export const metadata: Metadata = { title: "Galleries | Albumo Studio" };
export default function GalleriesPage() {
  return <GalleryList />;
}
