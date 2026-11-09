import { useState, useEffect } from "react";
import * as api from "../api.js";

const linkBtnStyle = (color) => ({
  background: `${color}18`,
  border: `1px solid ${color}66`,
  color,
  borderRadius: "3px",
  padding: "3px 8px",
  fontSize: "11px",
  cursor: "pointer",
  fontFamily: "var(--font-ui)",
  letterSpacing: "0.04em",
  textTransform: "uppercase",
});

export default function SummaryPanel({ workspace, onThesisChange, activeThesisId, onSelectNode, onUpdated }) {
  const [summary, setSummary] = useState(null);
  const [theses, setTheses] = useState([]);
  const [selectedThesis, setSelectedThesis] = useState(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [enhanced, setEnhanced] = useState(null);
  const [enhancing, setEnhancing] = useState(false);
  const [enhanceError, setEnhanceError] = useState(null);
  const [accepting, setAccepting] = useState(false);

  const fetchTheses = () => {
    if (!workspace) return;
    api.getTheses(workspace).then(setTheses).catch(() => setTheses([]));
  };

  const fetch = (thesisId) => {
    if (!workspace) return;
    setLoading(true);
    api.getSummary(workspace, thesisId || selectedThesis)
      .then(setSummary)
      .catch(() => setSummary(null))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (workspace) {
      fetchTheses();
      fetch();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspace]);

  // Re-fetch when parent's activeThesisId changes (e.g. version navigation in header)
  useEffect(() => {
    if (activeThesisId && activeThesisId !== selectedThesis) {
      setSelectedThesis(activeThesisId);
      setEnhanced(null);
      setEnhanceError(null);
      fetch(activeThesisId);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeThesisId]);

  const handleSelectThesis = (id) => {
    setSelectedThesis(id);
    setEnhanced(null);
    setEnhanceError(null);
    fetch(id);
    if (onThesisChange) onThesisChange(id);
  };

  const handleCopy = async () => {
    if (!summary?.markdown) return;
    await navigator.clipboard.writeText(summary.markdown);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    if (!summary?.markdown) return;
    const blob = new Blob([summary.markdown], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "epistemic-summary.md";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleEnhance = async () => {
    const thesisId = summary?.thesis?.id;
    if (!workspace || !thesisId || enhancing) return;
    setEnhancing(true);
    setEnhanceError(null);
    try {
      const result = await api.enhanceThesis(workspace, thesisId);
      setEnhanced(result);
    } catch (err) {
      console.error("Enhance error:", err);
      setEnhanceError(err.message || "Enhancement failed");
    } finally {
      setEnhancing(false);
    }
  };

  const refreshAfterAction = () => {
    if (onUpdated) onUpdated();
    fetch();
  };

  const handleRespond = async (d) => {
    const response = prompt("Response (rebuts the defeater):");
    if (response === null) return;
    try {
      await api.respondToDefeater(workspace, {
        argument_id: d.argument_id,
        response,
        defeater_index: d.index,
      });
      refreshAfterAction();
    } catch (err) {
      alert(err.message);
    }
  };

  const handleConcede = async (d) => {
    const note = prompt("Concede this defeater (accept it as valid). What part of your thesis are you conceding?");
    if (note === null) return;
    try {
      await api.concedeDefeater(workspace, {
        argument_id: d.argument_id,
        note,
        defeater_index: d.index,
      });
      refreshAfterAction();
    } catch (err) {
      alert(err.message);
    }
  };

  const handleAcceptEnhanced = async () => {
    const thesisId = summary?.thesis?.id;
    if (!workspace || !thesisId || !enhanced?.enhanced_thesis || accepting) return;
    setAccepting(true);
    try {
      const result = await api.acceptEnhancedThesis(workspace, {
        thesis_id: thesisId,
        enhanced_thesis: enhanced.enhanced_thesis,
        rationale: enhanced.rationale || "",
        changes: enhanced.changes || [],
      });
      setEnhanced(null);
      setSelectedThesis(result.new_thesis_id);
      fetchTheses();
      fetch(result.new_thesis_id);
      if (onThesisChange) onThesisChange(result.new_thesis_id);
    } catch (err) {
      console.error("Accept error:", err);
      setEnhanceError(err.message || "Failed to accept enhanced thesis");
    } finally {
      setAccepting(false);
    }
  };

  if (!workspace) {
    return <div style={{ color: "#75757f", fontSize: "12px" }}>Select a workspace first.</div>;
  }

  if (loading) {
    return <div style={{ color: "#5b5b64", fontSize: "13px", textAlign: "center", marginTop: "40px" }}>Loading…</div>;
  }

  if (!summary || !summary.thesis) {
    return <div style={{ color: "#5b5b64", fontSize: "13px", textAlign: "center", marginTop: "40px" }}>No claims to summarize yet.</div>;
  }

  const thesis = summary.thesis;
  const atmsColor = thesis.atms_status === "accepted" ? "#74c391" : thesis.atms_status === "defeated" ? "#e27f7f" : "#d8b363";
  const assessment = summary.confidence_assessment;
  const activeDefeaters = summary.objections.filter((d) => d.status === "active");
  const concededDefeaters = summary.objections.filter((d) => d.status === "conceded");
  const answeredDefeaters = summary.objections.filter((d) => d.status === "answered");
  const coherenceIssues = summary.unresolved_issues?.coherence || [];
  const blindSpots = summary.unresolved_issues?.blind_spots || [];
  const assumptions = summary.assumptions || [];

  const changeTypeColors = {
    scope: "#80a8dc", precision: "#a597e2", qualifier: "#d8b363",
    strength: "#74c391", acknowledgment: "#d99a66",
  };

  const linkBtnStyle = (color) => ({
    background: `${color}18`,
    border: `1px solid ${color}66`,
    color,
    borderRadius: "3px",
    padding: "3px 8px",
    fontSize: "11px",
    cursor: "pointer",
    fontFamily: "var(--font-ui)",
    letterSpacing: "0.04em",
    textTransform: "uppercase",
  });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
      {/* Thesis selector */}
      {theses.length > 1 && (
        <div>
          <div style={{ fontSize: "11px", color: "#75757f", letterSpacing: "0.04em", textTransform: "uppercase", marginBottom: "4px" }}>
            Select Thesis
          </div>
          <select
            value={selectedThesis || ""}
            onChange={(e) => handleSelectThesis(e.target.value || null)}
            style={{
              width: "100%", background: "#18181b", border: "1px solid #27272c",
              borderRadius: "3px", color: "#e4e4e7", padding: "8px",
              fontSize: "13px", fontFamily: "var(--font-ui)",
              outline: "none", cursor: "pointer",
            }}
          >
            <option value="">Auto (most supported)</option>
            {theses.map((t) => (
              <option key={t.id} value={t.id}>
                {(t.notes || t.label).slice(0, 50)}{t.version_count > 1 ? ` (v${t.version_count})` : ""}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Actions */}
      <div style={{ display: "flex", gap: "8px", justifyContent: "flex-end" }}>
        <button className="btn btn-ghost" onClick={handleCopy} style={copied ? { color: "#74c391" } : undefined}>
          {copied ? "Copied" : "Copy markdown"}
        </button>
        <button className="btn btn-ghost" onClick={handleDownload}>Download</button>
        <button className="btn" onClick={() => { fetchTheses(); fetch(); }} title="Refresh summary">↻</button>
        <button className="btn" onClick={handleEnhance} disabled={enhancing}
          style={{ color: "#a597e2", borderColor: "#a597e255" }}>
          {enhancing ? "Enhancing…" : "Enhance"}
        </button>
      </div>

      {enhancing && (
        <div style={{ fontSize: "11px", color: "#a597e288", textAlign: "center" }}>
          Analyzing thesis for improvements...
        </div>
      )}
      {accepting && (
        <div style={{ fontSize: "11px", color: "#a597e2", textAlign: "center", letterSpacing: "0.04em" }}>
          Generating new version…
        </div>
      )}
      {enhanceError && (
        <div style={{ fontSize: "11px", color: "#e27f7f", textAlign: "center" }}>
          {enhanceError}
        </div>
      )}

      {/* Thesis */}
      <div style={{ background: "#18181b", borderRadius: "4px", padding: "14px", borderLeft: "3px solid #e58a5c" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
          <div style={{ fontSize: "11px", color: "#e58a5c", letterSpacing: "0.04em", textTransform: "uppercase" }}>
            Thesis
          </div>
          {onSelectNode && thesis.id && (
            <button
              onClick={() => onSelectNode(thesis.id)}
              style={linkBtnStyle("#a1a1aa")}
            >
              Inspect
            </button>
          )}
        </div>
        <div
          onClick={() => onSelectNode && thesis.id && onSelectNode(thesis.id)}
          style={{
            fontSize: "14px", color: "#e4e4e7", lineHeight: "1.6", marginBottom: "8px",
            cursor: onSelectNode ? "pointer" : "default",
          }}
        >
          {thesis.notes || thesis.label}
        </div>
        <div style={{ display: "flex", gap: "12px", fontSize: "12px" }}>
          <span style={{ color: "#a1a1aa" }}>Confidence: <span style={{ color: "#e58a5c" }}>{(thesis.confidence * 100).toFixed(0)}%</span></span>
          <span style={{ color: atmsColor, textTransform: "uppercase" }}>{thesis.atms_status}</span>
        </div>
      </div>

      {/* Enhanced Thesis Suggestion */}
      {enhanced && (
        <div style={{ background: "#18181b", borderRadius: "4px", padding: "12px", borderLeft: "3px solid #a597e2" }}>
          <div style={{ fontSize: "11px", color: "#a597e2", letterSpacing: "0.04em", textTransform: "uppercase", marginBottom: "6px" }}>
            Enhanced Thesis Suggestion
          </div>
          <div style={{ fontSize: "13px", color: "#e4e4e7", lineHeight: "1.5", marginBottom: "10px" }}>
            {enhanced.enhanced_thesis}
          </div>
          {enhanced.rationale && (
            <div style={{ fontSize: "12px", color: "#a1a1aa", lineHeight: "1.5", marginBottom: "10px", paddingLeft: "8px", borderLeft: "2px solid #34343b" }}>
              {enhanced.rationale}
            </div>
          )}
          {enhanced.changes && enhanced.changes.length > 0 && (
            <div style={{ marginBottom: "10px" }}>
              <div style={{ fontSize: "11px", color: "#75757f", letterSpacing: "0.04em", textTransform: "uppercase", marginBottom: "4px" }}>
                Changes
              </div>
              {enhanced.changes.map((c, i) => (
                <div key={i} style={{ fontSize: "12px", color: "#a1a1aa", marginBottom: "3px", display: "flex", gap: "6px" }}>
                  <span style={{ color: changeTypeColors[c.type] || "#a1a1aa", fontSize: "11px", textTransform: "uppercase", flexShrink: 0 }}>
                    {c.type}
                  </span>
                  <span>{c.description}</span>
                </div>
              ))}
            </div>
          )}
          <div style={{ display: "flex", gap: "6px" }}>
            <button onClick={handleAcceptEnhanced} disabled={accepting} style={{
              flex: 1, background: accepting ? "#a597e288" : "#a597e2", border: "none", borderRadius: "3px",
              color: "#111113", padding: "8px", fontSize: "12px",
              cursor: accepting ? "default" : "pointer", fontFamily: "var(--font-ui)",
              fontWeight: 600, letterSpacing: "0.04em",
            }}>
              {accepting ? "GENERATING..." : "ACCEPT & GENERATE NEW GRAPH"}
            </button>
            <button onClick={() => setEnhanced(null)} style={{
              background: "transparent", border: "1px solid #34343b", borderRadius: "3px",
              color: "#75757f", padding: "8px 16px", fontSize: "12px",
              cursor: "pointer", fontFamily: "var(--font-ui)",
            }}>
              DISMISS
            </button>
          </div>
        </div>
      )}

      {/* Supporting Arguments */}
      {summary.supporting_arguments.length > 0 && (
        <div>
          <div style={{ fontSize: "11px", color: "#75757f", letterSpacing: "0.04em", textTransform: "uppercase", marginBottom: "6px" }}>
            Supporting Arguments
          </div>
          {summary.supporting_arguments.map((arg, i) => (
            <div key={i} style={{ background: "#18181b", borderRadius: "4px", padding: "12px", marginBottom: "8px" }}>
              <div style={{ fontSize: "13px", color: "#e4e4e7", marginBottom: "4px", lineHeight: "1.4" }}>
                {arg.label}
              </div>
              <div style={{ fontSize: "11px", color: "#75757f", marginBottom: "8px", letterSpacing: "0.04em", textTransform: "uppercase" }}>
                {arg.pattern} · {(arg.confidence * 100).toFixed(0)}%
              </div>
              {arg.premises.map((p, j) => (
                <div
                  key={j}
                  onClick={() => p.id && onSelectNode && onSelectNode(p.id)}
                  style={{
                    fontSize: "13px", color: "#b8b8c0",
                    paddingLeft: "10px", borderLeft: "2px solid #27272c",
                    marginBottom: "4px", lineHeight: "1.5",
                    cursor: p.id && onSelectNode ? "pointer" : "default",
                  }}
                >
                  <span style={{ color: p.type === "evidence" ? "#74c391" : "#80a8dc" }}>
                    {p.type === "evidence" ? "■" : "●"}
                  </span>{" "}
                  {p.label}
                  {p.confidence != null && <span style={{ color: "#75757f" }}> ({(p.confidence * 100).toFixed(0)}%)</span>}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}

      {/* Objections */}
      {(activeDefeaters.length > 0 || concededDefeaters.length > 0 || answeredDefeaters.length > 0) && (
        <div>
          <div style={{ fontSize: "11px", color: "#75757f", letterSpacing: "0.04em", textTransform: "uppercase", marginBottom: "6px" }}>
            Known Objections ({activeDefeaters.length + concededDefeaters.length + answeredDefeaters.length})
          </div>
          {activeDefeaters.map((d, i) => (
            <div key={`a-${i}`} style={{
              background: "#18181b", borderRadius: "4px", padding: "10px",
              borderLeft: "3px solid #e27f7f", marginBottom: "6px",
            }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "4px" }}>
                <span style={{ fontSize: "11px", color: "#e27f7f", letterSpacing: "0.04em", textTransform: "uppercase" }}>
                  Unresolved · {d.type}
                </span>
                <div style={{ display: "flex", gap: "4px" }}>
                  <button onClick={() => handleRespond(d)} style={linkBtnStyle("#74c391")}>
                    Rebut
                  </button>
                  <button onClick={() => handleConcede(d)} style={linkBtnStyle("#d99a66")}>
                    Concede
                  </button>
                </div>
              </div>
              <div style={{ fontSize: "13px", color: "#d4d4d8", lineHeight: "1.5", marginBottom: "4px" }}>
                {d.description}
              </div>
              <div style={{ fontSize: "11px", color: "#75757f" }}>
                on: {d.argument_label}
              </div>
            </div>
          ))}
          {concededDefeaters.map((d, i) => (
            <div key={`c-${i}`} style={{
              background: "#18181b", borderRadius: "4px", padding: "10px",
              borderLeft: "3px solid #d99a66", marginBottom: "6px",
            }}>
              <div style={{ fontSize: "11px", color: "#d99a66", marginBottom: "4px", letterSpacing: "0.04em", textTransform: "uppercase" }}>
                Conceded · {d.type}
              </div>
              <div style={{ fontSize: "13px", color: "#d4d4d8", lineHeight: "1.5" }}>
                {d.description}
              </div>
              {d.response && (
                <div style={{ fontSize: "12px", color: "#d99a66", marginTop: "4px", paddingLeft: "8px", borderLeft: "2px solid #34343b", lineHeight: "1.5" }}>
                  Conceded: {d.response}
                </div>
              )}
              <div style={{ fontSize: "11px", color: "#75757f", marginTop: "4px" }}>
                on: {d.argument_label}
              </div>
            </div>
          ))}
          {answeredDefeaters.map((d, i) => (
            <div key={`r-${i}`} style={{
              background: "#18181b", borderRadius: "4px", padding: "10px",
              borderLeft: "3px solid #74c391", marginBottom: "6px",
            }}>
              <div style={{ fontSize: "11px", color: "#74c391", marginBottom: "4px", letterSpacing: "0.04em", textTransform: "uppercase" }}>
                Answered · {d.type}
              </div>
              <div style={{ fontSize: "13px", color: "#80808a", lineHeight: "1.5", textDecoration: "line-through" }}>
                {d.description}
              </div>
              {d.response && (
                <div style={{ fontSize: "12px", color: "#74c391", marginTop: "4px", paddingLeft: "8px", borderLeft: "2px solid #34343b", lineHeight: "1.5" }}>
                  {d.response}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Assumptions */}
      {assumptions.length > 0 && (
        <div>
          <div style={{ fontSize: "11px", color: "#75757f", letterSpacing: "0.04em", textTransform: "uppercase", marginBottom: "6px" }}>
            Assumptions ({assumptions.length})
          </div>
          {assumptions.map((a, i) => (
            <div
              key={i}
              onClick={() => a.id && onSelectNode && onSelectNode(a.id)}
              style={{
                display: "flex", gap: "8px", alignItems: "baseline",
                padding: "6px 8px", marginBottom: "3px",
                background: "#18181b", borderRadius: "3px",
                cursor: a.id && onSelectNode ? "pointer" : "default",
              }}
            >
              <span style={{ fontSize: "12px" }}>{a.type === "explicit" ? "📌" : "👁"}</span>
              <span style={{ fontSize: "13px", color: "#b8b8c0", flex: 1, lineHeight: "1.4" }}>{a.label}</span>
              <span style={{ fontSize: "11px", color: a.supported ? "#74c391" : "#e27f7f", flexShrink: 0 }}>
                {a.supported ? "supported" : "UNSUPPORTED"}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Unresolved Issues */}
      {(coherenceIssues.length > 0 || blindSpots.length > 0) && (
        <div>
          <div style={{ fontSize: "11px", color: "#75757f", letterSpacing: "0.04em", textTransform: "uppercase", marginBottom: "6px" }}>
            Unresolved Issues
          </div>
          {coherenceIssues.map((iss, i) => (
            <div key={`c-${i}`} style={{ fontSize: "12px", color: "#d8b363", marginBottom: "3px" }}>
              {iss.message}
            </div>
          ))}
          {blindSpots.map((sp, i) => (
            <div key={`b-${i}`} style={{ fontSize: "12px", color: sp.risk === "high" ? "#e27f7f" : "#d8b363", marginBottom: "3px" }}>
              {sp.message}
            </div>
          ))}
        </div>
      )}

      {/* What would change my mind */}
      {activeDefeaters.length > 0 && (
        <div>
          <div style={{ fontSize: "11px", color: "#75757f", letterSpacing: "0.04em", textTransform: "uppercase", marginBottom: "6px" }}>
            What Would Change My Mind
          </div>
          {activeDefeaters.map((d, i) => (
            <div key={i} style={{ fontSize: "12px", color: "#a1a1aa", marginBottom: "3px", paddingLeft: "8px", borderLeft: "2px solid #34343b" }}>
              If {d.description.charAt(0).toLowerCase() + d.description.slice(1)}
            </div>
          ))}
        </div>
      )}

      {/* Confidence Assessment */}
      <div style={{ background: "#18181b", borderRadius: "4px", padding: "10px" }}>
        <div style={{ fontSize: "11px", color: "#75757f", letterSpacing: "0.04em", textTransform: "uppercase", marginBottom: "8px" }}>
          Confidence Assessment
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: "4px 12px", fontSize: "12px" }}>
          <span style={{ color: "#a1a1aa" }}>Thesis confidence</span>
          <span style={{ color: "#e58a5c", textAlign: "right" }}>{(assessment.thesis_confidence * 100).toFixed(0)}%</span>
          <span style={{ color: "#a1a1aa" }}>Avg argument strength</span>
          <span style={{ color: "#e58a5c", textAlign: "right" }}>{(assessment.average_argument_strength * 100).toFixed(0)}%</span>
          <span style={{ color: "#a1a1aa" }}>Claims with support</span>
          <span style={{ color: "#a1a1aa", textAlign: "right" }}>{assessment.claims_supported}</span>
          <span style={{ color: "#a1a1aa" }}>Active defeaters</span>
          <span style={{ color: assessment.active_defeaters > 0 ? "#e27f7f" : "#74c391", textAlign: "right" }}>{assessment.active_defeaters}</span>
          <span style={{ color: "#a1a1aa" }}>Overall status</span>
          <span style={{ color: atmsColor, textAlign: "right", textTransform: "uppercase" }}>{assessment.atms_status}</span>
          {assessment.derived_confidence != null && (
            <>
              <span style={{ color: "#a1a1aa" }}>Derived confidence (propagated)</span>
              <span style={{ color: Math.abs(assessment.derived_confidence - assessment.thesis_confidence) >= 0.05 ? "#d8b363" : "#e58a5c", textAlign: "right" }}>
                {(assessment.derived_confidence * 100).toFixed(0)}%
              </span>
            </>
          )}
          {assessment.evidence_recorded != null && (
            <>
              <span style={{ color: "#a1a1aa" }}>Evidence recorded / asserted</span>
              <span style={{ textAlign: "right" }}>
                <span style={{ color: "#74c391" }}>{assessment.evidence_recorded}</span>
                <span style={{ color: "#75757f" }}> / </span>
                <span style={{ color: assessment.evidence_asserted > 0 ? "#d8b363" : "#a1a1aa" }}>{assessment.evidence_asserted}</span>
              </span>
            </>
          )}
        </div>

        {assessment.confidence_gap && (
          <div style={{ marginTop: "10px", padding: "8px", background: "#111113", borderRadius: "3px", borderLeft: "3px solid #d8b363", fontSize: "12px" }}>
            <div style={{ color: "#d8b363", fontSize: "11px", letterSpacing: "0.04em", textTransform: "uppercase", marginBottom: "4px" }}>Confidence gap</div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", color: "#b0b0b8", lineHeight: 1.5 }}>
              <span>
                Stored {(assessment.confidence_gap.stored * 100).toFixed(0)}% vs derived {(assessment.confidence_gap.derived * 100).toFixed(0)}%.
                {assessment.confidence_gap.binding_objections?.length > 0 && " Binding objections:"}
              </span>
              <button
                onClick={async () => {
                  await api.setConfidence(workspace, {
                    claim_id: assessment.confidence_gap.claim_id,
                    confidence: Math.round(assessment.confidence_gap.derived * 100) / 100,
                    note: `adopted derived confidence (was ${(assessment.confidence_gap.stored * 100).toFixed(0)}%)`,
                  });
                  fetch(selectedThesis);
                  if (onUpdated) onUpdated();
                }}
                style={{ ...linkBtnStyle("#d8b363"), marginLeft: "auto", flexShrink: 0 }}
              >
                Adopt derived
              </button>
            </div>
            {(assessment.confidence_gap.binding_objections || []).map((o) => (
              <div key={o.id} onClick={() => onSelectNode && onSelectNode(o.id)} style={{ color: "#e27f7f", cursor: "pointer", marginTop: "3px" }}>
                ◆ {o.label} <span style={{ color: "#75757f" }}>({o.rel}, {(o.strength * 100).toFixed(0)}%)</span>
              </div>
            ))}
          </div>
        )}

        {assessment.conjunction && (
          <div style={{ marginTop: "10px", padding: "8px", background: "#111113", borderRadius: "3px", borderLeft: "3px solid #a597e2", fontSize: "12px" }}>
            <div style={{ color: "#a597e2", fontSize: "11px", letterSpacing: "0.04em", textTransform: "uppercase", marginBottom: "4px" }}>
              Conjunction · {assessment.conjunction.n_premises} premises ({assessment.conjunction.support_mode})
            </div>
            <div style={{ color: "#b0b0b8", lineHeight: 1.5 }}>
              Average {(assessment.conjunction.average * 100).toFixed(0)}% · product {(assessment.conjunction.product * 100).toFixed(0)}% · derived {(assessment.conjunction.derived * 100).toFixed(0)}%.
              {(assessment.conjunction.weakest_links || []).length > 0 && " Weakest links:"}
            </div>
            {(assessment.conjunction.weakest_links || []).map((w) => (
              <div key={w.id} onClick={() => onSelectNode && onSelectNode(w.id)} style={{ color: "#d4d4d8", cursor: "pointer", marginTop: "3px" }}>
                ● {w.label} <span style={{ color: "#75757f" }}>({(w.confidence * 100).toFixed(0)}%)</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <LibrarySection workspace={workspace} thesis={thesis} onUpdated={onUpdated} />
      <RunsSection workspace={workspace} refreshKey={summary} />
      <HistorySection workspace={workspace} refreshKey={summary} />
    </div>
  );
}

// ── Living-library bridge ───────────────────────────────────────────

const STANCE_COLORS = { RELY: "#74c391", NOTE: "#d8b363", SUSPECT: "#d99a66", CONTESTED: "#e27f7f", HYPOTHESIS: "#80a8dc" };

function LibrarySection({ workspace, thesis, onUpdated }) {
  const [data, setData] = useState(null);
  const [q, setQ] = useState("");
  const [results, setResults] = useState([]);
  const [mode, setMode] = useState(null); // null | "ground" | "capture"
  const [capId, setCapId] = useState("");
  const [capCluster, setCapCluster] = useState("Positions & writing");
  const [capNote, setCapNote] = useState("");
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = () => {
    if (!workspace) return;
    api.getWorkspaceBeliefs(workspace).then(setData).catch(() => setData(null));
  };
  useEffect(load, [workspace]);

  useEffect(() => {
    if (mode !== "ground" || q.trim().length < 2) { setResults([]); return; }
    const t = setTimeout(() => api.searchBeliefs(q.trim()).then(setResults).catch(() => setResults([])), 250);
    return () => clearTimeout(t);
  }, [q, mode]);

  if (!data) return null;
  const slug = (t) => (t || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48);
  const grounded = data.beliefs || [];

  const ground = async (id) => {
    setBusy(true); setMsg(null);
    try {
      const r = await api.groundBelief(workspace, { belief_id: id, note: "" });
      setMsg(`Grounded ${r.belief.id} in this workspace at ${r.commit || "(uncommitted)"}. Its anchor now re-runs this argument.`);
      setMode(null); setQ(""); load();
    } catch (err) { setMsg(err.message); }
    finally { setBusy(false); }
  };
  const capture = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await api.captureBelief(workspace, { belief_id: capId || `wb-${slug(workspace)}`, cluster: capCluster, note: capNote });
      setMsg(r.warning ? `Captured with warning: ${r.warning}` : `Captured ${r.belief.id} (${r.belief.stance}) grounded in this workspace at ${r.commit || "(uncommitted)"}. Recorded under the web channel's agent identity; stand behind it from your own terminal to make it your word.`);
      setMode(null); load();
      if (onUpdated) onUpdated();
    } catch (err) { setMsg(err.message); }
    finally { setBusy(false); }
  };

  const inputStyle = { width: "100%", background: "#111113", border: "1px solid #27272c", borderRadius: "3px", color: "#e4e4e7", padding: "7px 9px", fontSize: "13px", fontFamily: "var(--font-ui)", outline: "none", boxSizing: "border-box" };

  return (
    <div style={{ background: "#18181b", borderRadius: "4px", padding: "10px" }}>
      <div style={{ display: "flex", alignItems: "center", marginBottom: "8px", gap: "6px" }}>
        <span style={{ fontSize: "11px", color: "#75757f", letterSpacing: "0.04em", textTransform: "uppercase" }}>
          Living library · beliefs grounded in this workspace ({grounded.length})
        </span>
        {!data.available && <span style={{ fontSize: "11px", color: "#e27f7f" }} title={data.reason || ""}>library unavailable</span>}
        {data.available && (
          <div style={{ marginLeft: "auto", display: "flex", gap: "4px" }}>
            <button onClick={() => setMode(mode === "ground" ? null : "ground")} style={linkBtnStyle("#80a8dc")}>Ground a belief here</button>
            {thesis && <button onClick={() => { setMode(mode === "capture" ? null : "capture"); setCapId(`wb-${slug(workspace)}`); }} style={linkBtnStyle("#e58a5c")}>Capture thesis as belief</button>}
          </div>
        )}
      </div>
      <div style={{ fontSize: "11px", color: "#75757f", lineHeight: 1.5, marginBottom: "8px" }}>
        The library is the substrate. A belief grounds in this workspace: a snapshot at the current commit becomes evidence under it, and its anchor re-runs the argument (<span style={{ fontFamily: "var(--font-ui)" }}>verify-thesis</span>). The workspace keeps no list of beliefs; this is a query.
      </div>
      {grounded.length === 0 && mode === null && (
        <div style={{ fontSize: "12px", color: "#5b5b64", fontStyle: "italic" }}>No library belief cites this workspace yet.</div>
      )}
      {grounded.map((b) => (
        <div key={b.id} style={{ padding: "6px 8px", background: "#111113", borderRadius: "3px", marginBottom: "4px", fontSize: "12px", borderLeft: `3px solid ${STANCE_COLORS[b.stance] || "#75757f"}` }}>
          <div style={{ display: "flex", gap: "6px", alignItems: "baseline" }}>
            <span style={{ color: STANCE_COLORS[b.stance] || "#a1a1aa", fontSize: "11px", letterSpacing: "0.04em", flexShrink: 0 }}>{b.stance}</span>
            <span style={{ color: "#d4d4d8", lineHeight: 1.4 }}>{b.claim}</span>
          </div>
          <div style={{ color: "#75757f", fontSize: "11px", marginTop: "2px" }}>
            {b.id} · {b.method} · {b.freshness}{b.stood_behind_by ? ` · stood behind by ${b.stood_behind_by}` : " · not yet stood behind by the owner"}
            {b.snapshots?.length ? ` · ${b.snapshots.length} snapshot${b.snapshots.length === 1 ? "" : "s"}, latest ${b.snapshots[b.snapshots.length - 1].uri.split("@")[1] || ""}` : ""}
          </div>
          {b.anchor && <div style={{ color: "#5b5b64", fontSize: "11px", marginTop: "2px", fontFamily: "var(--font-ui)", wordBreak: "break-all" }}>anchor: {b.anchor}</div>}
        </div>
      ))}
      {mode === "ground" && (
        <div style={{ marginTop: "8px" }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search beliefs by claim or id, then pick one to ground here…" autoFocus style={inputStyle} />
          <div style={{ maxHeight: "220px", overflow: "auto", marginTop: "4px" }}>
            {results.map((b) => (
              <div key={b.id} onClick={() => !busy && ground(b.id)} style={{ padding: "5px 8px", cursor: busy ? "wait" : "pointer", fontSize: "12px", borderLeft: `3px solid ${STANCE_COLORS[b.stance] || "#75757f"}`, borderBottom: "1px solid #1f1f23" }}>
                <span style={{ color: STANCE_COLORS[b.stance] || "#a1a1aa", fontSize: "11px", marginRight: "6px" }}>{b.stance}</span>
                <span style={{ color: "#cacad1" }}>{b.claim}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {mode === "capture" && (
        <div style={{ marginTop: "8px", display: "flex", flexDirection: "column", gap: "6px" }}>
          <div style={{ fontSize: "11px", color: "#94949d", lineHeight: 1.5 }}>
            Captures the thesis as a <b>derived</b> belief whose evidence is this workspace at its current commit, anchored to the argument. Written under the web channel's agent identity; it becomes your word only when you stand behind it from your own terminal.
          </div>
          <input value={capId} onChange={(e) => setCapId(e.target.value)} placeholder="belief id (kebab-case)" style={inputStyle} />
          <input value={capCluster} onChange={(e) => setCapCluster(e.target.value)} placeholder="cluster" style={inputStyle} />
          <input value={capNote} onChange={(e) => setCapNote(e.target.value)} placeholder="note (optional)" style={inputStyle} />
          <div style={{ display: "flex", gap: "4px" }}>
            <button onClick={capture} disabled={!capId || busy} style={linkBtnStyle("#e58a5c")}>{busy ? "Capturing…" : "Capture"}</button>
            <button onClick={() => setMode(null)} style={linkBtnStyle("#75757f")}>Cancel</button>
          </div>
        </div>
      )}
      {msg && <div style={{ fontSize: "12px", color: msg.startsWith("Grounded") || msg.startsWith("Captured ") ? "#74c391" : "#d8b363", marginTop: "6px", lineHeight: 1.5 }}>{msg}</div>}
    </div>
  );
}

// ── Interpreter runs (run identity) ─────────────────────────────────

const RUN_COLORS = { generate: "#e58a5c", extract: "#a597e2", curate: "#74c391" };

function RunsSection({ workspace, refreshKey }) {
  const [data, setData] = useState(null);
  useEffect(() => {
    if (!workspace) return;
    api.getWorkspaceRuns(workspace).then(setData).catch(() => setData(null));
  }, [workspace, refreshKey]);
  if (!data || !data.available || data.runs.length === 0) return null;
  return (
    <div style={{ background: "#18181b", borderRadius: "4px", padding: "10px" }}>
      <div style={{ fontSize: "11px", color: "#75757f", letterSpacing: "0.04em", textTransform: "uppercase", marginBottom: "8px" }}>Interpreter runs · what produced what</div>
      {data.runs.slice(-8).map((r) => {
        const color = RUN_COLORS[r.kind] || "#a1a1aa";
        const out = r.outputs || [];
        const summary = r.kind === "generate" ? `${out[0]?.claims ?? "?"}c · ${out[0]?.evidence ?? "?"}e · ${out[0]?.arguments ?? "?"}a → snapshot`
          : r.kind === "extract" ? `${r.params?.nodes ?? out.length - 1} proposed${r.params?.ungrounded_nodes ? `, ${r.params.ungrounded_nodes} ungrounded` : ""}`
          : r.kind === "curate" ? `${r.params?.accepted ?? out.length} accepted by ${r.params?.accepted_by || r.actor}`
          : `${out.length} outputs`;
        return (
          <div key={r.run_id} style={{ display: "flex", gap: "8px", fontSize: "12px", padding: "3px 0", borderBottom: "1px solid #1f1f23", alignItems: "baseline" }}>
            <span style={{ color: "#5b5b64", flexShrink: 0 }}>{(r.recorded_at || "").slice(0, 10)}</span>
            <span style={{ color, flexShrink: 0, fontSize: "11px", letterSpacing: "0.04em", textTransform: "uppercase" }}>{r.kind}</span>
            <span style={{ color: "#b0b0b8", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={r.interpreter}>{summary}</span>
            <span style={{ color: "#5b5b64", marginLeft: "auto", flexShrink: 0, fontFamily: "var(--font-ui)", fontSize: "11px" }}>{(r.interpreter || "").replace("epistemic-workbench/", "")}</span>
          </div>
        );
      })}
    </div>
  );
}

// ── Recent history with actor attribution ───────────────────────────

const ACTOR_COLORS = (a) => a === "owner" ? "#74c391" : a?.startsWith("owner:") ? "#9ad3ad" : a?.startsWith("agent:") ? "#a597e2" : "#75757f";

function HistorySection({ workspace, refreshKey }) {
  const [log, setLog] = useState([]);
  useEffect(() => {
    if (!workspace) return;
    api.getGitLog(workspace).then((l) => setLog(l.slice(0, 10))).catch(() => setLog([]));
  }, [workspace, refreshKey]);
  if (log.length === 0) return null;
  return (
    <div style={{ background: "#18181b", borderRadius: "4px", padding: "10px" }}>
      <div style={{ fontSize: "11px", color: "#75757f", letterSpacing: "0.04em", textTransform: "uppercase", marginBottom: "8px" }}>Recent history · who wrote what</div>
      {log.map((c) => (
        <div key={c.hash} style={{ display: "flex", gap: "8px", fontSize: "12px", padding: "3px 0", borderBottom: "1px solid #1f1f23", alignItems: "baseline" }}>
          <span style={{ color: "#5b5b64", flexShrink: 0 }}>{c.date.slice(0, 10)}</span>
          <span style={{ color: ACTOR_COLORS(c.actor), flexShrink: 0, fontSize: "11px", letterSpacing: "0.04em" }}>{c.actor}</span>
          <span style={{ color: "#b0b0b8", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.subject}</span>
        </div>
      ))}
    </div>
  );
}
