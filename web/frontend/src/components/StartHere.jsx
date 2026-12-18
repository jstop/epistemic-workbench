import { useEffect, useRef, useState } from "react";
import { Citation } from "./Lesson.jsx";
import "./StartHere.css";

// All demo entry points share the same invitation. No practice or study
// session starts when someone reads the example.
export function StartHere({ href, invitation, children }) {
  return <section className="first-home">
    <h1>Welcome to Episteme</h1>
    <p className="first-lead">Someone spends weeks looking into a question and gives you their answer in a sentence. How do you know if they got it right?</p>
    <p>Episteme lets you follow their reasoning, check the evidence and decide for yourself.</p>
    <div className="first-invitation">
      <h2>A short example</h2>
      <p>{invitation}</p>
      <div className="first-start">
        <a className="lr-primary" href={href}>Start here <span aria-hidden="true">→</span></a>
        <span>Just read along. No sign-in or quiz.</span>
      </div>
    </div>
    {children && <div className="first-more">{children}</div>}
  </section>;
}

function Groups({ groups }) {
  return <ul className="first-groups">
    {groups.map(({ count, label }, i) => <li key={i}>
      <span aria-hidden="true">{Array.from({ length: count }, (_, j) => <i key={j} />)}</span>
      <b>{count}</b> {label}
    </li>)}
  </ul>;
}

function Compare({ story, reading, view, setView }) {
  const interpretation = story.views[view];
  const source = reading.steps.find(step => step.claim === interpretation.claim);
  return <>
    <p>{story.pivot_text}</p>
    <div className="lr-actions" role="group" aria-label="Compare interpretations">
      {story.views.map((v, i) => <button key={v.claim} aria-pressed={i === view}
        onClick={() => setView(i)}>{v.label}</button>)}
    </div>
    <article className="lr-sheet" aria-live="polite">
      <p>{interpretation.meaning}</p>
      <h2>{interpretation.result}</h2>
      <p>{interpretation.detail}</p>
      {source.position ? <details key={source.claim}>
        <summary>Read the original argument</summary>
        <Citation step={source} />
      </details> : <Citation key={source.claim} step={source} />}
      {source.position && <p className="lr-muted">{source.position.status}</p>}
    </article>
  </>;
}

export function FirstStory({ item, material, explore, busy }) {
  const { opening } = item;
  const { story, reading } = material;
  const [step, move] = useState(0);
  const [view, setView] = useState(0);
  const [compared, setCompared] = useState(false);
  const title = useRef(null);
  const headings = [opening.title, story.context_title, story.pivot, "What can we conclude?"];
  const actions = ["See what happened", "Compare the two views", "What can we conclude?"];
  useEffect(() => {
    title.current.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [step]);
  return <article className="first-story">
    <div className="first-nav">
      <a href="/practice">Back to start</a>
      <span>Part {step + 1} of {headings.length}</span>
    </div>
    <h1 ref={title} tabIndex={-1}>{headings[step]}</h1>
    {step === 0 && <>
      <p className="first-lead">{opening.setting}</p>
      <div className="first-voices">
        <blockquote>“{opening.first}”</blockquote>
        <blockquote>“{opening.second}”</blockquote>
      </div>
      <p>Before deciding who’s right, let’s find the part they agree on.</p>
    </>}
    {step === 1 && <>
      <p className="first-lead">{story.context}</p>
      {story.groups && <Groups groups={story.groups} />}
      <p>{story.contrast}</p>
    </>}
    {step === 2 && <Compare story={story} reading={reading} view={view}
      setView={i => { if (i !== view) setCompared(true); setView(i); }} />}
    {step === 3 && <>
      <p className="first-lead">{story.takeaway}</p>
      <div className="first-recap">{story.views.map(v => <p key={v.claim}><strong>{v.label}</strong> · {v.detail}</p>)}</div>
      <p>{story.next_question}</p>
      <p className="lr-muted">This is the end of the example. The full investigation includes the reasoning, sources and open questions.</p>
    </>}
    <div className="lr-actions first-controls">
      {step > 0 && <button onClick={() => move(step - 1)}>Back</button>}
      {step === 2 && !compared ? <button className="lr-primary" onClick={() => {
        setView(1); setCompared(true); title.current.focus(); window.scrollTo(0, 0);
      }}>See the other view</button>
        : step < 3 ? <button className="lr-primary" onClick={() => move(step + 1)}>{actions[step]}</button>
        : <button className="lr-primary" disabled={busy} onClick={explore}>Explore the investigation</button>}
    </div>
  </article>;
}
