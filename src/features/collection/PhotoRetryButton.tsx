"use client";

import { useState } from "react";
import { Button } from "@/components/base/buttons/button";
import { errorMessage } from "@/lib/api-client";

export function PhotoRetryButton({ retry }: { retry: () => Promise<void> }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  return (
    <div className="grid gap-1">
      <Button
        color="secondary"
        className="min-h-8! px-2! py-1! text-caption-1-medium!"
        isLoading={pending}
        onPress={async () => {
          if (pending) return;
          setPending(true);
          setError("");
          try {
            await retry();
          } catch (failure) {
            setError(errorMessage(failure));
          } finally {
            setPending(false);
          }
        }}
      >
        Retry photo
      </Button>
      {error && (
        <p
          role="alert"
          className="text-caption-1-regular text-text-error-primary"
        >
          {error}
        </p>
      )}
    </div>
  );
}
