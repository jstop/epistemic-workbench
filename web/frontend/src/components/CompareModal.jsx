import { useState, useEffect } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import * as api from "../api.js";

const markdownStyles = {
  fontSize: "13px",
  lineHeight: "1.6",
  color: "var(--text-1)",
  fontFamily: "var(--font-ui)",
};

const markdownComponents = {
  h1: ({ node, ...props }) => (
    <h1 style={{ fontSize: "14px", color: "var(--accent)", marginTop: "16px", marginBottom: "8px",
      letterSpacing: "0.04em", textTransform: "uppercase", borderBottom: "1px solid var(--border-strong)",
      paddingBottom: "4px" }} {...props} />
  ),
  h2: ({ node, ...props }) => (
    <h2 style={{ fontSize: "13px", color: "var(--purple)", marginTop: "14px", marginBottom: "6px",
      letterSpacing: "0.04em", textTransform: "uppercase" }} {...props} />
  ),
  h3: ({ node, ...props }) => (
    <h3 style={{ fontSize: "13px", color: "var(--text-2)", marginTop: "10px", marginBottom: "4px" }} {...props} />
  ),
  p: ({ node, ...props }) => (
    <p style={{ margin: "6px 0", color: "var(--text-1)" }} {...props} />
  ),
  ul: ({ node, ...props }) => (
    <ul style={{ paddingLeft: "18px", margin: "4px 0" }} {...props} />
  ),
  li: ({ node, ...props }) => (
    <li style={{ margin: "2px 0", fontSize: "13px", color: "var(--text-1b)" }} {...props} />
  ),
  strong: ({ node, ...props }) => (
    <strong style={{ color: "var(--text)", fontWeight: 600 }} {...props} />
  ),
  em: ({ node, ...props }) => (
    <em style={{ color: "var(--text-2)", fontStyle: "italic" }} {...props} />
  ),
  blockquote: ({ node, ...props }) => (
    <blockquote style={{
      borderLeft: "3px solid var(--accent)", paddingLeft: "10px", margin: "8px 0",
      color: "var(--text-1)", fontStyle: "italic",
    }} {...props} />
  ),
  table: ({ node, ...props }) => (
    <table style={{
      borderCollapse: "collapse", margin: "8px 0", fontSize: "12px",
      width: "100%",
    }} {...props} />
  ),
  th: ({ node, ...props }) => (
    <th style={{
      border: "1px solid var(--border-strong)", padding: "4px 8px",
      textAlign: "left", color: "var(--accent)", background: "var(--surface)",
      fontWeight: 600,
    }} {...props} />
  ),
  td: ({ node, ...props }) => (
    <td style={{
      border: "1px solid var(--border-strong)", padding: "4px 8px",
      color: "var(--text-1)",
    }} {...props} />
  ),
  code: ({ node, inline, ...props }) =>
    inline ? (
      <code style={{
        background: "var(--surface)", padding: "1px 4px", borderRadius: "2px",
        color: "var(--purple)", fontSize: "12px",
      }} {...props} />
    ) : (
      <code {...props} />
    ),
  del: ({ node, ...props }) => (
    <del style={{ color: "var(--text-3b)", textDecoration: "line-through" }} {...props} />
  ),
};

export default function CompareModal({ workspace, other, mode, onClose, onMerged, setBusy }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [mergeMode, setMergeMode] = useState("synthesize");
  const [merging, setMerging] = useState(false);
  const [mergeResult, setMergeResult] = useState(null);

  useEffect(() => {
    if (mode === "compare") {
      setLoading(true);
      api.compareBranches(workspace, other)
        .then(setData)
        .catch((err) => setError(err.message))
        .finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspace, other, mode]);

  const runMerge = async () => {
    setMerging(true);
    setError(null);
    if (mergeMode === "synthesize") {
      setBusy && setBusy("Synthesizing forks (this may take 30-60s)…");
    }
    try {
      const result = await api.mergeBranches(workspace, other, mergeMode);
      setMergeResult(result);
      setBusy && setBusy(null);
      if (mergeMode === "pick") {
        if (onMerged) onMerged();
      }
    } catch (err) {
      setBusy && setBusy(null);
      setError(err.message);
    } finally {
      setMerging(false);
    }
  };

  const title = mode === "compare"
    ? `Compare with ${other}`
    : `Merge ${other} into current`;

  const markdown = mergeResult?.markdown || data?.markdown;

  return (
    <div style={{
      position: "fixed", inset: 0, background: "var(--overlay)",
      display: "flex", alignItems: "center", justifyContent: "center",
      zIndex: 1000,
    }} onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "var(--bg-2)", border: "1px solid var(--border-strong)", borderRadius: "4px",
          width: "780px", maxWidth: "92vw", maxHeight: "85vh",
          display: "flex", flexDirection: "column",
          fontFamily: "var(--font-ui)", color: "var(--text)",
        }}
      >
        {/* Header */}
        <div style={{
          padding: "14px 20px",
          borderBottom: "1px solid var(--border-strong)",
          display: "flex", alignItems: "center", justifyContent: "space-between",
          flexShrink: 0,
        }}>
          <div style={{
            fontSize: "12px", letterSpacing: "0.08em",
            color: mode === "merge" ? "var(--purple)" : "var(--accent)",
            textTransform: "uppercase",
          }}>
            {title}
          </div>
          <button
            onClick={onClose}
            style={{
              background: "transparent", border: "1px solid var(--border-strong)",
              color: "var(--text-2)", borderRadius: "3px", padding: "4px 10px",
              fontSize: "12px", cursor: "pointer",
              fontFamily: "var(--font-ui)",
            }}
          >
            ✕ Close
          </button>
        </div>

        {/* Body */}
        <div style={{ flex: 1, overflow: "auto", padding: "16px 20px" }}>
          {loading && (
            <div style={{ color: "var(--text-3b)", fontSize: "13px", textAlign: "center", padding: "30px" }}>
              Loading…
            </div>
          )}
          {error && (
            <div style={{ color: "var(--red)", fontSize: "13px", padding: "12px" }}>
              {error}
            </div>
          )}

          {mode === "merge" && !mergeResult && !merging && (
            <div style={{ marginBottom: "20px" }}>
              <div style={{ fontSize: "12px", color: "var(--text-2)", marginBottom: "10px" }}>
                Choose merge mode:
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                <label style={{
                  display: "flex", alignItems: "flex-start", gap: "8px",
                  padding: "10px", background: "var(--surface)", borderRadius: "3px",
                  border: `1px solid ${mergeMode === "synthesize" ? "var(--purple)" : "var(--border)"}`,
                  cursor: "pointer",
                }}>
                  <input
                    type="radio"
                    checked={mergeMode === "synthesize"}
                    onChange={() => setMergeMode("synthesize")}
                    style={{ marginTop: "2px" }}
                  />
                  <div>
                    <div style={{ fontSize: "13px", color: "var(--purple)", fontWeight: 600 }}>
                      Synthesize
                    </div>
                    <div style={{ fontSize: "12px", color: "var(--text-2)", marginTop: "2px" }}>
                      Use the LLM to synthesize a new thesis incorporating the strongest insights
                      from both forks. Creates a new <code>merge/...</code> branch with a regenerated
                      argument graph. ~30-60s.
                    </div>
                  </div>
                </label>
                <label style={{
                  display: "flex", alignItems: "flex-start", gap: "8px",
                  padding: "10px", background: "var(--surface)", borderRadius: "3px",
                  border: `1px solid ${mergeMode === "pick" ? "var(--purple)" : "var(--border)"}`,
                  cursor: "pointer",
                }}>
                  <input
                    type="radio"
                    checked={mergeMode === "pick"}
                    onChange={() => setMergeMode("pick")}
                    style={{ marginTop: "2px" }}
                  />
                  <div>
                    <div style={{ fontSize: "13px", color: "var(--purple)", fontWeight: 600 }}>
                      Pick wholesale
                    </div>
                    <div style={{ fontSize: "12px", color: "var(--text-2)", marginTop: "2px" }}>
                      Adopt the source fork wholesale. The current branch is left as-is in git
                      history; you switch to the source branch.
                    </div>
                  </div>
                </label>
              </div>
              <button
                onClick={runMerge}
                style={{
                  marginTop: "12px",
                  background: "color-mix(in srgb, var(--purple) 13%, transparent)",
                  border: "1px solid var(--purple)",
                  color: "var(--purple)",
                  borderRadius: "3px", padding: "10px 16px",
                  fontSize: "13px", cursor: "pointer",
                  fontFamily: "var(--font-ui)",
                  letterSpacing: "0.04em", textTransform: "uppercase",
                  width: "100%",
                }}
              >
                Run Merge
              </button>
            </div>
          )}

          {merging && (
            <div style={{ color: "var(--purple)", fontSize: "13px", textAlign: "center", padding: "30px" }}>
              ⟳ Synthesizing…
            </div>
          )}

          {markdown && (
            <div style={markdownStyles}>
              <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
                {markdown}
              </ReactMarkdown>
            </div>
          )}

          {mode === "merge" && mergeResult && (
            <button
              onClick={() => { onMerged && onMerged(); }}
              style={{
                marginTop: "16px",
                background: "color-mix(in srgb, var(--purple) 13%, transparent)",
                border: "1px solid var(--purple)",
                color: "var(--purple)",
                borderRadius: "3px", padding: "10px 16px",
                fontSize: "13px", cursor: "pointer",
                fontFamily: "var(--font-ui)",
                letterSpacing: "0.04em", textTransform: "uppercase",
                width: "100%",
              }}
            >
              ✓ Done — refresh workspace
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
