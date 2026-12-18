import { useEffect, useRef, useState } from "react";
import "./Lesson.css";

export function Citation({ step, onInspect }) {
  if (step.position) return <div className="lr-citation">
    <strong>{step.section}</strong>
    <blockquote>“{step.position.text}”</blockquote>
    <p>{step.position.status}</p>
    <details><summary>Argument record</summary><code>{step.position.reference}</code></details>
  </div>;
  const e = step.evidence;
  return <div className="lr-citation">
    <a href={e.url} target="_blank" rel="noreferrer">{step.section} ↗</a>
    <blockquote>“{e.quote}”</blockquote>
    <details>
      <summary>Source record</summary>
      <p>Excerpt stored in the library. The link opens the source as it appears today.</p>
      {e.actor && <div>Recorded by {e.actor} · {e.recorded_at.slice(0, 10)}</div>}
      <code>{e.evidence_id}</code>
      <div>Claim fingerprint</div><code>{step.hash}</code>
      {onInspect && <div className="lr-actions">
        <button onClick={() => onInspect(step.claim)}>Inspect claim</button>
        <button onClick={() => onInspect(e.node)}>Inspect source</button>
      </div>}
    </details>
  </div>;
}

function Brief({ reading: r, onInspect }) {
  const heading = id => r.steps.find(s => s.claim === id).heading;
  return <article className="lr-brief">
    <p>{r.crux}</p>
    {r.steps.map(s => <p key={s.claim}>{s.explanation} {s.scope} {s.evidence &&
      <a target="_blank" rel="noreferrer" href={s.evidence.url}>{s.section} ↗</a>}</p>)}
    <h2>Worked examples</h2>
    {r.cases.map(c => <p key={c.label}><strong>{c.facts}</strong>{" "}
      {c.cells.map((v, i) => <span key={i}>{heading(r.compare[i])} ({v.result.toLowerCase()}). {v.why} </span>)}
    </p>)}
    <p className="lr-muted">{comparisonNote(r)}</p>
    <p>{r.alternative}</p><p>{r.open}</p>
    <h2>{r.steps.some(s => s.position) ? "Argument excerpts" : "Source excerpts"}</h2>
    {r.steps.map(s => <Citation key={s.claim} step={s} onInspect={onInspect} />)}
  </article>;
}

function comparisonNote(r) {
  if (!r.contrast.length) return "These examples leave at least two alternatives indistinguishable.";
  const labels = r.contrast.map(i => r.cases[i].label).join(" and ");
  return `The smallest set here that distinguishes all the alternatives is ${labels}.`;
}

function Comparison({ reading: r, go, index, select }) {
  const example = r.cases[index];
  return <>
    <h2>What changes the outcome?</h2>
    <p>{r.alternative}</p>
    <div className="lr-actions" role="group" aria-label="Choose an example">
      {r.cases.map((c, i) => <button key={i} aria-pressed={i === index} onClick={() => select(i)}>{c.label}</button>)}
    </div>
    <div aria-live="polite">
      <p><strong>{example.facts}</strong></p>
      {example.cells.map((v, i) => {
        const step = r.steps.find(s => s.claim === r.compare[i]);
        return <div key={step.claim} className="lr-outcome">
          <button className="lr-link" onClick={() => go(step.claim)}>{step.heading} ↗</button>
          <b>{v.result}</b><span>{v.why}</span>
        </div>;
      })}
    </div>
    <p className="lr-muted">{comparisonNote(r)}</p>
  </>;
}

// Put the chosen topic and its prerequisites first. Keep the remaining
// topics available so both formats still cover the entire reading.
function readingPath(steps, goal) {
  if (!goal) return steps;
  const needed = new Set([goal]);
  for (const s of [...steps].reverse()) {
    if (needed.has(s.claim)) s.requires.forEach(id => needed.add(id));
  }
  return [...steps.filter(s => needed.has(s.claim)), ...steps.filter(s => !needed.has(s.claim))];
}

function Network({ reading: r, onInspect, onCheck, onDiscuss, initialClaim }) {
  const [index, select] = useState(Math.max(0, r.steps.findIndex(s => s.claim === initialClaim)));
  const [goal, prioritize] = useState("");
  const [example, choose] = useState(r.contrast[0] ?? 0);
  const article = useRef(null);
  const steps = readingPath(r.steps, goal);
  const n = steps.length;
  const labels = [...steps.map(s => s.heading), "Try a change", "What’s unresolved?"];
  const step = steps[index];
  const byId = id => steps.findIndex(s => s.claim === id);
  const go = id => select(byId(id));
  const open = index === n + 1;
  useEffect(() => {
    if (article.current.getBoundingClientRect().top < 0) {
      article.current.scrollIntoView({ block: "start" });
    }
  }, [index]);
  return <div className="lr-network">
    <div>
      <nav aria-label="Explore the reasoning">
        {labels.map((label, i) => <button key={i} aria-current={index === i ? "step" : undefined}
          onClick={() => select(i)}><span>{i + 1}</span>{label}</button>)}
      </nav>
      <details className="lr-focus">
        <summary>Choose a focus</summary>
        <label>Move this topic and its prerequisites to the start
          <select value={goal} onChange={e => { prioritize(e.target.value); select(0); }}>
            <option value="">Default order</option>
            {r.steps.map(s => <option key={s.claim} value={s.claim}>{s.heading}</option>)}
          </select>
        </label>
      </details>
    </div>
    <article ref={article} className="lr-sheet" aria-label="Selected topic" aria-live="polite">
      {step ? <>
        <h2>{step.heading}</h2>
        <p className="lr-lead">{step.explanation}</p>
        <Citation key={step.claim} step={step} onInspect={onInspect} />
        <p>{step.scope}</p>
        {onDiscuss && <button className="lr-link" onClick={() => onDiscuss(step.claim)}>Examine this claim and its history →</button>}
        {step.requires.length > 0 && <div className="lr-dep">Builds on {step.requires.map(id =>
          <button className="lr-link" key={id} onClick={() => go(id)}>{steps[byId(id)].heading}</button>)}</div>}
      </> : open ? <>
        <h2>What’s unresolved?</h2>
        <p className="lr-lead">{r.open}</p>
        {onCheck && <p>Which claim would you challenge? In the assessment you can propose a correction and identify the evidence that would settle it.</p>}
        {onDiscuss && <p>Open Examine claims to see the objections and how other readers responded.</p>}
      </> : <Comparison reading={r} go={go} index={example} select={choose} />}
      <div className="lr-actions lr-next">
        {index > 0 && <button onClick={() => select(index - 1)}>← Back</button>}
        {!open ? <button className="lr-primary" onClick={() => select(index + 1)}>{labels[index + 1]} →</button>
          : onCheck && <button className="lr-primary" onClick={onCheck}>Check understanding →</button>}
      </div>
    </article>
  </div>;
}

export default function Lesson({ reading, condition, onInspect, onCheck, onDiscuss, initialClaim }) {
  return <div className="lesson">
    <div className="lr-tag">{reading.topic}</div>
    <h1>{reading.title}</h1>
    <p className="lr-lead">{reading.intro}</p>
    {condition === "A" ? <Brief reading={reading} onInspect={onInspect} /> : <>
      <p className="lr-crux">{reading.crux}</p>
      <Network reading={reading} onCheck={onCheck} onInspect={onInspect} onDiscuss={onDiscuss} initialClaim={initialClaim} />
    </>}
    <footer>{reading.basis} {reading.editor && <>Guide by {reading.editor}. </>}<span>Edition {reading.edition.slice(0, 10)}</span></footer>
    {condition === "A" && onCheck && <button className="lr-primary" onClick={onCheck}>Check understanding →</button>}
  </div>;
}
