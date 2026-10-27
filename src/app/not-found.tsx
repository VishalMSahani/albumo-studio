import Link from "next/link";
import { ui } from "@/lib/ui";
export default function NotFound() {
  return (
    <div className="page-content py-24">
      <p className="eyebrow">A LITTLE OFF THE PAGE</p>
      <h1 className="text-4xl tracking-tight">This page isn’t here.</h1>
      <p className="mt-4 mb-8 text-muted">Let’s head back to your Studio.</p>
      <Link href="/" className={ui.button}>
        Back to Studio
      </Link>
    </div>
  );
}
