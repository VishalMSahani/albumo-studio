const steps = ["Selection", "Album details", "Design", "Preview"] as const;
export function BusinessAlbumSteps({
  current,
}: {
  current: "Album details" | "Design" | "Preview";
}) {
  const active = steps.indexOf(current);
  return (
    <nav className="business-album-steps" aria-label="Business album progress">
      <ol>
        {steps.map((step, index) => (
          <li
            key={step}
            aria-current={index === active ? "step" : undefined}
            data-complete={index < active || undefined}
          >
            <span aria-hidden="true">{index < active ? "✓" : index + 1}</span>
            <span>{step}</span>
          </li>
        ))}
      </ol>
    </nav>
  );
}
