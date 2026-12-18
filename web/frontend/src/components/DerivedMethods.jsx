// Derived confidence under every calculation method, side by side, with the
// stored estimate (the generating model's, an agent's or the owner's) as a fifth
// row. None is privileged. The spread between the CALCULATIONS (band.computed)
// says how much a figure depends on how premises are combined rather than on
// evidence; the estimate is shown against them, never folded into that spread.

export const METHOD_LABELS = {
  by_pattern: "By pattern",
  product: "Product",
  weakest_link: "Weakest link",
  noisy_or: "Noisy-OR",
  estimate: "Stored estimate",
};

const pct = (x) => `${Math.round((x ?? 0) * 100)}%`;

// The range the calculations give (the estimate row is not part of it).
export function bandText(band) {
  if (!band) return "—";
  const b = band.computed || band;
  return b.spread < 0.005 ? pct(b.low) : `${pct(b.low)}–${pct(b.high)}`;
}

// True when the calculations say something different from the stored estimate.
export function bandMoved(band, stored) {
  if (!band) return false;
  const b = band.computed || band;
  return b.spread >= 0.05 || Math.abs(b.low - (stored ?? 0)) >= 0.05;
}

// estimate: {label, short_label} from the server's confidence_source.
export default function DerivedMethods({ band, stored, descriptions, onAdopt, compact, estimate }) {
  if (!band) return null;
  const rows = Object.entries(band.methods).filter(([m]) => m !== "estimate");
  const est = band.methods.estimate;
  const spread = (band.computed || band).spread;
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
      {est != null && (
        <div style={{ display: "contents" }}>
          <span title={(estimate?.label ? estimate.label + ". " : "") + (descriptions?.estimate || "")}
                style={{ cursor: "help", fontStyle: "italic", borderTop: "1px dashed var(--border)", paddingTop: "4px" }}>
            {estimate?.short_label || METHOD_LABELS.estimate} <span style={{ color: "var(--text-3)", fontSize: "11.5px" }}>· not calculated</span>
          </span>
          <span style={{ textAlign: "right", borderTop: "1px dashed var(--border)", paddingTop: "4px" }}>{pct(est)}</span>
          {onAdopt && <span style={{ borderTop: "1px dashed var(--border)" }} />}
        </div>
      )}
      {spread >= 0.25 && (
        <div style={{ gridColumn: "1 / -1", marginTop: "4px", fontSize: "12px", color: "var(--yellow)", lineHeight: 1.45 }}>
          The calculation methods disagree by {Math.round(spread * 100)} points: this depends more on how premises are combined than on the evidence.
        </div>
      )}
    </div>
  );
}
