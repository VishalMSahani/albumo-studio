import type { Configuration } from "./types";
export function ConfigurationSummary({
  value,
  expanded = false,
}: {
  value: Configuration;
  expanded?: boolean;
}) {
  return (
    <details className="configuration-summary" open={expanded || undefined}>
      <summary>
        Album details <span>{value.productName}</span>
      </summary>
      <dl>
        {value.options.map((option) => (
          <div key={option.kind + option.label}>
            <dt>{option.label}</dt>
            <dd>{option.value}</dd>
          </div>
        ))}
        {!value.options.some((option) => option.kind === "paper") && (
          <div>
            <dt>Paper</dt>
            <dd>To be confirmed before printing</dd>
          </div>
        )}
        <div>
          <dt>Copies</dt>
          <dd>{value.quantity}</dd>
        </div>
      </dl>
      <p>
        {value.minimumPhotos} photos minimum · {value.recommendedPhotos}{" "}
        recommended
      </p>
    </details>
  );
}
