const steps = ["Photos", "Design", "Preview", "Cart"] as const;

export function AlbumSteps({ current }: { current: (typeof steps)[number] }) {
  return (
    <ol className="album-steps" aria-label="Album progress">
      {steps.map((step, index) => (
        <li
          key={step}
          aria-current={step === current ? "step" : undefined}
          data-complete={index < steps.indexOf(current) || undefined}
        >
          <span aria-hidden="true">{index + 1}</span>
          {step}
        </li>
      ))}
    </ol>
  );
}
