import { useState, useEffect } from "react";
import * as api from "../api.js";

// Always-visible state of a corrigible system: which build is being read,
// what the nightly gate last said, how much of the library nobody has stood
// behind yet, and what this channel writes as (code revisions are on hover). If any of these is wrong, you
// should see it before you read anything else.

function Chip({ color, label, value, title, className }) {
  return (
    <span title={title} className={className} style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "12px", whiteSpace: "nowrap" }}>
      <span style={{ width: "6px", height: "6px", borderRadius: "50%", background: color, flexShrink: 0 }} />
      <span style={{ color: "var(--text-3)" }}>{label}</span>
      <span style={{ color: "var(--text-2)" }}>{value}</span>
    </span>
  );
}

export default function StatusStrip({ refreshKey, onGoto }) {
  const [s, setS] = useState(null);
  useEffect(() => { api.libraryStatus().then(setS).catch(() => setS({ available: false })); }, [refreshKey]);
  if (!s) return null;
  if (!s.available) return <Chip color="var(--red)" label="library" value="unavailable" title={s.reason || ""} />;
  const c = s.counts || {};
  const g = s.last_gate;
  const gateColor = !g ? "var(--text-3)" : g.ok ? "var(--green)" : "var(--red)";
  const gateText = !g ? "never run" : g.ok ? "passed" : "failed";
  return (
    <div style={{ display: "flex", gap: "16px", alignItems: "center" }}>
      {/* phones drop the routine chips; a build other than main still shows */}
      <Chip className={s.branch === "main" ? "wide-only" : undefined} color={s.branch === "main" ? "var(--green)" : "var(--purple)"} label="build" value={s.branch} title={`${s.db}\nlibrary ${s.library_code} · workbench ${s.workbench_code}`} />
      <Chip color={gateColor} label="gate" value={gateText} title={g ? `${(g.recorded_at || "").slice(0, 10)} · anchors failed: ${g.anchors_failed ?? 0}` : "run: make check"} />
      <span onClick={() => onGoto && onGoto("believe", "unreviewed")} style={{ cursor: "pointer" }}>
        <Chip color={c.unreviewed > 0 ? "var(--yellow)" : "var(--green)"} label="unreviewed" value={`${c.unreviewed ?? 0} / ${c.beliefs ?? 0}`} title="beliefs no person has stood behind — capped at NOTE" />
      </span>
      <Chip className="wide-only" color="var(--text-3b)" label="writes as" value={s.writes_as} title="the channel this app writes to the library as" />
    </div>
  );
}
