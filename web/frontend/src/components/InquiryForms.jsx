import { useState } from "react";
import { searchInquirySources } from "../api.js";
import { interval, Passage } from "./InquirySource.jsx";

export const relations = {
  correction: "Proposed correction", challenges: "Counterevidence",
  supports: "Supporting evidence", context: "Additional context",
};
export const statuses = { open: "Open", accepted: "Accepted locally", disputed: "Disputed" };
export const focuses = {question:"The question", passage:"Transcript wording or speaker", reading:"One reading",
  alternative:"Another reading", crux:"What would settle it?"};
export const when = at => new Date(at * 1000).toLocaleString();

function Search({ issue, choose, enabled }) {
  const [query, setQuery] = useState(issue.search);
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState(null);
  const [error, setError] = useState("");
  async function run(e) {
    e.preventDefault();
    if (!query.trim() || busy) return;
    setBusy(true); setError(""); setAnswer(null);
    try { setAnswer(await searchInquirySources(query.trim().replace(/\s+/g, " "))); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  if (!enabled) return <p role="status">Search needs Codex signed in with ChatGPT. You can still add a reference manually.</p>;
  return <section className="iq-search">
    <form onSubmit={run}>
      <label>Public search query
        <textarea required rows={3} maxLength={500} value={query} disabled={busy}
          onChange={e => { setQuery(e.target.value); setAnswer(null); }} />
      </label>
      <p className="lr-muted">Uses your ChatGPT subscription through Codex. Only the query above is included from this investigation. Remove private details before sending.</p>
      <button type="submit" className="lr-primary" disabled={busy || !query.trim()}>
        {busy ? "Searching with Codex…" : "Send query and search"}</button>
    </form>
    {error && <p role="alert">{error}</p>}
    {answer && <div aria-live="polite">
      <h3>AI summary · Check the original sources</h3>
      <p className="iq-text">{answer.summary.split(/\[(\d+)\]/g).map((part, i) => {
        const source = i % 2 && answer.sources[Number(part) - 1];
        return source ? <a key={i} title={source.title} target="_blank" rel="noreferrer" href={source.url}>[{part}]</a> : part;
      })}</p>
      <p className="lr-muted">Select a reference to attach. The summary stays out of the record.</p>
      {answer.sources.map((source, i) => <div key={source.url} className="iq-result">
        <a href={source.url} rel="noreferrer" target="_blank">[{i + 1}] {source.title} ↗</a>
        <small>{new URL(source.url).hostname}</small>
        <button onClick={() => choose(source)}>Use this source</button>
      </div>)}
    </div>}
  </section>;
}

function Save({ busy, cancel, disabled, children }) {
  return <>
    <p className="lr-muted">Saving adds a private entry on this device. Later reviews preserve the original.</p>
    <div className="lr-actions">
      <button className="lr-primary" disabled={busy || disabled} type="submit">{children}</button>
      <button type="button" onClick={cancel} disabled={busy}>Cancel</button>
    </div>
  </>;
}

export function NewQuestion({ data, view, save, busy, cancel }) {
  const [title, setTitle] = useState("");
  const [question, setQuestion] = useState("");
  return <div className="iq-form">
    <h1>Ask a question</h1>
    <Passage data={data} span={view.span} />
    <form onSubmit={e => { e.preventDefault(); save({kind:"issue", issue:"", title:title.trim(),
      question:question.trim(), start:view.span.start, end:view.span.end}); }}>
      <label>Short title<input required maxLength={100} value={title} onChange={e => setTitle(e.target.value)} /></label>
      <label>What needs examining?<textarea required rows={3} maxLength={1600} value={question}
        onChange={e => setQuestion(e.target.value)} placeholder="Which assumption, claim or difference in meaning matters here?" /></label>
      <Save cancel={cancel} busy={busy} disabled={!question.trim() || !title.trim()}>Save question</Save>
    </form>
  </div>;
}

export function Contribution({ data, view, save, busy, cancel }) {
  const [id, setId] = useState(view.id);
  const issue = data.issues.find(i => i.id === id);
  const [text, setText] = useState("");
  const [relation, setRelation] = useState(view.relation || "context");
  const [focus, setFocus] = useState(view.focus || "question");
  const [cite, setCite] = useState(view.span ? "selected" : "");
  const span = cite === "selected" ? view.span : cite ? issue.passages[Number(cite)] : null;
  const [mode, setMode] = useState(view.search ? "search" : "manual");
  const [source, setSource] = useState(null);
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [excerpt, setExcerpt] = useState("");
  const [checked, setChecked] = useState(false);
  function submit(e) {
    e.preventDefault();
    if (!text.trim() || (source && !checked)) return;
    save({ kind:"note", issue:id, relation, focus, text:text.trim(),
      ...(span ? {start:span.start, end:span.end} : {}),
      ...(source || {title:title.trim(), url:url.trim()}), excerpt:excerpt.trim() });
  }
  return <section className="iq-form">
    <button className="lr-link" disabled={busy} onClick={cancel}>← Back without saving</button>
    <h1>{view.search ? "Find sources with AI" : "Add to the investigation"}</h1>
    {view.pickIssue && <label>Question to cite this in
      <select value={id} onChange={e => { setId(e.target.value); setCite("selected"); setFocus("question"); }}>
        {data.issues.map(q => <option key={q.id} value={q.id}>{q.title}</option>)}
      </select></label>}
    <p className="first-question">{issue.question}</p>
    {!source && <div className="lr-actions">
      <button aria-pressed={mode === "manual"} onClick={() => setMode("manual")}>Enter manually</button>
      <button aria-pressed={mode === "search"} onClick={() => setMode("search")}>AI web search</button>
    </div>}
    {mode === "search" && !source ? <Search key={id} issue={issue} enabled={data.aiEnabled}
      choose={ref => { setSource(ref); setChecked(false); }} /> :
    <form onSubmit={submit}>
      {source && <div className="iq-attached">
        <div className="lr-tag">Suggested by AI web search</div>
        <a href={source.url} target="_blank" rel="noreferrer">{source.title} ↗</a>
        <p className="lr-muted">{source.url}</p>
        <button type="button" onClick={() => setSource(null)}>Remove reference</button>
        <label className="lr-check"><input type="checkbox" required checked={checked}
          onChange={e => setChecked(e.target.checked)} />I checked the reference and want to cite it.</label>
      </div>}
      <div className="iq-fields"><label>What does this add?
        <select value={relation} onChange={e => setRelation(e.target.value)}>
          {Object.entries(relations).map(([k,v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      <label>Which part?
        <select value={focus} onChange={e => {
          setFocus(e.target.value);
          if (e.target.value === "passage" && !span) setCite("0");
        }}>
          {Object.entries(focuses).filter(([k]) => k === "passage" || issue[k])
            .map(([k,v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label></div>
      {focus !== "question" && issue[focus] && <p className="iq-attached">{issue[focus]}</p>}
      <label>{relation === "correction" ? "What should be corrected, and why?" : "Your observation and reasoning"}
        <textarea required rows={4} maxLength={16000} value={text} onChange={e => setText(e.target.value)}
          placeholder="Distinguish what the source says from what you think it means." />
      </label>
      <label>Transcript passage
        <select value={cite} onChange={e => setCite(e.target.value)}>
          {focus !== "passage" && <option value="">No specific lines</option>}
          {view.span && <option value="selected">Selected passage · {interval(data, view.span)}</option>}
          {issue.passages.map((p, i) => <option key={i} value={i}>{interval(data, p)} · {p.label}</option>)}
        </select>
      </label>
      {span && <Passage data={data} span={span} />}
      {!source && <div className="iq-fields">
        <label>Source title or reference (optional)<input maxLength={500} value={title}
          placeholder="Document, speaker, page or other reference" onChange={e => setTitle(e.target.value)} /></label>
        <label>Source URL (optional)<input type="url" value={url} maxLength={2048}
          placeholder="https://" onChange={e => setUrl(e.target.value)} /></label>
      </div>}
      <label>Original excerpt or additional information (optional)
        <textarea rows={3} maxLength={16000} value={excerpt} onChange={e => setExcerpt(e.target.value)}
          placeholder="Paste the relevant material here." />
      </label>
      <Save cancel={cancel} busy={busy} disabled={!text.trim() || (source && !checked)}>Save contribution</Save>
    </form>}
  </section>;
}

export function Review({ note, cancel, busy, save }) {
  const [status, setStatus] = useState("open");
  const [text, setText] = useState("");
  return <section className="iq-form">
    <h1>Review a contribution</h1>
    <p className="first-question">{note.text}</p>
    <p className="lr-muted">This records your judgment. The source and competing interpretations stay visible.</p>
    <form onSubmit={e => { e.preventDefault(); save({kind:"review", issue:note.issue, target:note.id, status, text:text.trim()}); }}>
      <label>Local review status<select value={status} onChange={e => setStatus(e.target.value)}>
        {Object.entries(statuses).map(([k,v]) => <option key={k} value={k}>{v}</option>)}
      </select></label>
      <label>Reason for this judgment<textarea required rows={4} value={text} maxLength={16000}
        onChange={e => setText(e.target.value)} /></label>
      <Save cancel={cancel} busy={busy} disabled={!text.trim()}>Record review</Save>
    </form>
  </section>;
}
