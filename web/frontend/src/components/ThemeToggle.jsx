import { useState } from "react";

// Light / dark switch. main.jsx sets the initial theme before the first paint.
export function ThemeToggle() {
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme || "dark");
  const next = theme === "dark" ? "light" : "dark";
  const flip = () => {
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("episteme.theme", next); } catch {}
    setTheme(next);
  };
  return (
    <button className="nav-tab" onClick={flip} title={`Switch to ${next} mode`} aria-label={`Switch to ${next} mode`}
      style={{ fontSize: "15px", lineHeight: 1, padding: "14px 2px 12px" }}>
      {theme === "dark" ? "☀" : "☾"}
    </button>
  );
}
