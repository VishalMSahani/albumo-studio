"use client";
import { Button } from "@/components/base/buttons/button";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <div className="page-content py-24">
      <h1 className="text-3xl">We couldn’t open this page.</h1>
      <p className="mt-4 mb-8 text-muted">Try loading the Studio again.</p>
      <Button onPress={reset}>Try again</Button>
    </div>
  );
}
