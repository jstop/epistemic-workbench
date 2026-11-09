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
      position: "fixed", inset: 0, background: "rgba(0,0,0,0.7)",
      display: "flex", alignItems: "center", justifyContent: "center",
      zIndex: 1000,
    }} onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "#141417", border: "1px solid #34343b", borderRadius: "4px",
          padding: "20px 24px", width: "540px", maxWidth: "92vw",
          fontFamily: "var(--font-ui)", color: "#e4e4e7",
        }}>
        <div style={{
          fontSize: "12px", letterSpacing: "0.08em", color: "#e58a5c",
          textTransform: "uppercase", marginBottom: "16px",
        }}>
          New Workspace
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          <div>
            <label style={{ fontSize: "11px", color: "#75757f", letterSpacing: "0.04em", textTransform: "uppercase" }}>
              Name (optional)
            </label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={thesis ? slugify(thesis.slice(0, 40)) : "my-thesis"}
              style={{
                width: "100%", background: "#18181b", border: "1px solid #27272c",
                borderRadius: "3px", color: "#e4e4e7", padding: "8px 10px",
                fontSize: "13px", fontFamily: "var(--font-ui)",
                outline: "none", marginTop: "4px", boxSizing: "border-box",
              }}
            />
            <div style={{ fontSize: "11px", color: "#5b5b64", marginTop: "2px" }}>
              Slug from thesis if blank.
            </div>
          </div>

          <div>
            <label style={{ fontSize: "11px", color: "#75757f", letterSpacing: "0.04em", textTransform: "uppercase" }}>
              Thesis Statement
            </label>
            <textarea
              value={thesis}
              onChange={(e) => setThesis(e.target.value)}
              placeholder="What do you want to argue?"
              rows={6}
              style={{
                width: "100%", background: "#18181b", border: "1px solid #27272c",
                borderRadius: "3px", color: "#e4e4e7", padding: "8px 10px",
                fontSize: "13px", fontFamily: "var(--font-ui)",
                outline: "none", marginTop: "4px", boxSizing: "border-box",
                resize: "vertical", lineHeight: "1.5",
              }}
            />
          </div>

          {error && (
            <div style={{ fontSize: "12px", color: "#e27f7f" }}>{error}</div>
          )}

          <div style={{ display: "flex", gap: "8px", marginTop: "8px" }}>
            <button
              onClick={handleCreate}
              disabled={!thesis.trim()}
              style={{
                flex: 1,
                background: thesis.trim() ? "#e58a5c" : "#27272c",
                color: thesis.trim() ? "#111113" : "#75757f",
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
                background: "transparent", border: "1px solid #34343b",
                color: "#a1a1aa", borderRadius: "3px", padding: "10px 16px",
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
