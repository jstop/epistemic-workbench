import DerivedMethods, { bandMoved, bandText, METHOD_LABELS } from "./DerivedMethods.jsx";
import { useState, useEffect } from "react";
import * as api from "../api.js";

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

  const handleReview = async (items, accept) => {
    try {
      await api.reviewAnswers(workspace, items.map((p) => ({ argument_id: p.argument_id, index: p.index, accept })));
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
    return <div style={{ color: "var(--text-3)", fontSize: "12px" }}>Select a workspace first.</div>;
  }

  if (loading) {
    return <div style={{ color: "var(--text-4)", fontSize: "13px", textAlign: "center", marginTop: "40px" }}>Loading…</div>;
  }

  if (!summary || !summary.thesis) {
    return <div style={{ color: "var(--text-4)", fontSize: "13px", textAlign: "center", marginTop: "40px" }}>No claims to summarize yet.</div>;
  }

  const thesis = summary.thesis;
  const atmsColor = thesis.atms_status === "accepted" ? "var(--green)" : thesis.atms_status === "defeated" ? "var(--red)" : "var(--yellow)";
  const assessment = summary.confidence_assessment;
  const activeDefeaters = summary.objections.filter((d) => d.status === "active");
  const concededDefeaters = summary.objections.filter((d) => d.status === "conceded");
  const answeredDefeaters = summary.objections.filter((d) => d.status === "answered");
  const coherenceIssues = summary.unresolved_issues?.coherence || [];
  const blindSpots = summary.unresolved_issues?.blind_spots || [];
  const assumptions = summary.assumptions || [];

  const changeTypeColors = {
    scope: "var(--blue)", precision: "var(--purple)", qualifier: "var(--yellow)",
    strength: "var(--green)", acknowledgment: "var(--orange)",
  };

  const pct = (x) => `${Math.round((x ?? 0) * 100)}%`;
  const VERDICT = {
    accepted: { word: "Holds", color: "var(--green)" },
    provisional: { word: "Provisional", color: "var(--yellow)" },
    defeated: { word: "Defeated", color: "var(--red)" },
  };
  const verdict = VERDICT[thesis.atms_status] || { word: thesis.atms_status || "Unknown", color: "var(--text-2)" };
  const unsupported = assumptions.filter((a) => !a.supported);
  const supported = assumptions.filter((a) => a.supported);
  const resolved = [...concededDefeaters, ...answeredDefeaters];
  const pendingReview = summary.pending_review || [];
  const gap = assessment.confidence_gap;
  const derived = assessment.derived;   // {methods, low, high, spread}: every method, none privileged
  const showDerived = bandMoved(derived, assessment.thesis_confidence);
  const sensitive = assessment.method_sensitive || [];
  const cut = assessment.support_cut;   // every argument rests on a defeated premise
  const estimateSrc = assessment.estimate_source || {};   // where the stored figure came from
  const adoptMethod = async (m, v) => {
    await api.setConfidence(workspace, {
      claim_id: summary.thesis.id,
      confidence: Math.round(v * 100) / 100,
      note: `adopted derived confidence, ${METHOD_LABELS[m] || m} (was ${pct(assessment.thesis_confidence)})`,
      method: m,
    });
    fetch(selectedThesis);
    if (onUpdated) onUpdated();
  };
  const attentionCount = activeDefeaters.length + unsupported.length + coherenceIssues.length + blindSpots.length;
  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const reasons = [
    activeDefeaters.length && plural(activeDefeaters.length, "open objection"),
    unsupported.length && plural(unsupported.length, "unsupported assumption"),
    derived && (derived.computed || derived).spread >= 0.25 && `confidence depends on calculation method (${bandText(derived)})`,
    assessment.evidence_asserted > 0 && `${assessment.evidence_asserted} of ${assessment.evidence_recorded + assessment.evidence_asserted} evidence asserted, not recorded`,
  ].filter(Boolean);
  const nice = (s) => (s || "").replace(/_/g, " ").toLowerCase();
  const premiseLabel = (l) => ((l || "").match(/-/g) || []).length > (l || "").split(" ").length ? l.replace(/-/g, " ") : l;
  const card = { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: "10px", padding: "14px 16px" };
  const quiet = { color: "var(--text-3)", fontSize: "12px" };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "28px", maxWidth: "860px", margin: "0 auto" }}>
      {/* Toolbar */}
      <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
        {theses.length > 1 && (
          <select value={selectedThesis || ""} onChange={(e) => handleSelectThesis(e.target.value || null)}
            style={{ background: "transparent", border: "1px solid var(--border-strong)", borderRadius: "6px", padding: "5px 8px", fontSize: "12px", maxWidth: "340px", cursor: "pointer" }}>
            <option value="">Most supported thesis</option>
            {theses.map((t) => (
              <option key={t.id} value={t.id}>{(t.notes || t.label).slice(0, 60)}{t.version_count > 1 ? ` (v${t.version_count})` : ""}</option>
            ))}
          </select>
        )}
        <div style={{ marginLeft: "auto", display: "flex", gap: "6px" }}>
          <button className="btn btn-ghost" onClick={handleCopy} style={copied ? { color: "var(--green)" } : undefined}>{copied ? "Copied" : "Copy markdown"}</button>
          <button className="btn btn-ghost" onClick={handleDownload}>Download</button>
          <button className="btn" onClick={() => { fetchTheses(); fetch(); }} title="Refresh summary">↻</button>
          <button className="btn" onClick={handleEnhance} disabled={enhancing} style={{ color: "var(--purple)", borderColor: "color-mix(in srgb, var(--purple) 33%, transparent)" }}
            title="Ask for a sharper version of the thesis. Nothing changes until you accept.">
            {enhancing ? "Enhancing…" : "Enhance"}
          </button>
        </div>
      </div>
      {enhanceError && <div style={{ fontSize: "12px", color: "var(--red)", marginTop: "-16px" }}>{enhanceError}</div>}

      {/* Enhanced thesis suggestion */}
      {enhanced && (
        <div style={{ ...card, borderColor: "color-mix(in srgb, var(--purple) 33%, transparent)" }}>
          <H right={<span style={quiet}>suggestion · nothing changed yet</span>}>Suggested thesis</H>
          <div style={{ fontSize: "14px", lineHeight: 1.6, color: "var(--text)" }}>{enhanced.enhanced_thesis}</div>
          {enhanced.rationale && <div style={{ ...quiet, fontSize: "13px", lineHeight: 1.55, marginTop: "10px" }}>{enhanced.rationale}</div>}
          {enhanced.changes?.length > 0 && (
            <ul style={{ margin: "10px 0 0", paddingLeft: "18px", fontSize: "13px", color: "var(--text-2)", lineHeight: 1.55 }}>
              {enhanced.changes.map((c, i) => (
                <li key={i}><span style={{ color: changeTypeColors[c.type] || "var(--text-2)" }}>{c.type}</span> — {c.description}</li>
              ))}
            </ul>
          )}
          <div style={{ display: "flex", gap: "8px", alignItems: "center", marginTop: "14px" }}>
            <button className="btn" onClick={handleAcceptEnhanced} disabled={accepting}
              style={{ background: "var(--purple)", borderColor: "var(--purple)", color: "var(--bg)", fontWeight: 600 }}>
              {accepting ? "Generating new graph…" : "Accept and generate new graph"}
            </button>
            <button className="btn btn-ghost" onClick={() => setEnhanced(null)}>Dismiss</button>
            <span style={{ ...quiet, marginLeft: "auto" }}>The current thesis and its graph are kept, marked superseded.</span>
          </div>
        </div>
      )}

      {/* Verdict: does it hold? */}
      <div style={{ ...card, borderLeft: `3px solid ${verdict.color}` }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: "12px", flexWrap: "wrap" }}>
          <span style={{ fontSize: "20px", fontWeight: 600, color: verdict.color }}>{verdict.word}</span>
          <span style={{ fontSize: "14px", color: "var(--text-2)" }}>
            <span title={`${estimateSrc.label || "Stored estimate"}. An estimate, not a calculation.`} style={{ cursor: "help" }}>
              {(estimateSrc.short_label || "Stored estimate").toLowerCase()} {pct(assessment.thesis_confidence)}
            </span>
            {cut
              ? <> · the argument supports <span style={{ color: "var(--red)" }}>0%</span> <span style={quiet}>under every method: its support is cut off</span></>
              : showDerived && <> · the argument supports <span style={{ color: "var(--yellow)" }}>{bandText(derived)}</span> <span style={quiet}>across calculation methods</span></>}
          </span>
        </div>
        {cut && (
          <div style={{ marginTop: "10px" }}>
            <div style={{ fontSize: "12.5px", color: "var(--text-2)", lineHeight: 1.5, marginBottom: "8px", maxWidth: "640px" }}>
              Every argument for the thesis rests on a premise that is itself defeated, so there is nothing for the calculation methods to combine.
              The way back is through these objections — answer them, concede them, or revise the premise — not by lowering the stored figure.
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              {cut.arguments.flatMap((a) => a.defeated_premises).map((p) => (
                <div key={p.id} style={{ border: "1px solid var(--border)", borderRadius: "8px", padding: "10px 12px" }}>
                  <div onClick={() => onSelectNode && onSelectNode(p.id)} style={{ cursor: "pointer", fontSize: "13.5px", color: "var(--text)", lineHeight: 1.5 }}>
                    <span style={{ color: "var(--red)", fontSize: "12px", fontWeight: 500, marginRight: "8px" }}>Defeated premise</span>
                    {premiseLabel(p.label)}
                  </div>
                  {p.objections.length === 0 && <div style={{ ...quiet, marginTop: "4px" }}>defeated by an evaluation or a defeated premise further down — open it to see why</div>}
                  {p.objections.map((o, i) => (
                    <div key={i} style={{ display: "flex", gap: "10px", alignItems: "flex-start", marginTop: "6px", paddingLeft: "12px" }}>
                      <div style={{ flex: 1, minWidth: 0, fontSize: "13px", color: "var(--text-2)", lineHeight: 1.5,
                                    cursor: o.kind === "edge" ? "pointer" : "default" }}
                           onClick={() => o.kind === "edge" && onSelectNode && onSelectNode(o.id)}>
                        <span style={quiet}>{nice(o.type)} objection · </span>{o.label}
                      </div>
                      {o.kind === "defeater" && (
                        <div style={{ display: "flex", gap: "6px", flexShrink: 0 }}>
                          <button className="btn" onClick={() => handleRespond(o)} title="Answer it: the objection no longer defeats the argument">Rebut</button>
                          <button className="btn" onClick={() => handleConcede(o)} title="Accept it as valid: the argument stays defeated, acknowledged">Concede</button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        )}
        {gap && !cut && (
          <div style={{ marginTop: "10px", maxWidth: "420px" }}>
            <div style={{ fontSize: "12.5px", color: "var(--yellow)", marginBottom: "6px" }}>
              Every calculation method gives less than the {(estimateSrc.short_label || "stored estimate").toLowerCase()} of {pct(gap.stored)}. Adopt one, or keep the estimate:
            </div>
            <DerivedMethods band={derived} stored={assessment.thesis_confidence} descriptions={assessment.methods} onAdopt={adoptMethod} estimate={estimateSrc} />
          </div>
        )}
        <div style={{ marginTop: "6px", fontSize: "13px", color: "var(--text-2)", lineHeight: 1.5 }}>
          {reasons.length ? reasons.join(" · ") : "No open objections or unsupported assumptions."}
        </div>
      </div>

      {/* Agents' answers awaiting the owner's sign-off */}
      {pendingReview.length > 0 && (
        <section>
          <H count={pendingReview.length}>Awaiting your review</H>
          <div style={{ ...quiet, marginBottom: "8px", lineHeight: 1.5 }}>
            These answers count in the working view. Publishing and a belief's anchor count the objection as open until you accept the answer.
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            {pendingReview.map((p, i) => (
              <div key={`r-${i}`} style={{ ...card, padding: "12px 14px" }}>
                <div className="attention-row" style={{ display: "flex", gap: "10px", alignItems: "flex-start" }}>
                  <span style={{ color: "var(--blue)", fontSize: "12px", fontWeight: 500, flexShrink: 0, marginTop: "1px" }}>{p.status === "withdrawn" ? "Withdrawn" : "Answered"}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: "13.5px", color: "var(--text-2)", lineHeight: 1.55 }}>{p.description}</div>
                    <div style={{ fontSize: "13.5px", color: "var(--text)", lineHeight: 1.55, marginTop: "4px" }}>{p.response || "(no answer given)"}</div>
                    <div style={{ ...quiet, marginTop: "4px" }}>by {p.answered_by} · against “{p.argument_label}”</div>
                  </div>
                  <div style={{ display: "flex", gap: "6px", flexShrink: 0 }}>
                    <button className="btn" onClick={() => handleReview([p], true)} title="The answer stands">Accept</button>
                    <button className="btn" onClick={() => handleReview([p], false)} title="The objection is open again">Reject</button>
                  </div>
                </div>
              </div>
            ))}
            {pendingReview.length > 1 && (
              <div><button className="btn" onClick={() => handleReview(pendingReview, true)}>Accept all {pendingReview.length}</button></div>
            )}
          </div>
        </section>
      )}

      {/* What needs attention */}
      {attentionCount > 0 && (
        <section>
          <H count={attentionCount}>Needs attention</H>
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            {activeDefeaters.map((d, i) => (
              <div key={`a-${i}`} style={{ ...card, padding: "12px 14px" }}>
                <div className="attention-row" style={{ display: "flex", gap: "10px", alignItems: "flex-start" }}>
                  <span style={{ color: "var(--red)", fontSize: "12px", fontWeight: 500, flexShrink: 0, marginTop: "1px" }}>Objection</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: "13.5px", color: "var(--text)", lineHeight: 1.55 }}>{d.description}</div>
                    <div style={{ ...quiet, marginTop: "4px" }}>{nice(d.type)} · against “{d.argument_label}”</div>
                  </div>
                  <div style={{ display: "flex", gap: "6px", flexShrink: 0 }}>
                    <button className="btn" onClick={() => handleRespond(d)} title="Answer it: the objection no longer defeats the argument">Rebut</button>
                    <button className="btn" onClick={() => handleConcede(d)} title="Accept it as valid: the argument stays defeated, acknowledged">Concede</button>
                  </div>
                </div>
              </div>
            ))}
            {unsupported.map((a, i) => (
              <div key={`u-${i}`} className="attention-row" onClick={() => a.id && onSelectNode && onSelectNode(a.id)}
                style={{ ...card, padding: "10px 14px", display: "flex", gap: "10px", alignItems: "baseline", cursor: a.id ? "pointer" : "default" }}>
                <span style={{ color: "var(--yellow)", fontSize: "12px", fontWeight: 500, flexShrink: 0 }}>Assumption</span>
                <span style={{ fontSize: "13.5px", color: "var(--text)", flex: 1, lineHeight: 1.5 }}>{premiseLabel(a.label)}</span>
                <span style={quiet}>{a.type === "explicit" ? "stated" : "implicit"} · unsupported</span>
              </div>
            ))}
            {[...coherenceIssues.map((x) => ({ ...x, kind: "Coherence", color: "var(--yellow)" })),
              ...blindSpots.map((x) => ({ ...x, kind: "Blind spot", color: x.risk === "high" ? "var(--red)" : "var(--yellow)" }))].map((x, i) => (
              <div key={`i-${i}`} className="attention-row" style={{ ...card, padding: "10px 14px", display: "flex", gap: "10px", alignItems: "baseline" }}>
                <span style={{ color: x.color, fontSize: "12px", fontWeight: 500, flexShrink: 0 }}>{x.kind}</span>
                <span style={{ fontSize: "13.5px", color: "var(--text-2)", lineHeight: 1.5 }}>{x.message}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* The case for it */}
      {summary.supporting_arguments.length > 0 && (
        <section>
          <H count={summary.supporting_arguments.length}>The case</H>
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            {summary.supporting_arguments.map((arg, i) => (
              <div key={i} style={card}>
                <div style={{ display: "flex", gap: "12px", alignItems: "baseline" }}>
                  <div style={{ fontSize: "14px", color: "var(--text)", lineHeight: 1.45, flex: 1 }}>{arg.label}</div>
                  <span style={{ ...quiet, flexShrink: 0 }}>{nice(arg.pattern)} · {pct(arg.confidence)}</span>
                </div>
                <div style={{ marginTop: "8px", display: "flex", flexDirection: "column", gap: "4px" }}>
                  {arg.premises.map((p, j) => (
                    <div key={j} onClick={() => p.id && onSelectNode && onSelectNode(p.id)}
                      style={{ display: "flex", gap: "8px", alignItems: "baseline", fontSize: "13px", color: "var(--text-2)", lineHeight: 1.5, cursor: p.id ? "pointer" : "default" }}>
                      <span style={{ width: "6px", height: "6px", borderRadius: p.type === "evidence" ? "1px" : "50%", background: p.type === "evidence" ? "var(--green)" : "var(--blue)", flexShrink: 0, transform: "translateY(-1px)" }} />
                      <span style={{ flex: 1 }}>{premiseLabel(p.label)}</span>
                      {p.confidence != null && <span style={quiet}>{pct(p.confidence)}</span>}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Everything else, folded */}
      <div style={{ display: "flex", flexDirection: "column", borderTop: "1px solid var(--border)" }}>
        {resolved.length > 0 && (
          <Fold title="Resolved objections" count={resolved.length}>
            {resolved.map((d, i) => (
              <div key={i} style={{ padding: "8px 0", borderBottom: "1px solid var(--border)", fontSize: "13px", lineHeight: 1.5 }}>
                <span style={{ color: d.status === "answered" ? "var(--green)" : "var(--orange)", fontWeight: 500 }}>{d.status === "answered" ? "Answered" : "Conceded"}</span>
                <span style={{ color: "var(--text-2)" }}> — {d.description}</span>
                {d.response && <div style={{ ...quiet, marginTop: "2px" }}>Response: {d.response}</div>}
              </div>
            ))}
          </Fold>
        )}
        {supported.length > 0 && (
          <Fold title="Supported assumptions" count={supported.length}>
            {supported.map((a, i) => (
              <div key={i} onClick={() => a.id && onSelectNode && onSelectNode(a.id)} style={{ padding: "6px 0", fontSize: "13px", color: "var(--text-2)", cursor: a.id ? "pointer" : "default" }}>
                {premiseLabel(a.label)} <span style={quiet}>· {a.type === "explicit" ? "stated" : "implicit"}</span>
              </div>
            ))}
          </Fold>
        )}
        <Fold title="Confidence details">
          <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: "4px 16px", fontSize: "13px", color: "var(--text-2)", maxWidth: "420px" }}>
            <span title={estimateSrc.label || ""} style={{ cursor: "help" }}>{estimateSrc.short_label || "Stored estimate"} <span style={quiet}>(not calculated)</span></span><span>{pct(assessment.thesis_confidence)}</span>
            {derived != null && (<><span>Derived, across methods</span><span>{bandText(derived)}</span></>)}
            <span>Average argument strength</span><span>{pct(assessment.average_argument_strength)}</span>
            <span>Claims with support</span><span>{assessment.claims_supported}</span>
            <span>Active defeaters</span><span>{assessment.active_defeaters}</span>
            {assessment.evidence_recorded != null && (<><span>Evidence recorded / asserted</span><span>{assessment.evidence_recorded} / {assessment.evidence_asserted}</span></>)}
          </div>
          {derived && (
            <div style={{ marginTop: "12px", maxWidth: "420px" }}>
              <div style={{ ...quiet, marginBottom: "4px" }}>Derived by each calculation method (hover a method for how it combines premises)</div>
              <DerivedMethods band={derived} stored={assessment.thesis_confidence} descriptions={assessment.methods} onAdopt={cut ? null : adoptMethod} estimate={estimateSrc} />
            </div>
          )}
          {sensitive.length > 0 && (
            <div style={{ marginTop: "12px" }}>
              <div style={{ ...quiet, marginBottom: "4px" }}>Arguments where saying how the premises combine would narrow the range (Inspect → support mode)</div>
              {sensitive.map((x) => (
                <div key={x.argument_id} style={{ fontSize: "13px", color: "var(--text-2)", padding: "2px 0" }}>
                  {x.label || x.argument_id.slice(0, 12)} <span style={quiet}>· {x.premises} premises, {nice(x.pattern)}, {pct(Math.min(...Object.values(x.methods)))}–{pct(Math.max(...Object.values(x.methods)))}</span>
                </div>
              ))}
            </div>
          )}
          {gap?.binding_objections?.length > 0 && (
            <div style={{ marginTop: "12px" }}>
              <div style={{ ...quiet, marginBottom: "4px" }}>Objections holding the derived value down</div>
              {gap.binding_objections.map((o) => (
                <div key={o.id} onClick={() => onSelectNode && onSelectNode(o.id)} style={{ fontSize: "13px", color: "var(--text-2)", cursor: "pointer", padding: "2px 0" }}>
                  {premiseLabel(o.label)} <span style={quiet}>· {o.rel}, {bandText(o.strength)}</span>
                </div>
              ))}
            </div>
          )}
          {assessment.conjunction && (
            <div style={{ marginTop: "12px" }}>
              <div style={{ ...quiet, marginBottom: "4px" }}>
                {assessment.conjunction.n_premises} premises ({assessment.conjunction.support_mode}): average {pct(assessment.conjunction.average)}, product {pct(assessment.conjunction.product)}, derived {bandText(assessment.conjunction.derived)}
                {(assessment.conjunction.weakest_links || []).length > 0 && " · weakest links:"}
              </div>
              {(assessment.conjunction.weakest_links || []).map((w) => (
                <div key={w.id} onClick={() => onSelectNode && onSelectNode(w.id)} style={{ fontSize: "13px", color: "var(--text-2)", cursor: "pointer", padding: "2px 0" }}>
                  {premiseLabel(w.label)} <span style={quiet}>· {pct(w.confidence)}</span>
                </div>
              ))}
            </div>
          )}
        </Fold>
        <LibrarySection workspace={workspace} thesis={thesis} onUpdated={onUpdated} />
        <RunsSection workspace={workspace} refreshKey={summary} />
        <HistorySection workspace={workspace} refreshKey={summary} />
      </div>
    </div>
  );
}

// Section heading: sentence case, a muted count, optional right-hand slot.
function H({ children, count, right }) {
  return (
    <div style={{ display: "flex", alignItems: "baseline", gap: "8px", marginBottom: "10px" }}>
      <h3 style={{ margin: 0, fontSize: "13px", fontWeight: 600, color: "var(--text)" }}>{children}</h3>
      {count != null && <span style={{ color: "var(--text-3)", fontSize: "12px" }}>{count}</span>}
      {right && <div style={{ marginLeft: "auto" }}>{right}</div>}
    </div>
  );
}

// Collapsible section for secondary material.
function Fold({ title, count, extra, defaultOpen = false, children }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div style={{ borderBottom: "1px solid var(--border)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
        <button onClick={() => setOpen(!open)} style={{
          flex: 1, display: "flex", alignItems: "baseline", gap: "8px", background: "transparent", border: "none",
          padding: "12px 0", cursor: "pointer", textAlign: "left", color: "var(--text-2)",
        }}>
          <span style={{ display: "inline-block", width: "10px", color: "var(--text-3)", transform: open ? "rotate(90deg)" : "none", transition: "transform 120ms" }}>›</span>
          <span style={{ fontSize: "13px", fontWeight: 500 }}>{title}</span>
          {count != null && <span style={{ color: "var(--text-3)", fontSize: "12px" }}>{count}</span>}
        </button>
        {extra}
      </div>
      {open && <div style={{ padding: "0 0 14px 18px" }}>{children}</div>}
    </div>
  );
}

// ── Living-library bridge ───────────────────────────────────────────

const STANCE_COLORS = { RELY: "var(--green)", NOTE: "var(--yellow)", SUSPECT: "var(--orange)", CONTESTED: "var(--red)", HYPOTHESIS: "var(--blue)" };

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

  const inputStyle = { width: "100%", background: "var(--bg)", border: "1px solid var(--border)", borderRadius: "3px", color: "var(--text)", padding: "7px 9px", fontSize: "13px", fontFamily: "var(--font-ui)", outline: "none", boxSizing: "border-box" };

  return (
    <Fold title="Living library beliefs" count={data.available ? grounded.length : "unavailable"}>
      {data.available && (
        <div style={{ display: "flex", gap: "6px", marginBottom: "8px" }}>
          <button className="btn" onClick={() => setMode(mode === "ground" ? null : "ground")}>Ground a belief here</button>
          {thesis && <button className="btn" onClick={() => { setMode(mode === "capture" ? null : "capture"); setCapId(`wb-${slug(workspace)}`); }}>Capture thesis as belief</button>}
        </div>
      )}
      {!data.available && <div style={{ fontSize: "12px", color: "var(--red)", marginBottom: "6px" }}>{data.reason || "library unavailable"}</div>}
      <div style={{ fontSize: "11px", color: "var(--text-3)", lineHeight: 1.5, marginBottom: "8px" }}>
        The library is the substrate. A belief grounds in this workspace: a snapshot at the current commit becomes evidence under it, and its anchor re-runs the argument (<span style={{ fontFamily: "var(--font-ui)" }}>verify-thesis</span>). The workspace keeps no list of beliefs; this is a query.
      </div>
      {grounded.length === 0 && mode === null && (
        <div style={{ fontSize: "12px", color: "var(--text-4)", fontStyle: "italic" }}>No library belief cites this workspace yet.</div>
      )}
      {grounded.map((b) => (
        <div key={b.id} style={{ padding: "6px 8px", background: "var(--bg)", borderRadius: "3px", marginBottom: "4px", fontSize: "12px", borderLeft: `3px solid ${STANCE_COLORS[b.stance] || "var(--text-3)"}` }}>
          <div style={{ display: "flex", gap: "6px", alignItems: "baseline" }}>
            <span style={{ color: STANCE_COLORS[b.stance] || "var(--text-2)", fontSize: "11px", letterSpacing: "0.04em", flexShrink: 0 }}>{b.stance}</span>
            <span style={{ color: "var(--text-1)", lineHeight: 1.4 }}>{b.claim}</span>
          </div>
          <div style={{ color: "var(--text-3)", fontSize: "11px", marginTop: "2px" }}>
            {b.id} · {b.method} · {b.freshness}{b.stood_behind_by ? ` · stood behind by ${b.stood_behind_by}` : " · not yet stood behind by the owner"}
            {b.snapshots?.length ? ` · ${b.snapshots.length} snapshot${b.snapshots.length === 1 ? "" : "s"}, latest ${b.snapshots[b.snapshots.length - 1].uri.split("@")[1] || ""}` : ""}
          </div>
          {b.anchor && <div style={{ color: "var(--text-4)", fontSize: "11px", marginTop: "2px", fontFamily: "var(--font-ui)", wordBreak: "break-all" }}>anchor: {b.anchor}</div>}
        </div>
      ))}
      {mode === "ground" && (
        <div style={{ marginTop: "8px" }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search beliefs by claim or id, then pick one to ground here…" autoFocus style={inputStyle} />
          <div style={{ maxHeight: "220px", overflow: "auto", marginTop: "4px" }}>
            {results.map((b) => (
              <div key={b.id} onClick={() => !busy && ground(b.id)} style={{ padding: "5px 8px", cursor: busy ? "wait" : "pointer", fontSize: "12px", borderLeft: `3px solid ${STANCE_COLORS[b.stance] || "var(--text-3)"}`, borderBottom: "1px solid var(--line-soft)" }}>
                <span style={{ color: STANCE_COLORS[b.stance] || "var(--text-2)", fontSize: "11px", marginRight: "6px" }}>{b.stance}</span>
                <span style={{ color: "var(--text-1a)" }}>{b.claim}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {mode === "capture" && (
        <div style={{ marginTop: "8px", display: "flex", flexDirection: "column", gap: "6px" }}>
          <div style={{ fontSize: "11px", color: "var(--text-2b)", lineHeight: 1.5 }}>
            Captures the thesis as a <b>derived</b> belief whose evidence is this workspace at its current commit, anchored to the argument. Written under the web channel's agent identity; it becomes your word only when you stand behind it from your own terminal.
          </div>
          <input value={capId} onChange={(e) => setCapId(e.target.value)} placeholder="belief id (kebab-case)" style={inputStyle} />
          <input value={capCluster} onChange={(e) => setCapCluster(e.target.value)} placeholder="cluster" style={inputStyle} />
          <input value={capNote} onChange={(e) => setCapNote(e.target.value)} placeholder="note (optional)" style={inputStyle} />
          <div style={{ display: "flex", gap: "4px" }}>
            <button className="btn btn-primary" onClick={capture} disabled={!capId || busy}>{busy ? "Capturing…" : "Capture"}</button>
            <button className="btn btn-ghost" onClick={() => setMode(null)}>Cancel</button>
          </div>
        </div>
      )}
      {msg && <div style={{ fontSize: "12px", color: msg.startsWith("Grounded") || msg.startsWith("Captured ") ? "var(--green)" : "var(--yellow)", marginTop: "6px", lineHeight: 1.5 }}>{msg}</div>}
    </Fold>
  );
}

// ── Interpreter runs (run identity) ─────────────────────────────────

const RUN_COLORS = { generate: "var(--accent)", extract: "var(--purple)", curate: "var(--green)" };

function RunsSection({ workspace, refreshKey }) {
  const [data, setData] = useState(null);
  useEffect(() => {
    if (!workspace) return;
    api.getWorkspaceRuns(workspace).then(setData).catch(() => setData(null));
  }, [workspace, refreshKey]);
  if (!data || !data.available || data.runs.length === 0) return null;
  return (
    <Fold title="Interpreter runs" count={data.runs.length}>
      {data.runs.slice(-8).map((r) => {
        const color = RUN_COLORS[r.kind] || "var(--text-2)";
        const out = r.outputs || [];
        const summary = r.kind === "generate" ? `${out[0]?.claims ?? "?"}c · ${out[0]?.evidence ?? "?"}e · ${out[0]?.arguments ?? "?"}a → snapshot`
          : r.kind === "extract" ? `${r.params?.nodes ?? out.length - 1} proposed${r.params?.ungrounded_nodes ? `, ${r.params.ungrounded_nodes} ungrounded` : ""}`
          : r.kind === "curate" ? `${r.params?.accepted ?? out.length} accepted by ${r.params?.accepted_by || r.actor}`
          : `${out.length} outputs`;
        return (
          <div key={r.run_id} className="row-wrap" style={{ display: "flex", gap: "8px", fontSize: "12px", padding: "3px 0", borderBottom: "1px solid var(--line-soft)", alignItems: "baseline" }}>
            <span style={{ color: "var(--text-4)", flexShrink: 0 }}>{(r.recorded_at || "").slice(0, 10)}</span>
            <span style={{ color, flexShrink: 0, fontSize: "11px", letterSpacing: "0.04em", textTransform: "uppercase" }}>{r.kind}</span>
            <span style={{ color: "var(--text-1c)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={r.interpreter}>{summary}</span>
            <span style={{ color: "var(--text-4)", marginLeft: "auto", flexShrink: 0, fontFamily: "var(--font-ui)", fontSize: "11px" }}>{(r.interpreter || "").replace("epistemic-workbench/", "")}</span>
          </div>
        );
      })}
    </Fold>
  );
}

// ── Recent history with actor attribution ───────────────────────────

const ACTOR_COLORS = (a) => a === "owner" ? "var(--green)" : a?.startsWith("owner:") ? "var(--green-2)" : a?.startsWith("agent:") ? "var(--purple)" : "var(--text-3)";

function HistorySection({ workspace, refreshKey }) {
  const [log, setLog] = useState([]);
  useEffect(() => {
    if (!workspace) return;
    api.getGitLog(workspace).then((l) => setLog(l.slice(0, 10))).catch(() => setLog([]));
  }, [workspace, refreshKey]);
  if (log.length === 0) return null;
  return (
    <Fold title="History · who wrote what">
      {log.map((c) => (
        <div key={c.hash} style={{ display: "flex", gap: "8px", fontSize: "12px", padding: "3px 0", borderBottom: "1px solid var(--line-soft)", alignItems: "baseline" }}>
          <span style={{ color: "var(--text-4)", flexShrink: 0 }}>{c.date.slice(0, 10)}</span>
          <span style={{ color: ACTOR_COLORS(c.actor), flexShrink: 0, fontSize: "11px", letterSpacing: "0.04em" }}>{c.actor}</span>
          <span style={{ color: "var(--text-1c)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.subject}</span>
        </div>
      ))}
    </Fold>
  );
}
