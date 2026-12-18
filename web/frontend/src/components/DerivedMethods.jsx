// Derived confidence under every calculation method, side by side. None is
// privileged: the engine computes all of them, and the spread between them says
// how much a figure depends on how premises are combined rather than on evidence.

export const METHOD_LABELS = {
  by_pattern: "By pattern",
  product: "Product",
  weakest_link: "Weakest link",
  noisy_or: "Noisy-OR",
};

const pct = (x) => `${Math.round((x ?? 0) * 100)}%`;

export function bandText(band) {
  if (!band) return "—";
  return band.spread < 0.005 ? pct(band.low) : `${pct(band.low)}–${pct(band.high)}`;
}

// True when the methods say something different from the stored value.
export function bandMoved(band, stored) {
  if (!band) return false;
  return band.spread >= 0.05 || Math.abs(band.low - (stored ?? 0)) >= 0.05;
}

export default function DerivedMethods({ band, stored, descriptions, onAdopt, compact }) {
  if (!band) return null;
  const rows = Object.entries(band.methods);
  return (
    <div style={{ display: "grid", gridTemplateColumns: onAdopt ? "1fr auto auto" : "1fr auto", gap: compact ? "2px 10px" : "4px 14px", alignItems: "center", fontSize: compact ? "12px" : "13px", color: "var(--text-2)" }}>
      {rows.map(([m, v]) => (
        <div key={m} style={{ display: "contents" }}>
          <span title={descriptions?.[m] || ""} style={{ cursor: descriptions?.[m] ? "help" : "default" }}>
            {METHOD_LABELS[m] || m}
          </span>
          <span style={{ textAlign: "right", color: Math.abs(v - (stored ?? v)) >= 0.05 ? "var(--yellow)" : "var(--text-2)" }}>{pct(v)}</span>
          {onAdopt && (
            Math.abs(v - (stored ?? v)) >= 0.005
              ? <button className="btn" style={{ padding: "1px 8px", fontSize: "11.5px" }}
                  title={`Set the stored confidence to ${pct(v)} (${METHOD_LABELS[m] || m})`}
                  onClick={() => onAdopt(m, v)}>Adopt</button>
              : <span />
          )}
        </div>
      ))}
      {band.spread >= 0.25 && (
        <div style={{ gridColumn: "1 / -1", marginTop: "4px", fontSize: "12px", color: "var(--yellow)", lineHeight: 1.45 }}>
          The methods disagree by {Math.round(band.spread * 100)} points: this depends more on how premises are combined than on the evidence.
        </div>
      )}
    </div>
  );
}
