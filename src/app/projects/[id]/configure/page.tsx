import { ConfigureAlbum } from "@/features/collection/ConfigureAlbum";
export const metadata = { title: "Choose album format" };
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <div className="page-content">
      <ConfigureAlbum id={id} />
    </div>
  );
}
