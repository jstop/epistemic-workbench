import { useEffect, useRef, useState } from "react";
import { practiceCases, practiceStage } from "../api.js";
import { record, suggest } from "../practice.js";
import { ThemeToggle } from "./ThemeToggle.jsx";
import Lesson from "./Lesson.jsx";
import { FirstStory, StartHere } from "./StartHere.jsx";
import "./Practice.css";

const modes = {
  A: ["Written brief", "Read the case in continuous prose."],
  B: ["Guided reading", "Follow the reasoning and inspect the sources."],
  C: ["Cases first", "Make predictions before the guided reading."],
  D: ["Responsive reading", "Use your predictions to suggest where to begin."],
  E: ["Teach it back", "Reconstruct the argument after the guided reading."],
};

function PracticeOptions({ items, begin, busy }) {
  const [mode, choose] = useState("D");
  return <>
    <section className="pp-choice">
      <label>How would you like to explore?
        <select disabled={busy} value={mode} onChange={e => choose(e.target.value)}>
          {Object.entries(modes).map(([key, [name]]) => <option key={key} value={key}>{key} · {name}</option>)}
        </select>
      </label>
      <p>{modes[mode][1]}</p>
    </section>
    <div className="pp-grid">{items.map(item => <article key={item.edition} className="lr-sheet">
      <div className="lr-tag">{item.topic}</div>
      <h2>{item.question}</h2>
      <p>{item.situation}</p>
      <button className="lr-primary" disabled={busy} onClick={() => begin(item, mode)}>
        Start {item.topic.split(" · ")[0]} →</button>
    </article>)}</div>
    <footer>Your responses stay in this tab unless you download them. Refreshing clears the session. <a href="/read?study=1">Open the study demo</a></footer>
  </>;
}

function Choose(props) {
  const { items } = props;
  if (!items[0].opening) return <PracticeOptions {...props} />;
  return <StartHere href="/practice?start=1" invitation={items[0].opening.invitation}>
    {items[0].hasInquiry && <a href="/inquiry">Examine the meeting transcript →</a>}
    <details>
      <summary>Browse the investigations</summary>
      {items.map((entry, i) => entry.opening && <div className="first-alt" key={entry.edition}>
        <a href={"/practice?start=" + (i + 1)}>{entry.opening.title}</a>
        {i > 0 && <p>{entry.opening.invitation}</p>}
      </div>)}
    </details>
    <details>
      <summary>Practice options</summary>
      <PracticeOptions {...props} />
    </details>
  </StartHere>;
}

function Predict({ item, complete, busy }) {
  const [answers, set] = useState({});
  const [reason, write] = useState("");
  const choices = [...item.choices, null];
  return <form onSubmit={e => {
    e.preventDefault();
    complete({ values: item.probes.map((_, i) => answers[i]), reason });
  }}>
    <h1>{item.question}</h1>
    <p className="lr-lead">{item.situation}</p>
    <p>{item.prediction}</p>
    <div className="pp-grid">{item.probes.map((probe, i) => <fieldset className="lr-sheet" key={i}>
      <legend>{probe.label}</legend>
      <p>{probe.facts}</p>
      {choices.map((value, j) => <label key={j} className="lr-option">
        <input type="radio" name={"prediction" + i} required checked={answers[i] === value}
          onChange={() => set({ ...answers, [i]: value })} />{value ?? "Unsure or another answer"}
      </label>)}
    </fieldset>)}</div>
    <details><summary>Why these cases?</summary>
      <p>We compared {item.available} examples across {item.alternatives} proposed interpretations. We chose the fewest examples that separate the different prediction patterns. Ties follow the editor’s order.</p>
      {!!item.ties.length && <p>Some interpretations give identical predictions throughout the table.</p>}
      <p>A different rule could fit the same examples. Please describe yours, even if none of the choices fit.</p>
    </details>
    <label>What led to your predictions?
      <textarea rows={3} maxLength={4000} required value={reason} onChange={e => write(e.target.value)}
        placeholder="What stayed fixed? What would change your answer?" />
    </label>
    <button className="lr-primary" disabled={busy || !reason.trim()}>Compare reasoning →</button>
  </form>;
}

function History({ history: h }) {
  return <details className="pp-history">
    <summary>How did this distinction arise?</summary>
    <div className="lr-tag">{h.kind}</div>
    <blockquote>{h.before}</blockquote>
    <p>{h.turn}</p>
    <strong>{h.limit}</strong>
    <p>Selected for teaching by {h.reviewed_by}</p>
    <code>{h.reference}</code>
    Candidate fingerprint<code>{h.candidate}</code>
  </details>;
}

function Reading({ material, events, mode, add, next, busy }) {
  const { reading, selected } = material;
  const predictions = events.find(e => e.kind === "predict")?.data;
  const route = events.find(e => e.kind === "lesson").data;
  const adjustments = events.filter(e => e.kind === "adjust");
  const current = adjustments.at(-1)?.data;
  const [start, pick] = useState(route.first);
  const [correction, change] = useState("");
  const [version, reset] = useState(0);
  const heading = key => reading.steps.find(s => s.claim === key).heading;
  const first = current?.first || route.first;
  return <>
    {predictions && <section className="lr-sheet pp-suggestion">
      <h2>Compare your predictions</h2>
      {selected.map((index, i) => {
        const row = reading.cases[index];
        return <div className="pp-row" key={index}><strong>{row.label} · You chose {predictions.values[i] ?? "Unsure or another answer"}</strong>
          <div>{row.cells.map((cell, col) => <span key={col}>{heading(reading.compare[col])} · <b>{cell.result}</b></span>)}</div>
        </div>;
      })}
      <details><summary>Your reasoning</summary><p>{predictions.reason}</p></details>
      {mode === "D" && <>
        {current ? <p role="status">You replaced the suggestion. Start with {heading(first)}. {current.reason}</p> :
          <><p>{route.inference}</p><p><strong>{route.why}</strong></p></>}
        <details>
          <summary>Inspect or correct the suggestion</summary>
          <p>We matched your definite choices to each column. We did not classify your explanation or infer mastery. The initial suggestion stays in your history.</p>
          <label>Start with
            <select value={start} onChange={e => pick(e.target.value)}>
              {reading.steps.map(s => <option key={s.claim} value={s.claim}>{s.heading}</option>)}
            </select>
          </label>
          <label>What did the suggestion miss?
            <textarea rows={2} maxLength={4000} value={correction} onChange={e => change(e.target.value)} />
          </label>
          <button disabled={!correction.trim() || busy} onClick={() => {
            add("adjust", { first: start, reason: correction }); change(""); reset(version + 1);
          }}>Replace suggestion</button>
        </details>
      </>}
    </section>}
    <Lesson key={version} reading={reading} initialClaim={first} condition={mode === "A" ? "A" : "B"} />
    <details><summary>What do I need to know first?</summary>
      <p>{material.teaching_note}</p>
      <p>These are suggested learning paths. You can challenge their order.</p>
      {reading.steps.map(s => <div key={s.claim}><strong>{s.heading}</strong> · {s.requires.length
        ? "Suggested background includes " + s.requires.map(heading).join(", ") : "No suggested prerequisites"}</div>)}
    </details>
    <History history={material.history} />
    <div className="pp-next">
      <p>{mode === "E" ? "Explain the reasoning to someone else before trying a new case." :
        "The next case closes the reading. You can state where you disagree and record any help you use."}</p>
      <button className="lr-primary" disabled={busy} onClick={next}>
        {mode === "E" ? "Teach it back →" : "Try without the reading →"}</button>
    </div>
  </>;
}

function Teach({ material, complete, busy }) {
  const [text, write] = useState("");
  return <>
    <h1>Teach it back</h1>
    <p className="lr-lead">{material.teach}</p>
    <label>Your reconstruction<textarea rows={7} maxLength={4000} value={text} onChange={e => write(e.target.value)} /></label>
    <button className="lr-primary" disabled={busy || !text.trim()} onClick={() => complete({ text })}>Try a new case →</button>
    <details><summary>Consult the reading while explaining</summary>
      <Lesson reading={material.reading} condition="B" />
    </details>
  </>;
}

function Transfer({ question, finish }) {
  const [response, answer] = useState("");
  const [reason, explain] = useState("");
  const [confidence, rate] = useState("");
  const [stance, judge] = useState("");
  const [help, report] = useState(false);
  return <form className="pp-narrow" onSubmit={e => {
    e.preventDefault();
    finish({ response, reason, stance, confidence: Number(confidence), help, skipped: false });
  }}>
    <h1>A new situation</h1>
    <p className="lr-lead">{question.prompt}</p>
    <p>Try it from memory. Explain the positions fairly even if you reject them.</p>
    <label>How would you apply the reasoning?<textarea required rows={3} maxLength={4000} value={response} onChange={e => answer(e.target.value)} /></label>
    <label>What supports your answer? Include an assumption, a source or evidence gap and a change that would matter.
      <textarea required rows={4} maxLength={4000} value={reason} onChange={e => explain(e.target.value)} /></label>
    <label>Your own judgment (optional, excluded from the review packet)
      <textarea rows={2} maxLength={4000} value={stance} onChange={e => judge(e.target.value)} /></label>
    <label>Confidence in your reasoning, 0–100%
      <input required type="number" min="0" max="100" step="1" value={confidence} onChange={e => rate(e.target.value)} /></label>
    <label className="lr-check"><input type="checkbox" checked={help} onChange={e => report(e.target.checked)} />
      I consulted material or received help on this new case.</label>
    <div className="lr-actions">
      <button className="lr-primary" disabled={!response.trim() || !reason.trim()}>Save response in this tab</button>
      <button type="button" onClick={() => finish({ response: "", reason: "", stance: "", confidence: null, help, skipped: true })}>Skip this case</button>
    </div>
  </form>;
}

function Evidence({ events, material, question, add, clear }) {
  const [saved, save] = useState(null);
  const [error, fail] = useState("");
  const [target, select] = useState("My response");
  const [reason, write] = useState("");
  const [source, cite] = useState("");
  const [revision, revise] = useState("");
  const attempt = events.find(e => e.kind === "answer");
  const answer = attempt.data;
  const changes = events.filter(e => e.kind === "challenge");
  useEffect(() => {
    let active = true;
    record(events).then(value => { if (active) save(value); })
      .catch(() => fail("Could not generate the receipt. Leave this tab open and copy your notes."));
    return () => { active = false; };
  }, [events]);
  function download() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(saved.bundle)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "practice-" + saved.head.slice(0, 12) + ".json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <div className="pp-narrow">
    <h1>Your reasoning record</h1>
    <p className="lr-lead">{answer.skipped ? "You skipped the new case." :
      answer.help ? "You reported using help on the new case." : "You reported no help on the new case."} No grade or mastery judgment has been assigned.</p>
    <div className="lr-sheet">
      <strong>{question.prompt}</strong>
      {!answer.skipped && <><p>{answer.response}</p><p>{answer.reason}</p>
        {answer.stance && <p>Personal judgment · {answer.stance}</p>}
        <div className="lr-muted">Confidence {answer.confidence}% · No review requested</div></>}
      <p className="lr-muted">{(attempt.ms / 1000).toFixed(1)} s from start to {answer.skipped ? "skip" : "response"}, including interruptions.</p>
      {changes.map(e => <div key={e.seq} className="pp-row">
        <b>{e.data.target}</b><p>{e.data.reason}</p><p>{e.data.revision}</p><p>{e.data.source}</p>
      </div>)}
    </div>
    <details><summary>Inspect all observations and suggestions</summary>
      {events.map(e => <div key={e.seq}><b>{e.seq} · {e.kind}</b><code>{JSON.stringify(e.data)}</code></div>)}
    </details>
    <details><summary>Check the reading again</summary>
      <Lesson reading={material.reading} condition="B" /><History history={material.history} />
    </details>
    <details><summary>Challenge or revise</summary>
      <p>Keep the initial response intact. Add your objection, alternative evidence or revised reasoning as a new entry. This stays private.</p>
      <label>What are you challenging?<select value={target} onChange={e => select(e.target.value)}>
        {["My response", "Suggested interpretation", "Teaching order", "Assumption", "Historical interpretation",
          ...material.reading.steps.map(s => s.heading)].map(t => <option key={t}>{t}</option>)}
      </select></label>
      <label>Reason for change<textarea maxLength={4000} value={reason} onChange={e => write(e.target.value)} /></label>
      <label>Alternative evidence or source<input value={source} maxLength={4000} onChange={e => cite(e.target.value)} /></label>
      <label>Revised explanation<textarea maxLength={4000} value={revision} onChange={e => revise(e.target.value)} /></label>
      <button disabled={!reason.trim()} onClick={() => {
        add("challenge", { target, reason, revision, source });
        write(""); revise(""); cite("");
      }}>Append to record</button>
    </details>
    <h2>Keep a private copy</h2>
    <p>Save the receipt separately to check the file later. The file includes your responses, personal judgment and revisions. Nothing is sent to the study or the investigation.</p>
    {error && <p role="alert">{error}</p>}
    {saved?.bundle.events.length === events.length && <>
      <code className="lr-code">{saved.head}</code>
      <button className="lr-primary" onClick={download}>Download private record</button>
    </>}
    <button className="lr-link pp-clear" onClick={clear}>Clear this session</button>
  </div>;
}

export default function Practice() {
  const [items, loaded] = useState([]);
  const [state, show] = useState({ stage: "choose" });
  const [error, warn] = useState("");
  const [busy, working] = useState(false);
  const [events, update] = useState([]);
  const start = useRef(0);
  const { stage, item, mode, material, question } = state;
  useEffect(() => {
    document.title = "Welcome to Episteme";
    run(async () => {
      const cases = await practiceCases();
      const index = Number(new URLSearchParams(window.location.search).get("start")) - 1;
      const selected = cases[index];
      if (selected?.opening) {
        const material = await practiceStage(selected.edition, "lesson");
        move({ stage: "story", item: selected, material });
      }
      loaded(cases);
    });
  }, []);
  function move(next) { show(next); window.scrollTo(0, 0); }
  function clear() {
    if (window.confirm("Clear this tab’s responses? Copies you downloaded will remain.")) {
      window.history.replaceState(null, "", "/practice");
      update([]); warn(""); move({ stage: "choose" });
    }
  }
  function add(kind, data, caseItem = item, format = mode) {
    const ms = Math.round(performance.now() - start.current);
    update(before => [...before, { seq: before.length + 1, edition: caseItem.edition, mode: format, kind, ms, data }]);
  }
  async function run(f) {
    warn(""); working(true);
    try { await f(); } catch (e) { warn(e.message); } finally { working(false); }
  }
  async function read(item, mode, predictions, existing) {
    const material = existing || await practiceStage(item.edition, "lesson");
    const route = mode === "D" ? suggest(material, predictions.values) : { first: material.reading.steps[0].claim };
    if (predictions) add("predict", predictions, item, mode);
    add("lesson", route, item, mode);
    move({ item, mode, material, stage: "lesson" });
  }
  function begin(item, mode, existing) {
    start.current = performance.now();
    update([]);
    add("start", { topic: item.topic, walkthrough: !!existing }, item, mode);
    if (["C", "D"].includes(mode)) move({ item, mode, stage: "predict" });
    else run(() => read(item, mode, undefined, existing));
  }
  function transfer(teaching) {
    run(async () => {
      const question = await practiceStage(item.edition, "transfer");
      if (teaching) add("teach", teaching);
      add("transfer", { readingHidden: true });
      move({ ...state, question, stage: "transfer" });
    });
  }
  return <div className="lr-reader">
    <header><strong>Episteme</strong>{mode && <span>Private practice</span>}
      <span>{mode && modes[mode][0]}</span>
      {mode && stage !== "record" && <button disabled={busy} className="nav-tab" onClick={clear}>Clear</button>}
      <ThemeToggle />
    </header>
    {error && <div role="alert">{error}</div>}
    <main className="lesson pp-main">
      {!items.length && !error && <p role="status">Opening Episteme…</p>}
      {error && !items.length && <a href="/practice">Back to start</a>}
      {mode && <div className="lr-tag">{item.topic} · {stage === "transfer" ? "Reading closed" : stage}</div>}
      {stage === "choose" && !!items.length && <Choose items={items} begin={begin} busy={busy} />}
      {stage === "story" && <FirstStory item={item} material={material} busy={busy}
        explore={() => begin(item, "B", material)} />}
      {stage === "predict" && <Predict item={item} complete={data => run(() => read(item, mode, data))} busy={busy} />}
      {stage === "lesson" && <Reading material={material} mode={mode} events={events} add={add} busy={busy}
        next={() => mode === "E" ? move({ ...state, stage: "teach" }) : transfer()} />}
      {stage === "teach" && <Teach material={material} complete={transfer} busy={busy} />}
      {stage === "transfer" && <Transfer question={question} finish={data => {
        add("answer", data); move({ ...state, stage: "record" });
      }} />}
      {stage === "record" && <Evidence events={events} material={material} question={question} add={add} clear={clear} />}
    </main>
  </div>;
}
