import { useEffect, useRef, useState } from "react";
import { ThemeToggle } from "./ThemeToggle.jsx";
import { readerInfo, startReading, resumeReading, submitReading } from "../api.js";
import Lesson from "./Lesson.jsx";
import Assessment from "./Assessment.jsx";
import { StartHere } from "./StartHere.jsx";

function Welcome({ info, run, busy }) {
  const [familiarity, setFamiliarity] = useState("");
  const [condition, select] = useState("B");
  const [code, setCode] = useState("");
  const human = info.kind === "human";
  return <main className="lesson lr-welcome">
    <div className="lr-tag">{info.topic}</div>
    <h1>{info.title}</h1>
    <p className="lr-lead">Read the case, check the evidence and test your reasoning on {info.count} new questions. You can disagree with the explanation.</p>
    {info.practice && <a href="/practice">Back to start</a>}
    <form className="lr-sheet" onSubmit={e => {
      e.preventDefault();
      run(() => startReading({ edition: info.edition, familiarity, consent: true, ...(!human && { condition }) }));
    }}>
      {human ? <p>Your reading format will be assigned at random. After seven days, use your return code to try new questions from memory.</p> :
        <fieldset>
          <legend>Choose a reading format</legend>
          <div className="lr-modes">
            {[["A", "Written brief", "Read a continuous explanation."], ["B", "Guided reading", "Follow claims and compare examples."]].map(([id, name, hint]) =>
              <button type="button" key={id} aria-pressed={condition === id} onClick={() => select(id)}>
                <strong>{name}</strong><span>{hint}</span>
              </button>)}
          </div>
        </fieldset>}
      <label>How familiar are you with this topic?
        <select required value={familiarity} onChange={e => setFamiliarity(e.target.value)}>
          <option value="">Choose one</option><option value="new">New to me</option>
          <option value="some">Some prior exposure</option><option value="familiar">I know it well</option>
        </select>
      </label>
      <p className="lr-muted">This local {info.kind === "demo" ? "demo excludes your session from human results. It" : "study"} records familiarity, elapsed time, clicks, help, answers, confidence and any challenge under a random code. Leave out identifying details. You can skip questions or stop at any time. Starting leaves a record even if you stop.</p>
      <label className="lr-check"><input type="checkbox" required />I agree to this local recording.</label>
      <button disabled={busy} className="lr-primary">Start reading →</button>
    </form>
    <details>
      <summary>Have a return code?</summary>
      <form onSubmit={e => { e.preventDefault(); run(() => resumeReading(code.trim())); }}>
        <label>Private return code<input required autoComplete="off" value={code} onChange={e => setCode(e.target.value)}/></label>
        <button disabled={busy}>Resume</button>
      </form>
    </details>
  </main>;
}

function Receipt({ session }) {
  const waiting = session.phase === "waiting";
  const [review, setReview] = useState(false);
  return <main className="lesson lr-welcome" aria-live="polite">
    <div className="lr-tag">Recorded locally</div>
    <h1>{waiting ? "Responses saved" : "Follow-up complete"}</h1>
    <p>Reasons and any proposed correction await independent review. Your response leaves the original investigation unchanged.</p>
    {waiting && <div className="lr-sheet">
      <h2>Come back in seven days</h2>
      <p>New questions unlock on {new Date(session.due_at * 1000).toLocaleString()}. Save this private code and enter it on the start page.</p>
      <code className="lr-code">{session.token}</code>
    </div>}
    <div className="lr-actions">
      {session.reading && <button onClick={() => setReview(!review)}>{review ? "Hide reading" : "Revisit explanation"}</button>}
      <a href="/read">Return to start</a>
    </div>
    {review && <Lesson reading={session.reading} condition={session.condition} />}
  </main>;
}

// Wall time comes from the server. This secondary estimate excludes hidden tabs.
function useEffort(answering) {
  const totals = useRef({ reading_ms: 0, answer_ms: 0, actions: 0 });
  const flush = useRef(() => {});
  useEffect(() => {
    const field = answering ? "answer_ms" : "reading_ms";
    let since = document.hidden ? null : performance.now();
    function mark() {
      const now = performance.now();
      if (since !== null) totals.current[field] += Math.round(now - since);
      since = document.hidden ? null : now;
    }
    flush.current = mark;
    document.addEventListener("visibilitychange", mark);
    return () => { mark(); document.removeEventListener("visibilitychange", mark); };
  }, [answering]);
  return {
    click: () => totals.current.actions++,
    record: help => { flush.current(); return { ...totals.current, help }; },
  };
}

function Session({ session, run, busy }) {
  const { reading, phase, edition, condition, token } = session;
  const [answering, setAnswering] = useState(!reading);
  const effort = useEffort(answering);
  const switchPage = next => { setAnswering(next); window.scrollTo(0, 0); };
  const submit = (answers, challenge, help) => run(() => submitReading({
    edition, phase, token, answers, challenge, effort: effort.record(help),
  }));
  return <main className="lesson lr-session" onClickCapture={effort.click}>
    <div className="lr-actions lr-progress">
      {reading && <button aria-pressed={!answering} onClick={() => switchPage(false)}>1 · {condition === "A" ? "Written brief" : "Guided reading"}</button>}
      <button aria-pressed={answering} onClick={() => switchPage(true)}>{reading ? "2 · Check understanding" : "Recall from memory"}</button>
      <details><summary>Return code</summary><code className="lr-code">{token}</code>Only submitted answers are saved. Returning starts a new on-page timer.</details>
    </div>
    {reading && <div hidden={answering}><Lesson reading={reading} condition={condition} onCheck={() => switchPage(true)} /></div>}
    <div hidden={!answering}><Assessment session={session} submit={submit} busy={busy} /></div>
  </main>;
}

export default function Reader() {
  const [info, setInfo] = useState(null);
  const [session, setSession] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const study = new URLSearchParams(window.location.search).get("study") === "1";
  const intro = info?.invitation && !study;
  useEffect(() => {
    readerInfo().then(value => {
      setInfo(value);
      document.title = value.invitation && !study ? "Welcome to Episteme" : value.title + " · Episteme";
    })
      .catch(e => setError(e.message));
  }, [study]);
  async function run(fn) {
    if (busy) return;
    setBusy(true);
    setError("");
    try { setSession(await fn()); window.scrollTo(0, 0); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  return <div className="lr-reader">
    <header><strong>Episteme</strong>{info && !intro && <span>Learn</span>}
      <span>{info && !intro && (info.kind === "human" ? "Private study" : info.kind === "simulation" ? "Simulation" : "Local demo")}</span>
      <ThemeToggle />
    </header>
    {error && <div role="alert">{error}</div>}
    {!info ? !error && <p>Opening Episteme…</p> :
      intro ? <main className="lesson">
        <StartHere href="/practice?start=1" invitation={info.invitation}>
          {info.hasInquiry && <p><a href="/inquiry">Examine the meeting transcript →</a></p>}
          <a href="/read?study=1">Open the study demo or resume with a code</a>
        </StartHere>
      </main> :
      !session ? <Welcome info={info} run={run} busy={busy} /> :
      session.questions ? <Session session={session} run={run} busy={busy} /> :
      <Receipt session={session} />}
  </div>;
}
