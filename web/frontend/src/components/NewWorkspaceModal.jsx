import { useState } from "react";
import * as api from "../api.js";

export default function NewWorkspaceModal({ onClose, onCreated, setBusy }) {
  const [name, setName] = useState("");
  const [thesis, setThesis] = useState("");
  const [error, setError] = useState(null);

  const slugify = (s) =>
    s.toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 50);

  const handleCreate = async () => {
    setError(null);
    const finalName = name.trim() || slugify(thesis.slice(0, 40));
    if (!finalName) {
      setError("Provide a name or thesis text");
      return;
    }
    if (!thesis.trim()) {
      setError("Thesis is required");
      return;
    }

    onClose(); // close modal so the busy overlay shows
    setBusy && setBusy("Generating argument graph (this may take 30-60s)…");

    try {
      // /generate auto-creates the workspace
      await api.generate(finalName, thesis.trim());
      setBusy && setBusy(null);
      onCreated(finalName);
    } catch (err) {
      setBusy && setBusy(null);
      alert(`Generation failed: ${err.message}`);
    }
  };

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
          padding: "20px 24px", width: "540px", maxWidth: "92vw",
          fontFamily: "var(--font-ui)", color: "var(--text)",
        }}>
        <div style={{
          fontSize: "12px", letterSpacing: "0.08em", color: "var(--accent)",
          textTransform: "uppercase", marginBottom: "16px",
        }}>
          New Workspace
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          <div>
            <label style={{ fontSize: "11px", color: "var(--text-3)", letterSpacing: "0.04em", textTransform: "uppercase" }}>
              Name (optional)
            </label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={thesis ? slugify(thesis.slice(0, 40)) : "my-thesis"}
              style={{
                width: "100%", background: "var(--surface)", border: "1px solid var(--border)",
                borderRadius: "3px", color: "var(--text)", padding: "8px 10px",
                fontSize: "13px", fontFamily: "var(--font-ui)",
                outline: "none", marginTop: "4px", boxSizing: "border-box",
              }}
            />
            <div style={{ fontSize: "11px", color: "var(--text-4)", marginTop: "2px" }}>
              Slug from thesis if blank.
            </div>
          </div>

          <div>
            <label style={{ fontSize: "11px", color: "var(--text-3)", letterSpacing: "0.04em", textTransform: "uppercase" }}>
              Thesis Statement
            </label>
            <textarea
              value={thesis}
              onChange={(e) => setThesis(e.target.value)}
              placeholder="What do you want to argue?"
              rows={6}
              style={{
                width: "100%", background: "var(--surface)", border: "1px solid var(--border)",
                borderRadius: "3px", color: "var(--text)", padding: "8px 10px",
                fontSize: "13px", fontFamily: "var(--font-ui)",
                outline: "none", marginTop: "4px", boxSizing: "border-box",
                resize: "vertical", lineHeight: "1.5",
              }}
            />
          </div>

          {error && (
            <div style={{ fontSize: "12px", color: "var(--red)" }}>{error}</div>
          )}

          <div style={{ display: "flex", gap: "8px", marginTop: "8px" }}>
            <button
              onClick={handleCreate}
              disabled={!thesis.trim()}
              style={{
                flex: 1,
                background: thesis.trim() ? "var(--accent)" : "var(--border)",
                color: thesis.trim() ? "var(--bg)" : "var(--text-3)",
                border: "none", borderRadius: "3px", padding: "10px",
                fontSize: "13px", cursor: thesis.trim() ? "pointer" : "default",
                fontFamily: "var(--font-ui)", fontWeight: 600,
                letterSpacing: "0.04em",
              }}
            >
              GENERATE
            </button>
            <button
              onClick={onClose}
              style={{
                background: "transparent", border: "1px solid var(--border-strong)",
                color: "var(--text-2)", borderRadius: "3px", padding: "10px 16px",
                fontSize: "13px", cursor: "pointer",
                fontFamily: "var(--font-ui)",
                letterSpacing: "0.04em",
              }}
            >
              CANCEL
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
