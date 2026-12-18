import React from "react";
import ReactDOM from "react-dom/client";
import "./index.css";

// Apply the saved theme (or the system preference) before the first paint.
document.documentElement.dataset.theme = (() => {
  try {
    const saved = localStorage.getItem("episteme.theme");
    if (saved === "light" || saved === "dark") return saved;
  } catch {}
  return window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark";
})();

// The study has its own server. Never mount App or prefetch author data here.
const page = window.location.pathname === "/read" ? import("./components/Reader.jsx")
  : window.location.pathname === "/inquiry" ? import("./components/Inquiry.jsx")
  : window.location.pathname === "/practice" ? import("./components/Practice.jsx")
  : window.location.pathname === "/review" ? import("./components/PeerRoom.jsx")
  : import("./App.jsx");
page.then(({ default: Page }) => ReactDOM.createRoot(document.getElementById("root")).render(<Page />));
