import { RiLoader4Line } from "@remixicon/react";

export function StudioLoader({
  label = "Opening Albumo Studio",
}: {
  label?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-64 flex-col items-center justify-center gap-5 px-6 text-center text-text-secondary"
      data-studio-loader
    >
      <span className="relative flex size-16 items-center justify-center rounded-3xl bg-accent-50 text-accent-600">
        <RiLoader4Line
          aria-hidden
          className="size-8 motion-safe:animate-spin"
        />
      </span>
      <p className="text-body-medium">{label}</p>
    </div>
  );
}
