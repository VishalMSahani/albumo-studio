import { StudioShell } from "@/components/StudioShell";
import { SessionProvider } from "@/features/session/SessionProvider";

export default function CustomerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <SessionProvider serverRendering>
      <StudioShell>{children}</StudioShell>
    </SessionProvider>
  );
}
