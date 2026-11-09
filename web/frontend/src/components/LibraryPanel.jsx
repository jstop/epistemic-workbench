import { useState, useEffect } from "react";
import * as api from "../api.js";

// The Library lens: what do I believe, and where did it come from. Read-only
// here (confirm / rephrase / retire stay in the library's review page, which
// writes under the owner's channel). Trace joins beliefs, interpretations,
// workspaces and runs by content hash or text.

const mono = "'JetBrains Mono', monospace";
export const STANCE = { RELY: "#74c391", NOTE: "#d8b363", SUSPECT: "#d99a66", CONTESTED: "#e27f7f", HYPOTHESIS: "#80a8dc" };
const label = { fontSize: "11px", color: "#75757f", letterSpacing: "0.04em", textTransform: "uppercase" };
const box = { background: "#18181b", border: "1px solid #27272c", borderRadius: "4px", padding: "10px" };
const input = { width: "100%", background: "#111113", border: "1px solid #27272c", borderRadius: "3px", color: "#e4e4e7", padding: "8px 10px", fontSize: "13px", fontFamily: mono, outline: "none", boxSizing: "border-box" };

export function Stance({ s }) {
  return <span style={{ color: STANCE[s] || "#a1a1aa", fontSize: "11px", letterSpacing: "0.04em", flexShrink: 0 }}>{s}</span>;
}

export function BeliefRow({ b, onOpen }) {
  return (
    <div onClick={() => onOpen(b.id)} style={{ padding: "9px 12px", cursor: "pointer", fontSize: "11.5px", borderLeft: `3px solid ${STANCE[b.stance] || "#75757f"}`, borderBottom: "1px solid #1f1f23" }}>
      <div style={{ display: "flex", gap: "10px", alignItems: "baseline" }}>
        <Stance s={b.stance} />
        <span style={{ color: "#e4e4e7", lineHeight: 1.5 }}>{b.claim}</span>
        {b.exact === true && <span style={{ color: "#e58a5c", fontSize: "11px", marginLeft: "auto", flexShrink: 0 }}>exact hash</span>}
      </div>
      <div style={{ color: "#75757f", fontSize: "9.5px", marginTop: "3px" }}>{b.id} · {b.method} · {b.freshness}{b.unsupported ? " · unsupported" : ""}{b.stood_behind_by ? ` · stood behind by ${b.stood_behind_by}` : <span style={{ color: "#d8b363" }}> · unreviewed</span>}</div>
    </div>
  );
}

export function BeliefDetail({ id, onClose, onSelectWorkspace }) {
  const [b, setB] = useState(null);
  const [err, setErr] = useState(null);
  useEffect(() => { setB(null); setErr(null); api.getBelief(id).then(setB).catch((e) => setErr(e.message)); }, [id]);
  if (err) return <div style={{ color: "#e27f7f", fontSize: "12px" }}>{err}</div>;
  if (!b) return <div style={{ color: "#75757f", fontSize: "12px" }}>Loading…</div>;
  const a = b.authorship || {};
  return (
    <div style={{ ...box, borderLeft: `3px solid ${STANCE[b.stance] || "#75757f"}`, display: "flex", flexDirection: "column", gap: "10px" }}>
      <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
        <Stance s={b.stance} />
        <span style={{ ...label }}>{b.method} · {b.volatility} · {b.freshness}{b.verified_at ? ` · verified ${b.verified_at}` : ""}{b.contested ? " · contested" : ""}{b.retired ? " · retired" : ""}</span>
        <button onClick={onClose} style={{ marginLeft: "auto", background: "transparent", border: "1px solid #34343b", color: "#a1a1aa", borderRadius: "3px", padding: "3px 8px", fontSize: "11px", cursor: "pointer", fontFamily: mono }}>CLOSE</button>
      </div>
      <div style={{ fontSize: "14px", color: "#e4e4e7", lineHeight: 1.5 }}>{b.claim}</div>
      <div style={{ fontSize: "11px", color: "#75757f", fontFamily: mono, wordBreak: "break-all" }}>{b.id} · {b.cluster} · hash {b.claim_hash.slice(0, 16)}…</div>
      <div style={{ fontSize: "12px", color: "#a1a1aa", lineHeight: 1.5 }}>
        <span style={label}>Whose word · </span>composed by <span style={{ color: "#d4d4d8" }}>{a.composed_by}</span>{a.corrected ? " (attribution corrected)" : ""}; {a.stood_behind_by ? <span style={{ color: "#74c391" }}>stood behind by {a.stood_behind_by}</span> : <span style={{ color: "#d8b363" }}>not yet stood behind by the owner — a draft in the owner's record</span>}
        {b.guidance && <div style={{ color: "#80808a", marginTop: "2px" }}>guidance: {b.guidance}</div>}
      </div>
      {b.anchor && <div style={{ fontSize: "11px", color: "#80808a", fontFamily: mono, wordBreak: "break-all" }}><span style={label}>Anchor · </span>{b.anchor}</div>}
      <div>
        <div style={{ ...label, marginBottom: "4px" }}>Evidence ({b.evidence.length})</div>
        {b.evidence.length === 0 && <div style={{ fontSize: "12px", color: "#d8b363" }}>No evidence. This belief is unsupported.</div>}
        {b.evidence.map((e) => (
          <div key={e.evidence_id} style={{ padding: "5px 8px", background: "#111113", borderRadius: "3px", marginBottom: "4px", fontSize: "12px", borderLeft: `3px solid ${e.content_available ? "#74c391" : "#e27f7f"}` }}>
            <div style={{ color: "#cacad1", wordBreak: "break-all" }}>{e.uri || e.evidence_id} <span style={{ color: "#75757f" }}>· {e.kind || e.media_type} · {(e.recorded_at || "").slice(0, 10)}{e.content_available ? "" : " · content missing"}</span></div>
            {e.spans.map((q, i) => <div key={i} style={{ color: "#94949d", fontStyle: "italic", marginTop: "2px", paddingLeft: "8px", borderLeft: "2px solid #34343b" }}>“{q}”</div>)}
            {e.uri && e.uri.startsWith("epist-workspace://") && (
              <button onClick={() => onSelectWorkspace(e.uri.replace("epist-workspace://", "").split("@")[0])} style={{ marginTop: "4px", background: "transparent", border: "1px solid #34343b", color: "#e58a5c", borderRadius: "3px", padding: "2px 6px", fontSize: "11px", cursor: "pointer", fontFamily: mono }}>OPEN WORKSPACE</button>
            )}
          </div>
        ))}
      </div>
      {b.claim_history.length > 1 && (
        <div>
          <div style={{ ...label, marginBottom: "4px" }}>Claim history ({b.claim_history.length})</div>
          {b.claim_history.map((h, i) => (
            <div key={i} style={{ fontSize: "12px", color: "#a1a1aa", padding: "3px 0", borderBottom: "1px solid #1f1f23" }}>
              <span style={{ color: "#5b5b64" }}>{(h.at || "").slice(0, 10)} · {h.origin} · {h.actor}</span> {h.claim}{h.note ? <span style={{ color: "#75757f" }}> — {h.note}</span> : null}
            </div>
          ))}
        </div>
      )}
      {(b.runs.length > 0 || b.interpretations.length > 0) && (
        <div style={{ fontSize: "12px", color: "#a1a1aa" }}>
          {b.runs.map((r) => <div key={r.run_id}><span style={label}>run · </span>{r.kind} · {r.interpreter} · {(r.recorded_at || "").slice(0, 10)}</div>)}
          {b.interpretations.map((i) => <div key={i.id}><span style={label}>interpretation · </span>{i.kind} · {i.statement}</div>)}
        </div>
      )}
      <div style={{ fontSize: "11px", color: "#5b5b64" }}>
        {b.events.length} events · Confirm / Rephrase / Retire happen in the library's review page, under your own channel.
      </div>
    </div>
  );
}

export default function LibraryPanel({ onSelectWorkspace, refreshKey }) {
  const [status, setStatus] = useState(null);
  const [q, setQ] = useState("");
  const [mode, setMode] = useState("beliefs"); // beliefs | trace
  const [results, setResults] = useState([]);
  const [trace, setTrace] = useState(null);
  const [open, setOpen] = useState(null);

  useEffect(() => { api.libraryStatus().then(setStatus).catch(() => setStatus({ available: false })); }, [refreshKey]);

  useEffect(() => {
    if (!status?.available) return;
    const t = setTimeout(() => {
      if (mode === "beliefs") api.searchBeliefs(q.trim()).then(setResults).catch(() => setResults([]));
      else if (q.trim().length >= 3) api.traceClaim(q.trim()).then(setTrace).catch(() => setTrace(null));
      else setTrace(null);
    }, 250);
    return () => clearTimeout(t);
  }, [q, mode, status]);

  if (!status) return null;
  if (!status.available) return <div style={{ color: "#e27f7f", fontSize: "12px" }}>Living library unavailable: {status.reason}</div>;
  const c = status.counts || {};

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "12px", maxWidth: "820px" }}>
      <div style={{ display: "flex", gap: "12px", alignItems: "baseline", fontSize: "12px", color: "#75757f" }}>
        <span style={label}>Living library</span>
        <span>branch <span style={{ color: status.branch === "main" ? "#74c391" : "#a597e2" }}>{status.branch}</span></span>
        <span>{c.beliefs} beliefs · {c.evidence} evidence · {c.interpretations} interpretations · {c.runs} runs</span>
        <span style={{ marginLeft: "auto", fontFamily: mono }}>lib {status.library_code} · wb {status.workbench_code}</span>
      </div>
      <div style={{ display: "flex", gap: "4px" }}>
        {["beliefs", "trace"].map((m) => (
          <button key={m} onClick={() => { setMode(m); setOpen(null); }} style={{
            background: mode === m ? "#e58a5c22" : "#18181b", border: `1px solid ${mode === m ? "#e58a5c" : "#27272c"}`,
            color: mode === m ? "#e58a5c" : "#80808a", padding: "6px 14px", borderRadius: "3px", fontSize: "12px",
            cursor: "pointer", fontFamily: mono, textTransform: "uppercase", letterSpacing: "0.04em",
          }}>{m === "beliefs" ? "What do I believe" : "Where did this come from"}</button>
        ))}
      </div>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={mode === "beliefs" ? "Search beliefs by claim or id… (empty = all, by stance)" : "Paste a claim or a phrase to trace it across beliefs, interpretations, workspaces and runs"} style={input} />
      {open && <BeliefDetail id={open} onClose={() => setOpen(null)} onSelectWorkspace={onSelectWorkspace} />}
      {mode === "beliefs" && !open && (
        <div style={{ ...box, padding: 0, maxHeight: "60vh", overflow: "auto" }}>
          {results.map((b) => <BeliefRow key={b.id} b={b} onOpen={setOpen} />)}
          {results.length === 0 && <div style={{ padding: "10px", fontSize: "12px", color: "#5b5b64", fontStyle: "italic" }}>No beliefs match.</div>}
        </div>
      )}
      {mode === "trace" && trace && (
        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          <div style={{ fontSize: "11px", color: "#75757f", fontFamily: mono }}>hash {trace.claim_hash}</div>
          <div style={box}>
            <div style={{ ...label, marginBottom: "6px" }}>Beliefs ({trace.beliefs.length})</div>
            {trace.beliefs.map((b) => <BeliefRow key={b.id} b={b} onOpen={setOpen} />)}
            {trace.beliefs.length === 0 && <div style={{ fontSize: "12px", color: "#5b5b64", fontStyle: "italic" }}>none</div>}
          </div>
          <div style={box}>
            <div style={{ ...label, marginBottom: "6px" }}>Interpretations ({trace.interpretations.length}) — derived, not beliefs</div>
            {trace.interpretations.map((i) => (
              <div key={i.id} style={{ fontSize: "12px", padding: "5px 8px", borderLeft: `3px dashed ${i.exact ? "#e58a5c" : "#75757f"}`, borderBottom: "1px solid #1f1f23" }}>
                <span style={{ color: "#a597e2", fontSize: "11px", marginRight: "6px" }}>{i.kind}</span><span style={{ color: "#cacad1" }}>{i.statement}</span>
                <div style={{ color: "#75757f", fontSize: "11px" }}>{i.interpreter}{i.run_id ? ` · run ${i.run_id.slice(4, 12)}` : ""}{i.grounding.length ? ` · grounded in ${i.grounding.length} span${i.grounding.length === 1 ? "" : "s"}` : " · ungrounded"}</div>
              </div>
            ))}
            {trace.interpretations.length === 0 && <div style={{ fontSize: "12px", color: "#5b5b64", fontStyle: "italic" }}>none</div>}
          </div>
          <div style={box}>
            <div style={{ ...label, marginBottom: "6px" }}>Workspaces ({trace.workspaces.length})</div>
            {trace.workspaces.map((w, k) => (
              <div key={k} onClick={() => onSelectWorkspace(w.workspace)} style={{ fontSize: "12px", padding: "5px 8px", cursor: "pointer", borderLeft: `3px solid ${w.exact ? "#e58a5c" : "#75757f"}`, borderBottom: "1px solid #1f1f23" }}>
                <span style={{ color: "#e58a5c", marginRight: "6px" }}>{w.workspace}</span><span style={{ color: "#cacad1" }}>{w.text}</span>
                <span style={{ color: "#75757f", fontSize: "11px" }}> · {w.node_type}{w.is_root ? " (thesis)" : ""}{w.status ? ` · ${w.status}` : ""}</span>
              </div>
            ))}
            {trace.workspaces.length === 0 && <div style={{ fontSize: "12px", color: "#5b5b64", fontStyle: "italic" }}>none</div>}
          </div>
          {trace.runs.length > 0 && (
            <div style={box}>
              <div style={{ ...label, marginBottom: "6px" }}>Runs that produced these ({trace.runs.length})</div>
              {trace.runs.map((r) => <div key={r.run_id} style={{ fontSize: "12px", color: "#a1a1aa" }}>{(r.recorded_at || "").slice(0, 10)} · {r.kind} · {r.interpreter} · {r.actor}</div>)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
