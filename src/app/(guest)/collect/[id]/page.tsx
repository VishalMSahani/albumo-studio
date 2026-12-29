import { notFound } from "next/navigation";
import { GuestCollection } from "@/features/collection/GuestCollection";
export const metadata = {
  title: "Add your moments",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!/^[a-f0-9-]{36}$/i.test(id)) notFound();
  return <GuestCollection id={id} />;
}
