import { useState, useEffect, useCallback, useRef } from "react";
import * as api from "../api.js";

// F2 (provenance) + F5 (ingestion). Two questions this panel answers:
//   1. Which evidence is merely asserted, and can I ground it in a real source?
//   2. What argumentation does a document contain — proposed, then curated,
//      never auto-committed.

const mono = "'JetBrains Mono', monospace";
const label = { fontSize: "11px", color: "#75757f", letterSpacing: "0.04em", textTransform: "uppercase" };
const box = { background: "#18181b", border: "1px solid #27272c", borderRadius: "4px", padding: "10px" };
const input = {
  width: "100%", background: "#111113", border: "1px solid #27272c", borderRadius: "3px",
  color: "#e4e4e7", padding: "7px 9px", fontSize: "13px", fontFamily: mono,
  outline: "none", boxSizing: "border-box",
};
const btn = (extra = {}) => ({
  background: "transparent", border: "1px solid #34343b", color: "#a1a1aa", borderRadius: "3px",
  padding: "5px 9px", fontSize: "11px", cursor: "pointer", fontFamily: mono,
  letterSpacing: "0.04em", textTransform: "uppercase", ...extra,
});
const ROLE_COLORS = { claim: "#80a8dc", thesis: "#e58a5c", objection: "#e27f7f", concession: "#d99a66", evidence: "#74c391", argument: "#a597e2" };

// ── Unsourced evidence ──────────────────────────────────────────────

function UnsourcedSection({ workspace, onSelectNode, onUpdated, refreshKey }) {
  const [data, setData] = useState(null);
  const [attaching, setAttaching] = useState(null); // evidence id
  const [url, setUrl] = useState("");
  const [quote, setQuote] = useState("");
  const [msg, setMsg] = useState(null);

  const load = useCallback(() => {
    if (!workspace) return;
    api.getUnsourced(workspace).then(setData).catch(() => setData(null));
  }, [workspace]);

  useEffect(() => { load(); }, [load, refreshKey]);

  const submit = async () => {
    setMsg(null);
    try {
      const r = await api.attachSource(workspace, { node_id: attaching, url, quote });
      if (r.ok) { setAttaching(null); setUrl(""); setQuote(""); load(); onUpdated(); }
      else setMsg(`Still asserted — ${r.reason}`);
    } catch (err) { setMsg(err.message); }
  };

  if (!data) return null;
  const { rows, counts } = data;
  return (
    <div style={box}>
      <div style={{ display: "flex", alignItems: "center", marginBottom: "8px" }}>
        <span style={label}>Evidence provenance</span>
        <span style={{ marginLeft: "auto", fontSize: "12px" }}>
          <span style={{ color: "#74c391" }}>{counts.recorded} recorded</span>
          <span style={{ color: "#34343b" }}> · </span>
          <span style={{ color: counts.asserted > 0 ? "#d8b363" : "#75757f" }}>{counts.asserted} asserted</span>
        </span>
      </div>
      {rows.length === 0 ? (
        <div style={{ fontSize: "12px", color: "#74c391" }}>
          {counts.total === 0 ? "No evidence nodes yet." : "Every evidence node is grounded in a recorded source."}
        </div>
      ) : (
        <>
          <div style={{ fontSize: "11px", color: "#94949d", marginBottom: "8px", lineHeight: 1.5 }}>
            These evidence nodes carry a source string but no recorded source. Generated graphs invent authoritative-looking citations; nothing here is verified until a real source is attached.
          </div>
          {rows.map((r) => (
            <div key={r.id} style={{ padding: "6px 8px", background: "#111113", borderRadius: "3px", borderLeft: "3px solid #d8b363", marginBottom: "4px", fontSize: "12px" }}>
              <div onClick={() => onSelectNode(r.id)} style={{ color: "#d4d4d8", cursor: "pointer" }}>{r.title}</div>
              <div style={{ color: "#75757f", fontSize: "11px", marginTop: "2px", wordBreak: "break-all" }}>claimed: {r.source || "(none)"}</div>
              {attaching === r.id ? (
                <div style={{ display: "flex", flexDirection: "column", gap: "4px", marginTop: "6px" }}>
                  <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Real source URL" style={input} />
                  <input value={quote} onChange={(e) => setQuote(e.target.value)} placeholder="Supporting quote (optional)" style={input} />
                  {msg && <div style={{ fontSize: "11px", color: "#e27f7f" }}>{msg}</div>}
                  <div style={{ display: "flex", gap: "4px" }}>
                    <button onClick={submit} disabled={!url} style={btn({ background: "#74c39122", borderColor: "#74c391", color: "#74c391" })}>Record</button>
                    <button onClick={() => { setAttaching(null); setMsg(null); }} style={btn()}>Cancel</button>
                  </div>
                </div>
              ) : (
                <button onClick={() => { setAttaching(r.id); setUrl(""); setQuote(""); }} style={btn({ marginTop: "6px" })}>+ Attach source</button>
              )}
            </div>
          ))}
        </>
      )}
    </div>
  );
}

// ── Ingestion ───────────────────────────────────────────────────────

function IngestSection({ workspace, onProposalCreated }) {
  const [text, setText] = useState("");
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [job, setJob] = useState(null); // {job_id, status, error, result}
  const timer = useRef(null);

  useEffect(() => () => clearInterval(timer.current), []);

  const start = async () => {
    if (!text.trim() && !url.trim()) return;
    try {
      const r = await api.ingest(workspace, { source_text: text, url, title });
      setJob({ job_id: r.job_id, status: "running" });
      timer.current = setInterval(async () => {
        try {
          const j = await api.getJob(r.job_id);
          setJob(j);
          if (j.status !== "running") {
            clearInterval(timer.current);
            if (j.status === "completed") { setText(""); setUrl(""); setTitle(""); onProposalCreated(); }
          }
        } catch { /* keep polling */ }
      }, 3000);
    } catch (err) { alert(err.message); }
  };

  const running = job?.status === "running";
  return (
    <div style={box}>
      <div style={{ ...label, marginBottom: "8px" }}>Ingest a document</div>
      <div style={{ fontSize: "11px", color: "#94949d", marginBottom: "8px", lineHeight: 1.5 }}>
        The source is snapshotted into the living library and an LLM proposes the claims, arguments and objections it contains, each tied to a verbatim span. Nothing enters the live graph until you commit the nodes you accept below. Extraction takes a minute or two.
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title (optional)" style={input} disabled={running} />
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Source URL (stored as provenance; paste the text below)" style={input} disabled={running} />
        <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste the document or transcript text…" rows={7} disabled={running}
          style={{ ...input, resize: "vertical" }} />
        <button onClick={start} disabled={running || (!text.trim() && !url.trim())} style={{
          background: running || (!text.trim() && !url.trim()) ? "#27272c" : "#e58a5c",
          color: running || (!text.trim() && !url.trim()) ? "#75757f" : "#111113",
          border: "none", borderRadius: "3px", padding: "9px", fontSize: "12px",
          cursor: running ? "default" : "pointer", fontFamily: mono, fontWeight: 600, letterSpacing: "0.04em",
        }}>
          {running ? "⟳ EXTRACTING…" : "PROPOSE ARGUMENTATION"}
        </button>
        {job && job.status === "failed" && <div style={{ fontSize: "12px", color: "#e27f7f" }}>Failed: {job.error}</div>}
        {job && job.status === "completed" && (
          <div style={{ fontSize: "12px", color: "#74c391" }}>
            Proposal {job.result?.proposal_id} created: {job.result?.counts?.nodes} nodes, {job.result?.counts?.edges} edges (library evidence {job.result?.source_id}).
          </div>
        )}
      </div>
    </div>
  );
}

// ── Proposals ───────────────────────────────────────────────────────

function ProposalReview({ workspace, proposalId, onCommitted, onClose }) {
  const [pr, setPr] = useState(null);
  const [accepted, setAccepted] = useState(new Set());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    api.getProposal(workspace, proposalId).then((p) => {
      setPr(p);
      setAccepted(new Set(p.status === "committed" ? [] : (p.nodes || []).map((n) => n.id)));
    }).catch((e) => setMsg(e.message));
  }, [workspace, proposalId]);

  if (!pr) return <div style={{ fontSize: "12px", color: "#75757f" }}>{msg || "Loading…"}</div>;

  const toggle = (id) => setAccepted((prev) => {
    const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n;
  });
  const committed = pr.status === "committed";

  const commit = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await api.commitProposal(workspace, proposalId, [...accepted]);
      const c = r.committed;
      setMsg(`Committed ${c.claims} claims, ${c.evidence} evidence, ${c.arguments} arguments, ${c.edges} edges (${r.skipped} skipped).`);
      onCommitted();
    } catch (err) { setMsg(err.message); }
    finally { setBusy(false); }
  };

  return (
    <div style={{ marginTop: "8px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "6px" }}>
        <span style={{ fontSize: "12px", color: "#d4d4d8" }}>{pr.title || proposalId}</span>
        <span style={{ fontSize: "11px", color: committed ? "#74c391" : "#d8b363", textTransform: "uppercase" }}>{pr.status}</span>
        <span style={{ fontSize: "11px", color: "#75757f" }}>{(pr.nodes || []).length} nodes · {(pr.edges || []).length} edges · evidence {pr.source_id}</span>
        <button onClick={onClose} style={btn({ marginLeft: "auto" })}>Close</button>
      </div>
      {!committed && (
        <div style={{ display: "flex", gap: "4px", marginBottom: "6px" }}>
          <button onClick={() => setAccepted(new Set(pr.nodes.map((n) => n.id)))} style={btn()}>All</button>
          <button onClick={() => setAccepted(new Set())} style={btn()}>None</button>
        </div>
      )}
      <div style={{ maxHeight: "320px", overflow: "auto", border: "1px solid #27272c", borderRadius: "3px" }}>
        {(pr.nodes || []).map((n) => {
          const on = accepted.has(n.id);
          const color = ROLE_COLORS[n.type] || "#80a8dc";
          return (
            <div key={n.id} onClick={() => !committed && toggle(n.id)} style={{
              padding: "6px 8px", cursor: committed ? "default" : "pointer", fontSize: "12px",
              background: on ? `${color}12` : "transparent",
              borderLeft: `3px solid ${on ? color : "#27272c"}`, borderBottom: "1px solid #1f1f23",
            }}>
              <div style={{ display: "flex", gap: "6px", alignItems: "baseline" }}>
                <span style={{ color, fontSize: "11px", textTransform: "uppercase", letterSpacing: "0.04em", flexShrink: 0 }}>{n.type || "claim"}</span>
                <span style={{ color: on ? "#e4e4e7" : "#94949d", lineHeight: 1.4 }}>{n.text}</span>
                {n.confidence != null && <span style={{ color: "#75757f", marginLeft: "auto", flexShrink: 0 }}>{Math.round(n.confidence * 100)}%</span>}
              </div>
              {typeof n.span === "string" && n.span && (
                <div style={{ color: "#75757f", fontStyle: "italic", fontSize: "11px", marginTop: "2px", paddingLeft: "8px", borderLeft: "2px solid #34343b" }}>“{n.span.slice(0, 160)}{n.span.length > 160 ? "…" : ""}”</div>
              )}
            </div>
          );
        })}
      </div>
      {(pr.edges || []).length > 0 && (
        <div style={{ fontSize: "11px", color: "#75757f", marginTop: "6px", lineHeight: 1.6 }}>
          {pr.edges.map((e, i) => (
            <span key={i} style={{ marginRight: "10px" }}>{e.from || e.from_id} <span style={{ color: "#a597e2" }}>—{e.rel}→</span> {e.to}</span>
          ))}
        </div>
      )}
      {msg && <div style={{ fontSize: "12px", color: msg.startsWith("Committed") ? "#74c391" : "#e27f7f", marginTop: "6px" }}>{msg}</div>}
      {!committed && (
        <button onClick={commit} disabled={busy || accepted.size === 0} style={{
          marginTop: "8px", width: "100%",
          background: busy || accepted.size === 0 ? "#27272c" : "#e58a5c",
          color: busy || accepted.size === 0 ? "#75757f" : "#111113",
          border: "none", borderRadius: "3px", padding: "9px", fontSize: "12px",
          cursor: "pointer", fontFamily: mono, fontWeight: 600, letterSpacing: "0.04em",
        }}>
          {busy ? "COMMITTING…" : `COMMIT ${accepted.size} ACCEPTED NODE${accepted.size === 1 ? "" : "S"}`}
        </button>
      )}
    </div>
  );
}

function ProposalsSection({ workspace, refreshKey, onUpdated }) {
  const [list, setList] = useState([]);
  const [open, setOpen] = useState(null);

  const load = useCallback(() => {
    if (!workspace) return;
    api.listProposals(workspace).then(setList).catch(() => setList([]));
  }, [workspace]);
  useEffect(() => { load(); }, [load, refreshKey]);

  return (
    <div style={box}>
      <div style={{ ...label, marginBottom: "8px" }}>Proposals ({list.length})</div>
      {list.length === 0 && <div style={{ fontSize: "12px", color: "#5b5b64", fontStyle: "italic" }}>No ingestion proposals yet.</div>}
      {list.map((p) => (
        <div key={p.proposal_id} onClick={() => setOpen(open === p.proposal_id ? null : p.proposal_id)} style={{
          display: "flex", gap: "8px", alignItems: "center", padding: "6px 8px", cursor: "pointer", fontSize: "12px",
          background: open === p.proposal_id ? "#e58a5c12" : "#111113", borderRadius: "3px", marginBottom: "4px",
          borderLeft: `3px solid ${p.status === "committed" ? "#74c391" : "#d8b363"}`,
        }}>
          <span style={{ color: "#d4d4d8", flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.title || p.proposal_id}</span>
          <span style={{ color: "#75757f" }}>{p.nodes} nodes</span>
          <span style={{ color: p.status === "committed" ? "#74c391" : "#d8b363", fontSize: "11px", textTransform: "uppercase" }}>{p.status}</span>
        </div>
      ))}
      {open && (
        <ProposalReview
          workspace={workspace}
          proposalId={open}
          onCommitted={() => { load(); onUpdated(); }}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}

// ── Panel ───────────────────────────────────────────────────────────

export default function SourcesPanel({ workspace, onSelectNode, onUpdated }) {
  const [refreshKey, setRefreshKey] = useState(0);
  const bump = () => setRefreshKey((k) => k + 1);
  if (!workspace) return <div style={{ color: "#75757f", fontSize: "12px" }}>Select a workspace first.</div>;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "12px", maxWidth: "760px" }}>
      <UnsourcedSection workspace={workspace} onSelectNode={onSelectNode} onUpdated={() => { bump(); onUpdated(); }} refreshKey={refreshKey} />
      <IngestSection workspace={workspace} onProposalCreated={bump} />
      <ProposalsSection workspace={workspace} refreshKey={refreshKey} onUpdated={() => { bump(); onUpdated(); }} />
    </div>
  );
}
