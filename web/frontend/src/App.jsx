import { useState, useEffect, useCallback } from "react";
import { ThemeToggle } from "./components/ThemeToggle.jsx";
import Graph from "./components/Graph.jsx";
import AddPanel from "./components/AddPanel.jsx";
import InspectPanel from "./components/InspectPanel.jsx";
import AnalysisPanel from "./components/AnalysisPanel.jsx";
import SummaryPanel from "./components/SummaryPanel.jsx";
import LearnPanel from "./components/LearnPanel.jsx";
import { StartHere } from "./components/StartHere.jsx";
import SourcesPanel from "./components/SourcesPanel.jsx";
import StatusStrip from "./components/StatusStrip.jsx";
import BelievePanel from "./components/BelievePanel.jsx";
import TracePanel from "./components/TracePanel.jsx";
import PatternsPanel from "./components/PatternsPanel.jsx";
import AdminPanel from "./components/AdminPanel.jsx";
import WorkspaceSidebar from "./components/WorkspaceSidebar.jsx";
import NewWorkspaceModal from "./components/NewWorkspaceModal.jsx";
import CompareModal from "./components/CompareModal.jsx";
import * as api from "./api.js";

const STORAGE_KEY = "epist.workspace";

export default function App() {
  // Workspace state
  const [workspaces, setWorkspaces] = useState([]);
  // ?ws=<name>&tab=<summary|graph|inspect|add|sources|analysis> deep-links a view.
  const params = new URLSearchParams(window.location.search);
  const [currentWorkspace, setCurrentWorkspace] = useState(
    () => params.get("ws") || localStorage.getItem(STORAGE_KEY) || null
  );
  const [workspaceInfo, setWorkspaceInfo] = useState(null);
  const [branches, setBranches] = useState([]);
  const [currentBranch, setCurrentBranch] = useState("");

  // Graph state
  const [fullGraph, setFullGraph] = useState({ nodes: [], edges: [] });
  const [selectedId, setSelectedId] = useState(null);
  const [highlightIds, setHighlightIds] = useState([]);
  const [panel, setPanel] = useState(params.get("tab") || "summary");
  const [showWelcome, setShowWelcome] = useState(
    () => !window.location.search || params.get("tab") === "learn"
  );
  // The four questions. ?view=believe|argue|trace|patterns; ?ws=/&tab= imply argue.
  const [view, setView] = useState(params.get("view") || "argue");
  const [believeFilter, setBelieveFilter] = useState(null);
  const goto = (v, filter) => { setView(v); if (v === "believe") setBelieveFilter(filter || null); };
  const [analysisKey, setAnalysisKey] = useState(0);
  const [showLegend, setShowLegend] = useState(false);
  const [thesisOpen, setThesisOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false); // phones: the workspace list is a drawer

  // Thesis selection (for workspaces with multiple thesis lineages)
  const [theses, setTheses] = useState([]);
  const [activeThesisId, setActiveThesisId] = useState(null);

  // Modals
  const [showNewWorkspace, setShowNewWorkspace] = useState(false);
  const [compareTarget, setCompareTarget] = useState(null); // string branch name
  const [mergeTarget, setMergeTarget] = useState(null);     // string branch name
  const [busyMessage, setBusyMessage] = useState(null);

  // ── Workspace lifecycle ───────────────────────────────────────────

  const refreshWorkspaceList = useCallback(async () => {
    try {
      const list = await api.listWorkspaces();
      setWorkspaces(list);
      // If no current workspace selected and list isn't empty, pick the first
      if (!currentWorkspace && list.length > 0) {
        setCurrentWorkspace(list[0].name);
      }
    } catch (err) {
      console.error("Failed to list workspaces:", err);
    }
  }, [currentWorkspace]);

  const refreshBranches = useCallback(async (name) => {
    try {
      const bs = await api.listBranches(name);
      setBranches(bs);
      const current = bs.find((b) => b.is_current);
      if (current) setCurrentBranch(current.name);
    } catch (err) {
      console.error("Failed to list branches:", err);
      setBranches([]);
    }
  }, []);

  const refreshGraph = useCallback(async (name) => {
    if (!name) return;
    try {
      const [g, info, t] = await Promise.all([
        api.getGraph(name),
        api.getWorkspaceInfo(name),
        api.getTheses(name),
      ]);
      setFullGraph(g);
      setWorkspaceInfo(info);
      setTheses(t);
      setAnalysisKey((k) => k + 1);
      // Default to single thesis if there's exactly one
      if (t.length === 1) setActiveThesisId(t[0].id);
      else if (t.length === 0) setActiveThesisId(null);
    } catch (err) {
      console.error("Failed to fetch graph:", err);
      setFullGraph({ nodes: [], edges: [] });
      setWorkspaceInfo(null);
    }
  }, []);

  useEffect(() => {
    refreshWorkspaceList();
  }, [refreshWorkspaceList]);

  useEffect(() => {
    if (currentWorkspace) {
      localStorage.setItem(STORAGE_KEY, currentWorkspace);
      refreshGraph(currentWorkspace);
      refreshBranches(currentWorkspace);
    }
  }, [currentWorkspace, refreshGraph, refreshBranches]);

  // ── Selection / panel handlers ────────────────────────────────────

  const handleSelectWorkspace = useCallback((name) => {
    setCurrentWorkspace(name);
    setSelectedId(null);
    setActiveThesisId(null);
    setPanel("summary");
    setView("argue");
  }, []);

  const handleSelectNode = (id) => {
    setSelectedId(id);
    setPanel("inspect");
  };

  const handleUpdated = useCallback(() => {
    if (currentWorkspace) {
      refreshGraph(currentWorkspace);
      refreshBranches(currentWorkspace);
    }
  }, [currentWorkspace, refreshGraph, refreshBranches]);

  // ── Fork/branch actions ───────────────────────────────────────────

  const handleSwitchBranch = useCallback(async (forkName) => {
    if (!currentWorkspace) return;
    try {
      await api.switchBranch(currentWorkspace, forkName);
      handleUpdated();
    } catch (err) {
      alert(`Switch failed: ${err.message}`);
    }
  }, [currentWorkspace, handleUpdated]);

  const handleFork = useCallback(async (forkName) => {
    if (!currentWorkspace) return;
    try {
      await api.fork(currentWorkspace, forkName);
      handleUpdated();
    } catch (err) {
      alert(`Fork failed: ${err.message}`);
    }
  }, [currentWorkspace, handleUpdated]);

  const handleArchive = useCallback(async (name, archived) => {
    try {
      await api.archiveWorkspace(name, archived);
      refreshWorkspaceList();
    } catch (err) {
      alert(`Archive failed: ${err.message}`);
    }
  }, [refreshWorkspaceList]);

  // Publish to Braid: the server uploads an unsigned bundle; signing happens on Braid, once.
  const [publishing, setPublishing] = useState(false);
  const [publishMsg, setPublishMsg] = useState(null);
  const handlePublishToBraid = useCallback(async () => {
    if (!currentWorkspace) return;
    setPublishing(true); setPublishMsg(null);
    const tab = window.open("", "_blank"); // opened inside the click so the browser does not block it
    try {
      const r = await api.publishToBraid(currentWorkspace);
      if (tab) tab.location = r.submit;
      setPublishMsg({ ok: true, url: r.submit, text: `Uploaded unsigned · ${r.counts.claims} claims · review & sign on Braid →` });
    } catch (err) {
      if (tab) tab.close();
      setPublishMsg({ ok: false, text: err.message });
    } finally { setPublishing(false); }
  }, [currentWorkspace]);
  useEffect(() => { setPublishMsg(null); }, [currentWorkspace]); // a link to another workspace's upload would mislead

  const handleCompare = useCallback((other) => {
    setCompareTarget(other);
  }, []);

  const handleMerge = useCallback((other) => {
    setMergeTarget(other);
  }, []);

  // ── Filter graph by active thesis ─────────────────────────────────

  const graph = (() => {
    if (!activeThesisId) return fullGraph;

    // Walk from the thesis toward whatever bears on it: premises, assumptions,
    // objections/concessions (edges pointing AT a reachable node), and the
    // history a node supersedes (so rejected positions stay visible).
    const conclusionToPremises = {};
    fullGraph.edges.forEach((e) => {
      const src = e.source?.id || e.source;
      const tgt = e.target?.id || e.target;
      if (!conclusionToPremises[tgt]) conclusionToPremises[tgt] = [];
      conclusionToPremises[tgt].push(src);
      if (e.type === "supersedes") {
        if (!conclusionToPremises[src]) conclusionToPremises[src] = [];
        conclusionToPremises[src].push(tgt);
      }
    });

    const reachable = new Set();
    const walk = (id) => {
      if (reachable.has(id)) return;
      reachable.add(id);
      (conclusionToPremises[id] || []).forEach(walk);
    };
    walk(activeThesisId);

    const nodes = fullGraph.nodes.filter((n) => reachable.has(n.id));
    const edges = fullGraph.edges.filter((e) => {
      const src = e.source?.id || e.source;
      const tgt = e.target?.id || e.target;
      return reachable.has(src) && reachable.has(tgt);
    });
    return { nodes, edges };
  })();

  const selectedNode = fullGraph.nodes.find((n) => n.id === selectedId);

  // Header thesis label
  const thesis = activeThesisId
    ? graph.nodes.find((n) => n.id === activeThesisId)
    : graph.nodes.find((n) => n.is_root);

  const stats = workspaceInfo?.stats;

  // ── Defeater chip click → select conclusion node ──────────────────

  const handleSelectDefeater = (defeater) => {
    // Find the conclusion node for this defeater's argument
    const arg = fullGraph.edges.find(
      (e) => e.argument_id === defeater.argument_id
    );
    if (arg) {
      const tgt = arg.target?.id || arg.target;
      setSelectedId(tgt);
      setPanel("inspect");
    }
  };

  const VIEWS = [
    { key: "believe", label: "Believe", q: "What do I believe?" },
    { key: "argue", label: "Argue", q: "Does this argument hold?" },
    { key: "trace", label: "Trace", q: "Where did this come from?" },
    { key: "patterns", label: "Patterns", q: "Where do people disagree?" },
  ];
  const TABS = [
    { key: "summary", label: "Summary" },
    { key: "learn", label: "Learn" },
    { key: "graph", label: "Graph" },
    { key: "inspect", label: "Inspect" },
    { key: "add", label: "Add" },
    { key: "sources", label: "Sources" },
    { key: "analysis", label: "Analysis" },
  ];
  const page = { flex: 1, minHeight: 0, overflow: "auto", padding: "32px 40px" };
  const pageInner = { maxWidth: "1080px", margin: "0 auto" };

  // Only the read-only demo has a companion practice reader. Leave all
  // other author tools and explicit graph links alone.
  if (showWelcome && view === "argue" && workspaceInfo?.preview_only &&
      /^https?:\/\//.test(workspaceInfo.practice_url)) {
    const start = new URL(workspaceInfo.practice_url);
    start.searchParams.set("start", "1");
    return <div className="lr-reader">
      <header><strong>Episteme</strong><span /><ThemeToggle /></header>
      <main className="lesson">
        <StartHere href={start.href} invitation={workspaceInfo.invitation}>
          {/^https?:\/\//.test(workspaceInfo.inquiry_url) &&
            <p><a href={workspaceInfo.inquiry_url}>Examine the meeting transcript →</a></p>}
          <button className="lr-link" onClick={() => setShowWelcome(false)}>Open the full Workbench</button>
        </StartHere>
      </main>
    </div>;
  }

  return (
    <div className="app-shell" style={{
      display: "flex", flexDirection: "column",
      background: "var(--bg)", color: "var(--text)", overflow: "hidden",
    }}>
      {/* The four questions, and the state a corrigible system keeps in view */}
      <header className="app-header" style={{
        display: "flex", alignItems: "center", gap: "28px",
        padding: "0 20px", borderBottom: "1px solid var(--border)", flexShrink: 0,
      }}>
        <span style={{ fontSize: "14px", fontWeight: 600, color: "var(--text)", flexShrink: 0, display: "flex", alignItems: "center", gap: "8px" }}>
          <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: "var(--accent)" }} />
          Episteme
        </span>
        <nav className="app-nav" style={{ display: "flex", gap: "20px" }}>
          {VIEWS.map((v) => (
            <button key={v.key} className="nav-tab" onClick={() => goto(v.key)} title={v.q}
              aria-current={view === v.key ? "page" : undefined}>
              {v.label}
            </button>
          ))}
          <button className="nav-tab phone-only" onClick={() => goto("admin")} aria-current={view === "admin" ? "page" : undefined}>Admin</button>
        </nav>
        <div className="app-status" style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: "20px" }}>
          <StatusStrip refreshKey={analysisKey} onGoto={goto} />
          <button className="nav-tab wide-only" onClick={() => goto("admin")} title="Builds, jobs, servers, archive, health"
            aria-current={view === "admin" ? "page" : undefined}>
            Admin
          </button>
          <ThemeToggle />
        </div>
      </header>

      {view === "admin" && (
        <div className="pane" style={page}><div style={pageInner}>
          <AdminPanel onChanged={() => setAnalysisKey((k) => k + 1)} />
        </div></div>
      )}
      {view === "believe" && (
        <div className="pane" style={page}><div style={pageInner}>
          <BelievePanel onSelectWorkspace={handleSelectWorkspace} refreshKey={analysisKey} initialFilter={believeFilter} />
        </div></div>
      )}
      {view === "trace" && (
        <div className="pane" style={page}><div style={pageInner}>
          <TracePanel onSelectWorkspace={handleSelectWorkspace} refreshKey={analysisKey} />
        </div></div>
      )}
      {view === "patterns" && (
        <div className="pane" style={page}><div style={pageInner}>
          <PatternsPanel />
        </div></div>
      )}

      {view === "argue" && (<>
      <div style={{ display: "flex", flex: 1, minHeight: 0, overflow: "hidden", position: "relative" }}>
        {/* Workspace sidebar */}
        <WorkspaceSidebar
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          workspaces={workspaces}
          currentWorkspace={currentWorkspace}
          branches={branches}
          currentBranch={currentBranch}
          onSelectWorkspace={(name) => { setDrawerOpen(false); handleSelectWorkspace(name); }}
          onSwitchBranch={(name) => { setDrawerOpen(false); handleSwitchBranch(name); }}
          onFork={handleFork}
          onCompare={handleCompare}
          onMerge={handleMerge}
          onNew={() => setShowNewWorkspace(true)}
          onRefresh={refreshWorkspaceList}
          onArchive={handleArchive}
        />

        {/* Main pane */}
        <div style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>
          {!currentWorkspace && <button className="btn phone-only drawer-toggle" onClick={() => setDrawerOpen(true)}>
            ☰ Workspaces
          </button>}
          {/* Context: the thesis is the headline; workspace, branch and counts are its caption */}
          {currentWorkspace && (
            <div className="ws-head" style={{ padding: "18px 28px 0", flexShrink: 0 }}>
              <div className="ws-head-row" style={{ display: "flex", alignItems: "flex-start", gap: "16px" }}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: "12px", color: "var(--text-3)", display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                    <span style={{ color: "var(--text-2)", fontWeight: 500 }}>{currentWorkspace}</span>
                    {currentBranch && currentBranch !== "master" && currentBranch !== "main" && (
                      <span style={{ color: "var(--purple)" }}>⑂ {currentBranch}</span>
                    )}
                    {stats && (
                      <span className="wide-only" title="claims · evidence · arguments">
                        · {stats.claims} claims · {stats.evidence} evidence · {stats.arguments} arguments
                      </span>
                    )}
                  </div>
                  {thesis && (
                    <div
                      onClick={() => setThesisOpen((o) => !o)}
                      title={thesisOpen ? "Collapse" : "Show the full thesis"}
                      style={{
                        marginTop: "4px", fontSize: "17px", fontWeight: 600, lineHeight: 1.35,
                        color: "var(--text)", cursor: "pointer",
                        ...(thesisOpen ? {} : { display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }),
                      }}
                    >
                      {thesis.notes || thesis.label}
                    </div>
                  )}
                </div>
                <div className="ws-actions" style={{ display: "flex", gap: "8px", alignItems: "center", flexShrink: 0 }}>
                  <button className="btn phone-only" style={{ marginRight: "auto" }} onClick={() => setDrawerOpen(true)}>☰ Workspaces</button>
                  {theses.length > 1 && (
                    <select
                      value={activeThesisId || ""}
                      onChange={(e) => setActiveThesisId(e.target.value || null)}
                      style={{
                        background: "transparent", border: "1px solid var(--border-strong)", borderRadius: "6px",
                        padding: "5px 8px", fontSize: "12px", cursor: "pointer", maxWidth: "200px",
                      }}
                    >
                      <option value="">All theses</option>
                      {theses.map((t) => (
                        <option key={t.id} value={t.id}>{t.label.slice(0, 40)}</option>
                      ))}
                    </select>
                  )}
                  <button className="btn btn-ghost" onClick={() => handleUpdated()} title="Reload this workspace">↻</button>
                  {workspaceInfo?.preview_only ? <span style={{ color: "var(--text-2)" }}>Read-only preview</span> : <button
                    className="btn btn-primary"
                    onClick={handlePublishToBraid}
                    disabled={publishing}
                    title="Upload this workspace to Braid as one thesis (unsigned), then review and sign it there once"
                  >
                    {publishing ? "Uploading…" : "Publish to Braid"}
                  </button>}
                </div>
              </div>
              {publishMsg && (
                <div style={{ marginTop: "6px", fontSize: "12px", color: publishMsg.ok ? "var(--green)" : "var(--red)" }}>
                  {publishMsg.ok ? <a href={publishMsg.url} target="_blank" rel="noreferrer" style={{ color: "var(--green)" }}>{publishMsg.text}</a> : publishMsg.text}
                </div>
              )}
            </div>
          )}

          {/* Tab bar */}
          <div className="tab-bar" style={{ display: "flex", gap: "22px", padding: "0 28px", borderBottom: "1px solid var(--border)", flexShrink: 0, marginTop: "8px" }}>
            {TABS.map((tab) => (
              <button
                key={tab.key}
                className="nav-tab"
                onClick={() => setPanel(tab.key)}
                aria-current={panel === tab.key ? "page" : undefined}
                style={{ padding: "10px 0 9px" }}
              >
                {tab.label}
                {tab.key === "inspect" && selectedNode && (
                  <span className="tab-detail" style={{ color: "var(--text-3)", fontWeight: 400, marginLeft: "6px", display: "inline-block", maxWidth: "220px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", verticalAlign: "bottom" }}>
                    {selectedNode.label}
                  </span>
                )}
              </button>
            ))}
          </div>

          {/* Tab content */}
          {!currentWorkspace ? (
            <div style={{
              flex: 1, display: "flex", alignItems: "center", justifyContent: "center",
              flexDirection: "column", gap: "12px",
            }}>
              <div style={{ color: "var(--text-3)" }}>No workspace selected</div>
              <button className="btn btn-primary" onClick={() => setShowNewWorkspace(true)}>New workspace</button>
            </div>
          ) : (
            <>
              {/* Summary — always mounted to preserve scroll/state */}
              <div className="pane" style={{
                flex: 1, overflow: "auto",
                padding: "24px 28px 40px",
                display: panel === "summary" ? "block" : "none",
              }}>
                <SummaryPanel
                  workspace={currentWorkspace}
                  activeThesisId={activeThesisId}
                  onThesisChange={(id) => { setActiveThesisId(id); handleUpdated(); }}
                  onSelectNode={handleSelectNode}
                  onUpdated={handleUpdated}
                />
              </div>

              {panel === "learn" && (
                <div className="pane" style={{ flex: 1, overflow: "auto", padding: "24px 28px 48px" }}>
                  <LearnPanel key={JSON.stringify([currentWorkspace, currentBranch, analysisKey])}
                    workspace={currentWorkspace} graph={fullGraph} initialId={activeThesisId}
                    onInspect={handleSelectNode} />
                </div>
              )}
              {/* Graph — also always mounted (the d3 force sim is expensive to restart) */}
              <div style={{
                flex: 1, position: "relative", minWidth: 0,
                display: panel === "graph" ? "block" : "none",
              }}>
                {fullGraph.nodes.length > 0 ? (
                  <Graph
                    nodes={graph.nodes}
                    edges={graph.edges}
                    selectedId={selectedId}
                    highlightIds={highlightIds}
                    onSelectNode={setSelectedId}
                    onOpenNode={handleSelectNode}
                    onSelectDefeater={handleSelectDefeater}
                  />
                ) : (
                  <div style={{
                    height: "100%", display: "flex", alignItems: "center",
                    justifyContent: "center", color: "var(--text-4)", fontSize: "13px",
                  }}>
                    Empty workspace
                  </div>
                )}
                {fullGraph.nodes.length > 0 && (
                  <div style={{ position: "absolute", bottom: "14px", left: "14px", display: "flex", flexDirection: "column", alignItems: "flex-start", gap: "8px" }}>
                    {showLegend && (
                      <div className="legend legend-grid" style={{
                        background: "color-mix(in srgb, var(--surface) 92%, transparent)", backdropFilter: "blur(6px)",
                        border: "1px solid var(--border)", borderRadius: "8px", padding: "12px 14px",
                        display: "grid", gridTemplateColumns: "auto auto auto auto", columnGap: "28px", rowGap: "4px",
                        fontSize: "12px", color: "var(--text-2)",
                      }}>
                        {[
                          ["Role (left bar)", [["▌", "var(--accent)", "Thesis"], ["▌", "var(--blue)", "Claim"], ["▌", "var(--red)", "Objection"], ["▌", "var(--orange)", "Concession"], ["▌", "var(--green)", "Evidence"]]],
                          ["Status (corner dot)", [["●", "var(--green)", "accepted"], ["●", "var(--yellow)", "provisional"], ["●", "var(--red)", "defeated"], ["●", "var(--purple)", "superseded · faded"], ["%", "var(--text-2)", "confidence (→ derived)"]]],
                          ["Edges", [["—", "var(--green)", "supports"], ["—", "var(--yellow)", "assumes"], ["- -", "var(--red)", "rebuts / attacks"], ["- -", "var(--orange)", "concedes"], ["- -", "var(--purple)", "supersedes"]]],
                          ["Defeaters (bottom dots)", [["●", "var(--red)", "active"], ["●", "var(--orange)", "conceded"], ["●", "var(--green)", "answered"], ["┄", "var(--yellow)", "dashed card = asserted"]]],
                        ].map(([title, items]) => (
                          <div key={title} style={{ display: "flex", flexDirection: "column", gap: "3px" }}>
                            <div style={{ fontSize: "11px", color: "var(--text-3)", fontWeight: 500, marginBottom: "2px" }}>{title}</div>
                            {items.map(([g, c, l]) => (
                              <div key={l} style={{ display: "flex", gap: "8px", alignItems: "center", whiteSpace: "nowrap" }}>
                                <span style={{ color: c, width: "12px", textAlign: "center" }}>{g}</span>{l}
                              </div>
                            ))}
                          </div>
                        ))}
                      </div>
                    )}
                    <button className="btn" onClick={() => setShowLegend((s) => !s)}
                      style={{ background: "color-mix(in srgb, var(--surface) 92%, transparent)" }}>
                      {showLegend ? "Hide legend" : "Legend"}
                    </button>
                  </div>
                )}
              </div>

              {/* Inspect */}
              <div className="pane" style={{
                flex: 1, overflow: "auto",
                padding: "20px 28px",
                display: panel === "inspect" ? "block" : "none",
              }}>
                <InspectPanel
                  workspace={currentWorkspace}
                  node={selectedNode}
                  edges={graph.edges}
                  allNodes={graph.nodes}
                  onUpdated={handleUpdated}
                  onSelectNode={handleSelectNode}
                />
              </div>

              {/* Add */}
              <div className="pane" style={{
                flex: 1, overflow: "auto",
                padding: "20px 28px",
                display: panel === "add" ? "block" : "none",
                maxWidth: "560px",
              }}>
                <AddPanel
                  workspace={currentWorkspace}
                  graphNodes={graph.nodes}
                  onAdded={handleUpdated}
                />
              </div>

              {/* Sources — provenance + ingestion */}
              <div className="pane" style={{
                flex: 1, overflow: "auto",
                padding: "20px 28px",
                display: panel === "sources" ? "block" : "none",
              }}>
                <SourcesPanel
                  workspace={currentWorkspace}
                  onSelectNode={handleSelectNode}
                  onUpdated={handleUpdated}
                />
              </div>

              {/* Analysis */}
              <div className="pane" style={{
                flex: 1, overflow: "auto",
                padding: "20px 28px",
                display: panel === "analysis" ? "block" : "none",
              }}>
                <AnalysisPanel
                  key={analysisKey}
                  workspace={currentWorkspace}
                  selectedId={selectedId}
                  onSelectNode={handleSelectNode}
                  onHighlight={setHighlightIds}
                />
              </div>
            </>
          )}
        </div>
      </div>
      </>)}

      {/* Modals */}
      {showNewWorkspace && (
        <NewWorkspaceModal
          onClose={() => setShowNewWorkspace(false)}
          onCreated={(name) => {
            setShowNewWorkspace(false);
            refreshWorkspaceList();
            setCurrentWorkspace(name);
          }}
          setBusy={setBusyMessage}
        />
      )}
      {compareTarget && currentWorkspace && (
        <CompareModal
          workspace={currentWorkspace}
          other={compareTarget}
          mode="compare"
          onClose={() => setCompareTarget(null)}
        />
      )}
      {mergeTarget && currentWorkspace && (
        <CompareModal
          workspace={currentWorkspace}
          other={mergeTarget}
          mode="merge"
          onClose={() => setMergeTarget(null)}
          onMerged={() => {
            setMergeTarget(null);
            handleUpdated();
          }}
          setBusy={setBusyMessage}
        />
      )}
      {busyMessage && (
        <div style={{
          position: "fixed", top: 0, left: 0, right: 0, bottom: 0,
          background: "var(--overlay)", display: "flex", alignItems: "center",
          justifyContent: "center", zIndex: 1000,
        }}>
          <div style={{
            background: "var(--surface)", border: "1px solid var(--border-strong)", borderRadius: "4px",
            padding: "20px 32px", color: "var(--accent)", fontSize: "13px",
            fontFamily: "var(--font-ui)", letterSpacing: "0.04em",
          }}>
            ⟳ {busyMessage}
          </div>
        </div>
      )}
    </div>
  );
}
