import { useEffect, useState } from "react";
import { getLesson } from "../api.js";
import ReadingTrail from "./ReadingTrail.jsx";
import Lesson from "./Lesson.jsx";

export default function LearnPanel({ workspace, ...trail }) {
  const [preview, setPreview] = useState();
  const [error, setError] = useState("");
  const [mode, select] = useState("B");
  useEffect(() => {
    let active = true;
    getLesson(workspace).then(value => { if (active) setPreview(value); })
      .catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [workspace]);
  if (preview === undefined && !error) return <p>Opening investigation…</p>;
  return <>
    {error && <p role="alert">{error}</p>}
    {preview && <div className="lesson lr-actions lr-preview">
      {Object.entries({ B: "Guided reading", A: "Written brief", graph: "Full investigation" }).map(([key, label]) =>
        <button key={key} aria-pressed={key === mode} onClick={() => select(key)}>{label}</button>)}
      {/^https?:\/\//.test(preview.reader) && <a href={preview.reader} target="_blank" rel="noreferrer">Open reader ↗</a>}
      {/^https?:\/\//.test(preview.practice) && <a href={preview.practice} target="_blank" rel="noreferrer">Private practice ↗</a>}
      {/^https?:\/\//.test(preview.review) && <a href={preview.review} target="_blank" rel="noreferrer">Peer review ↗</a>}
    </div>}
    {!preview || mode === "graph"
      ? <ReadingTrail {...trail} />
      : <Lesson reading={preview.reading} condition={mode} onInspect={trail.onInspect} />}
  </>;
}
