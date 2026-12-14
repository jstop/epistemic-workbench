import { useState } from "react";

const COLOR_BG = "var(--bg-2)";
const COLOR_BORDER = "var(--line-soft)";
const COLOR_TEXT = "var(--text-2)";
const COLOR_TEXT_DIM = "var(--text-3)";
const COLOR_TEXT_BRIGHT = "var(--text)";
const COLOR_ACCENT = "var(--accent)";
const COLOR_BRANCH = "var(--purple)";

function btn(extra = {}) {
  return {
    background: "transparent",
    border: "1px solid var(--border-strong)",
    borderRadius: "6px",
    color: COLOR_TEXT,
    padding: "3px 8px",
    fontSize: "12px",
    cursor: "pointer",
    ...extra,
  };
}

const SORT_KEY = "epist.workspaceSort";

function formatUpdated(seconds) {
  const d = new Date(seconds * 1000);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(undefined, {
    month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }),
  });
}

export default function WorkspaceSidebar({
  open,
  onClose,
  workspaces,
  currentWorkspace,
  branches,
  currentBranch,
  onSelectWorkspace,
  onSwitchBranch,
  onFork,
  onCompare,
  onMerge,
  onNew,
  onRefresh,
  onArchive,
}) {
  const [forkInput, setForkInput] = useState("");
  const [showFork, setShowFork] = useState(false);
  const [filter, setFilter] = useState("");
  const [showArchived, setShowArchived] = useState(false);

  const [sort, setSort] = useState(() => {
    try { return localStorage.getItem(SORT_KEY) === "name" ? "name" : "recent"; }
    catch { return "recent"; }
  });
  const changeSort = (value) => {
    setSort(value);
    try { localStorage.setItem(SORT_KEY, value); } catch { /* not persisted */ }
  };

  const archivedCount = workspaces.filter((w) => w.archived).length;
  const visible = workspaces.filter((w) => {
    if (w.archived && !showArchived && w.name !== currentWorkspace) return false;
    if (!filter.trim()) return true;
    const f = filter.toLowerCase();
    return w.name.toLowerCase().includes(f) || (w.thesis_text || "").toLowerCase().includes(f);
  });
  // The API lists by name; sort is stable, so ties stay alphabetical.
  if (sort === "recent") visible.sort((a, b) => (b.updated_at || 0) - (a.updated_at || 0));

  const handleFork = (e) => {
    e.preventDefault();
    if (!forkInput.trim()) return;
    onFork(forkInput.trim());
    setForkInput("");
    setShowFork(false);
  };

  return (
    <div className={`sidebar${open ? " open" : ""}`} style={{
      width: "280px",
      borderRight: `1px solid ${COLOR_BORDER}`,
      background: COLOR_BG,
      display: "flex",
      flexDirection: "column",
      flexShrink: 0,
      overflow: "hidden",
    }}>
      {/* Workspaces section */}
      <div style={{
        padding: "10px 12px",
        borderBottom: `1px solid ${COLOR_BORDER}`,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        flexShrink: 0,
      }}>
        <span style={{
          fontSize: "12px",
          fontWeight: 500,
          color: COLOR_TEXT,
        }}>
          Workspaces <span style={{ color: COLOR_TEXT_DIM, fontWeight: 400 }}>{visible.length}{archivedCount && !showArchived ? ` · ${archivedCount} archived` : ""}</span>
        </span>
        <div style={{ display: "flex", gap: "4px" }}>
          <button onClick={onRefresh} style={btn()}>↻</button>
          <button
            onClick={onNew}
            style={btn({
              border: `1px solid color-mix(in srgb, ${COLOR_ACCENT} 53%, transparent)`,
              color: COLOR_ACCENT,
            })}
          >
            + New
          </button>
          <button className="phone-only" onClick={onClose} aria-label="Close workspace list" style={btn()}>✕</button>
        </div>
      </div>

      {/* Search + archived toggle */}
      <div style={{ padding: "6px 8px", borderBottom: `1px solid ${COLOR_BORDER}`, display: "flex", gap: "4px", flexShrink: 0 }}>
        <input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter by name or thesis…"
          style={{
            flex: 1, background: "var(--surface)", border: "1px solid var(--border)", borderRadius: "6px",
            color: COLOR_TEXT_BRIGHT, padding: "5px 8px", fontSize: "12px",
            fontFamily: "var(--font-ui)", outline: "none", minWidth: 0,
          }}
        />
        <select
          value={sort}
          onChange={(e) => changeSort(e.target.value)}
          aria-label="Sort workspaces"
          title="Sort workspaces"
          style={btn({ padding: "3px 4px", fontFamily: "var(--font-ui)" })}
        >
          <option value="recent">Recent</option>
          <option value="name">Name</option>
        </select>
        {archivedCount > 0 && (
          <button onClick={() => setShowArchived(!showArchived)} title="Show archived workspaces"
            style={btn({ color: showArchived ? COLOR_ACCENT : COLOR_TEXT_DIM, borderColor: showArchived ? COLOR_ACCENT : "var(--border-strong)" })}>
            ▤
          </button>
        )}
      </div>

      {/* Workspace list */}
      <div style={{ flex: 1, overflow: "auto" }}>
        {visible.length === 0 && workspaces.length > 0 && (
          <div style={{ padding: "20px 12px", color: COLOR_TEXT_DIM, fontSize: "12px", textAlign: "center" }}>
            No match.
          </div>
        )}
        {workspaces.length === 0 && (
          <div style={{
            padding: "20px 12px",
            color: COLOR_TEXT_DIM,
            fontSize: "12px",
            textAlign: "center",
          }}>
            No workspaces yet. Click + New.
          </div>
        )}
        {visible.map((w) => {
          const isCurrent = w.name === currentWorkspace;
          return (
            <div
              key={w.name}
              onClick={() => onSelectWorkspace(w.name)}
              style={{
                padding: "8px 12px",
                borderBottom: "1px solid var(--surface)",
                cursor: "pointer",
                background: isCurrent ? "var(--surface)" : "transparent",
                borderLeft: isCurrent ? `2px solid ${COLOR_ACCENT}` : "2px solid transparent",
              }}
            >
              <div style={{
                fontSize: "12px",
                color: isCurrent ? COLOR_ACCENT : (w.archived ? COLOR_TEXT_DIM : COLOR_TEXT_BRIGHT),
                fontWeight: isCurrent ? 600 : 400,
                marginBottom: "2px",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
                display: "flex", alignItems: "center", gap: "6px",
              }}>
                <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis" }}>{w.archived ? "▤ " : ""}{w.name}</span>
                {isCurrent && onArchive && (
                  <button
                    onClick={(e) => { e.stopPropagation(); onArchive(w.name, !w.archived); }}
                    title={w.archived ? "Unarchive" : "Archive (hide from the list; nothing is deleted)"}
                    style={btn({ padding: "1px 4px", fontSize: "10px" })}
                  >
                    {w.archived ? "unarchive" : "archive"}
                  </button>
                )}
              </div>
              {w.thesis_text && (
                <div style={{
                  fontSize: "11px",
                  color: COLOR_TEXT_DIM,
                  lineHeight: "1.3",
                  display: "-webkit-box",
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: "vertical",
                  overflow: "hidden",
                }}>
                  {w.thesis_text.slice(0, 100)}
                </div>
              )}
              <div style={{
                fontSize: "10px",
                color: "var(--text-4)",
                marginTop: "3px",
                display: "flex",
                gap: "8px",
              }}>
                <span>{w.claims}c · {w.evidence}e · {w.arguments}a</span>
                {w.is_git && w.branch && w.branch !== "master" && w.branch !== "main" && (
                  <span style={{ color: COLOR_BRANCH }}>⎇ {w.branch}</span>
                )}
                {w.updated_at && (
                  <span style={{ marginLeft: "auto" }} title={`Last updated ${new Date(w.updated_at * 1000).toLocaleString()}`}>
                    {formatUpdated(w.updated_at)}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Branches section (only shown when a workspace is selected) */}
      {currentWorkspace && branches.length > 0 && (
        <div style={{
          borderTop: `1px solid ${COLOR_BORDER}`,
          flexShrink: 0,
          maxHeight: "40%",
          display: "flex",
          flexDirection: "column",
        }}>
          <div style={{
            padding: "10px 12px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}>
            <span style={{
              fontSize: "11px",
              letterSpacing: "0.06em",
              color: COLOR_TEXT_DIM,
              textTransform: "uppercase",
            }}>
              Branches ({branches.length})
            </span>
            <button
              onClick={() => setShowFork(!showFork)}
              style={btn({ color: COLOR_BRANCH, borderColor: `color-mix(in srgb, ${COLOR_BRANCH} 40%, transparent)` })}
            >
              + Fork
            </button>
          </div>

          {showFork && (
            <form onSubmit={handleFork} style={{ padding: "0 12px 8px" }}>
              <input
                type="text"
                value={forkInput}
                onChange={(e) => setForkInput(e.target.value)}
                placeholder="fork-name"
                autoFocus
                style={{
                  width: "100%",
                  background: "var(--surface)",
                  border: "1px solid var(--border-strong)",
                  borderRadius: "3px",
                  color: COLOR_TEXT_BRIGHT,
                  padding: "4px 6px",
                  fontSize: "12px",
                  fontFamily: "var(--font-ui)",
                  outline: "none",
                  boxSizing: "border-box",
                }}
              />
              <div style={{ display: "flex", gap: "4px", marginTop: "4px" }}>
                <button
                  type="submit"
                  style={btn({
                    background: `color-mix(in srgb, ${COLOR_BRANCH} 13%, transparent)`,
                    border: `1px solid ${COLOR_BRANCH}`,
                    color: COLOR_BRANCH,
                    flex: 1,
                  })}
                >
                  Create
                </button>
                <button
                  type="button"
                  onClick={() => { setShowFork(false); setForkInput(""); }}
                  style={btn({ flex: 1 })}
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          <div style={{ overflow: "auto", paddingBottom: "8px" }}>
            {branches.map((b) => {
              const isCurrent = b.is_current;
              return (
                <div
                  key={b.name}
                  style={{
                    padding: "6px 12px",
                    fontSize: "12px",
                    background: isCurrent ? "var(--surface)" : "transparent",
                    borderLeft: isCurrent ? `2px solid ${COLOR_BRANCH}` : "2px solid transparent",
                  }}
                >
                  <div style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "4px",
                  }}>
                    <span style={{
                      color: isCurrent ? COLOR_BRANCH : COLOR_TEXT,
                      fontWeight: isCurrent ? 600 : 400,
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      flex: 1,
                    }}>
                      {isCurrent ? "→ " : "  "}{b.name}
                    </span>
                    {b.commits_ahead > 0 && (
                      <span style={{ fontSize: "10px", color: "var(--text-3b)" }}>
                        +{b.commits_ahead}
                      </span>
                    )}
                  </div>
                  {!isCurrent && (
                    <div style={{ display: "flex", gap: "3px", marginTop: "3px" }}>
                      <button
                        onClick={() => onSwitchBranch(b.name)}
                        style={btn({ flex: 1 })}
                      >
                        Switch
                      </button>
                      <button
                        onClick={() => onCompare(b.name)}
                        style={btn({ flex: 1 })}
                      >
                        Diff
                      </button>
                      <button
                        onClick={() => onMerge(b.name)}
                        style={btn({
                          flex: 1,
                          background: `color-mix(in srgb, ${COLOR_BRANCH} 9%, transparent)`,
                          color: COLOR_BRANCH,
                          borderColor: `color-mix(in srgb, ${COLOR_BRANCH} 27%, transparent)`,
                        })}
                      >
                        Merge
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
