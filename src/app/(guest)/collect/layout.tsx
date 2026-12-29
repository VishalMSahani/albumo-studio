export default function CollectionLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <main
      id="main"
      className="flex min-h-dvh items-center justify-center bg-background-secondary-default px-4 py-8 text-text-primary"
    >
      {children}
    </main>
  );
}
