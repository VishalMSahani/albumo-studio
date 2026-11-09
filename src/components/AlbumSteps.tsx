import { RiCheckLine } from "@remixicon/react";

const steps = ["Details", "Photos", "Design", "Preview", "Cart"] as const;

export function AlbumSteps({ current }: { current: (typeof steps)[number] }) {
  const active = steps.indexOf(current);
  return (
    <nav className="studio-stepper" aria-label="Album progress">
      <ol className="album-steps">
        {steps.map((step, index) => (
          <li
            key={step}
            aria-current={step === current ? "step" : undefined}
            data-complete={index < active || undefined}
          >
            <span aria-hidden="true">
              {index < active ? <RiCheckLine /> : index + 1}
            </span>
            <span className="studio-step-label">{step}</span>
          </li>
        ))}
      </ol>
      <p className="sr-only">
        Step {active + 1} of {steps.length}: {current}
      </p>
    </nav>
  );
}
