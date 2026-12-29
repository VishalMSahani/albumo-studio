import Link from "next/link";
import { StartAlbum } from "@/features/collection/StartAlbum";
import type { Selection } from "@/features/collection/types";
export const metadata = { title: "Start your album" };
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  if (typeof query.album === "string" && /^[a-f0-9-]{36}$/i.test(query.album))
    return <StartAlbum projectId={query.album} />;
  let selection: Selection | null = null;
  try {
    if (
      typeof query.product !== "string" ||
      query.product.length > 100 ||
      typeof query.choices !== "string" ||
      query.choices.length > 4000
    )
      throw new Error();
    const choices = JSON.parse(query.choices);
    if (
      !choices ||
      Array.isArray(choices) ||
      typeof choices !== "object" ||
      Object.values(choices).some((value) => typeof value !== "string")
    )
      throw new Error();
    const quantity = Number(query.quantity || "1");
    if (
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > 99 ||
      (query.text &&
        (typeof query.text !== "string" || query.text.length > 300))
    )
      throw new Error();
    selection = {
      productId: query.product,
      choices,
      quantity,
      personalText: typeof query.text === "string" ? query.text : "",
    };
  } catch {
    /* Server validates catalogue choices before creation. */
  }
  return (
    <div className="w-full">
      {selection ? (
        <StartAlbum selection={selection} />
      ) : (
        <div className="project-message">
          <h1>Choose your album first.</h1>
          <p>
            Open a product on Albumo, select its size, cover, paper and pages,
            then choose Design Now.
          </p>
          <Link href="/">My albums</Link>
        </div>
      )}
    </div>
  );
}
