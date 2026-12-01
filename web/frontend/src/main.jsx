import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import "./index.css";

// Apply the saved theme (or the system preference) before the first paint.
document.documentElement.dataset.theme = (() => {
  try {
    const saved = localStorage.getItem("episteme.theme");
    if (saved === "light" || saved === "dark") return saved;
  } catch {}
  return window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark";
})();

ReactDOM.createRoot(document.getElementById("root")).render(<App />);
