import { useEffect, useRef, useState } from "react";
import { addInquiryEvent, inquiryInfo } from "../api.js";
import { ThemeToggle } from "./ThemeToggle.jsx";
import { interval, Passage, stamp, Transcript } from "./InquirySource.jsx";
import { Contribution, NewQuestion, Review, focuses, relations, statuses, when } from "./InquiryForms.jsx";
import "./Lesson.css";
import "./Inquiry.css";

const home = {page:"home"};
const issueView = id => ({page:"issue", id});
const pickLines = ({start, end}) => ({start, end});
const forIssue = (data, id) => data.events.filter(e => e.kind === "note" && e.issue === id);

function Questions({ data, go, selected }) {
  return <aside className="iq-list">
    <h2>Questions to explore</h2>
    {data.issues.map((item, index) => {
      const count = forIssue(data, item.id).length;
      return <button key={item.id} aria-current={item.id === selected ? "page" : undefined}
        onClick={() => go(issueView(item.id))}>
        <span className="iq-num">{String(index+1).padStart(2, "0")}</span>
        <span>{item.title}<small>{interval(data, item.passages[0])}{count ? " · " + count + " added" : ""}</small></span>
        <span aria-hidden="true">→</span>
      </button>;
    })}
    <button className="lr-link" onClick={() => go({page:"source", id:selected})}>+ Start from another passage</button>
  </aside>;
}

function Overview({ data, go }) {
  const first = data.issues[0];
  const lead = first?.passages[0];
  const preview = lead?.turns?.length > 2 ? {...lead, end:lead.turns[2].start - 1} : lead;
  return <section>
    <div className="iq-heading">
      <div className="lr-tag">{data.source.title} · {stamp(data.lines[data.lines.length - 1].time)}</div>
      <h1>{data.title}</h1>
      <p className="lr-lead">{data.introduction}</p>
    </div>
    <div className="iq-columns">
      <div className="lr-sheet iq-opening">
        <div className="iq-between"><h2>Start with the transcript</h2>
          <button className="lr-link" onClick={() => go({page:"source"})}>Full transcript ↗</button></div>
        {lead && <>
          <p>{lead.note}</p>
          <Passage data={data} span={preview} open={p => go({page:"source", span:pickLines(p)})} />
        </>}
        <button className="lr-primary" onClick={() => go(first ? issueView(first.id) : {page:"source"})}>
          {first ? "Examine this exchange" : "Read the transcript"} <span aria-hidden="true">→</span>
        </button>
        <p className="lr-muted">{data.caution}</p>
      </div>
      <Questions data={data} go={go} />
    </div>
  </section>;
}

function Note({ data, note, go }) {
  const reviews = data.events.filter(e => e.kind === "review" && e.target === note.id);
  const status = reviews.length ? statuses[reviews[reviews.length - 1].status] : "Unreviewed";
  return <article className="iq-note" id={"entry-" + note.id}>
    <div className="iq-between"><strong>{relations[note.relation]}</strong><span>{status}</span></div>
    <small>{focuses[note.focus] || focuses.question} · {when(note.at)} · {note.actor}</small>
    <p className="iq-text">{note.text}</p>
    {note.start && <button className="lr-link" onClick={() => go({page:"source", id:note.issue, span:pickLines(note)})}>
      Transcript · {interval(data, note)} ↗</button>}
    {note.url ? <p><a href={note.url} target="_blank" rel="noreferrer">{note.title || note.url} ↗</a></p>
      : note.title && <p>{note.title}</p>}
    {note.excerpt && <blockquote className="iq-text">{note.excerpt}</blockquote>}
    {note.ai && <p className="lr-muted">Found by AI · {note.ai.model} · {when(note.ai.at)}<br />Query “{note.ai.query}”</p>}
    {reviews.map(e => <div key={e.id} className="iq-review">
      <strong>{statuses[e.status]}</strong> · {when(e.at)}
      <p className="iq-text">{e.text}</p>
    </div>)}
    <button onClick={() => go({page:"review", id:note.issue, target:note.id})}>Review contribution</button>
  </article>;
}

function Issue({ data, issue, go, notice }) {
  const [index, setIndex] = useState(0);
  const span = issue.passages[index];
  const notes = forIssue(data, issue.id);
  const accepted = notes.filter(note => note.relation === "correction" &&
    data.events.filter(e => e.kind === "review" && e.target === note.id).at(-1)?.status === "accepted");
  const indexInGuide = data.issues.indexOf(issue);
  const next = data.issues[indexInGuide + 1];
  const actions = <div className="lr-actions">
    <button className="lr-primary" onClick={() => go({page:"note", id:issue.id, span:pickLines(span),
      relation:"correction", focus:issue.reading ? "reading" : "question"})}>Add a correction</button>
    <button onClick={() => go({page:"note", id:issue.id})}>Add a source</button>
    <button onClick={() => go({page:"note", id:issue.id, search:true})}>Find sources with AI</button>
  </div>;
  return <section>
    <div className="iq-between">
      <button className="lr-link" onClick={() => go(home)}>← Overview</button>
      <span className="lr-muted">Question {indexInGuide + 1} of {data.issues.length}</span>
    </div>
    <div className="iq-issue-heading">
      <h1>{issue.question}</h1>
      {actions}
    </div>
    {notice && <p className="iq-notice" role="status">{notice} <a href="#contributions">View contributions</a></p>}
    {accepted.map(note => <article key={note.id} className="iq-attached">
      <strong>Accepted locally · {focuses[note.focus] || focuses.question}</strong>
      <p className="iq-text">{note.text}</p>
      <a href={"#entry-" + note.id}>See evidence and reviews</a>
    </article>)}
    <div className="iq-pair">
      <section className="lr-sheet">
        <h2>What was said</h2>
        <div className="iq-tabs" aria-label="Cited passages" role="group">
          {issue.passages.map((p,i) => <button key={i} aria-pressed={i === index}
            title={p.label} onClick={() => setIndex(i)}>{interval(data,p).split("–")[0]}</button>)}
        </div>
        <div aria-live="polite">
          <h3>{span.label}</h3>
          <Passage data={data} span={span} open={p => go({page:"source", id:issue.id, span:pickLines(p)})} />
          {span.note && <p className="lr-muted">Reading note · {span.note}</p>}
        </div>
        <p className="lr-muted">{data.caution}</p>
      </section>
      {issue.reading ? <section className="iq-reading">
        <div className="lr-tag">Proposed interpretations</div>
        <h2>One reading</h2><p>{issue.reading}</p>
        <h2>Another reading</h2><p>{issue.alternative}</p>
        <div className="iq-crux"><h2>What would settle it?</h2><p>{issue.crux}</p></div>
      </section> : <section className="iq-reading">
        <h2>An open question</h2>
        <p>This question came from a reader. You can propose an interpretation, challenge a premise or add evidence.</p>
        <button onClick={() => go({page:"note", id:issue.id, span:pickLines(span)})}>Add an interpretation</button>
      </section>}
    </div>
    <section id="contributions" className="iq-contributions">
      <h2>Contributions · {notes.length}</h2>
      {!notes.length && <p className="lr-muted">No corrections or sources added yet. Contributions and reviews stay on this Mac.</p>}
      {notes.slice().reverse().map(note => <Note key={note.id} {...{note,go,data}} />)}
      <div className="iq-between">
        <button className="lr-link" onClick={() => go({page:"source", id:issue.id})}>Cite another passage</button>
        {next && <button onClick={() => go(issueView(next.id))}>Next question →</button>}
      </div>
    </section>
    <Questions data={data} go={go} selected={issue.id} />
  </section>;
}

function History({ data, go, refresh }) {
  function download() {
    const link = document.createElement("a");
    const file = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], {type:"application/json"}));
    link.href = file;
    link.download = "investigation-" + data.head.slice(0, 12) + ".json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(file), 1000);
  }
  return <section className="iq-form">
    <h1>Investigation history</h1>
    <p>Local entries preserve earlier readings, corrections and reviews. The author label identifies this reader channel. It cannot establish a person’s identity.</p>
    <div className="lr-actions"><button onClick={refresh}>Refresh record</button>
      <button onClick={download}>Download private record</button></div>
    <p className="lr-muted">The download includes the full transcript, interpretations, cited sources and history. Keep it private. Save the latest receipt separately to check for later changes.</p>
    <details><summary>Source and receipts</summary>
      <p>{data.source.title} · {data.lines.length} lines</p>
      Source SHA-256<code>{data.source.sha256}</code>
      Original edition<code>{data.edition}</code>
      Latest receipt<code>{data.head}</code>
    </details>
    <h2>Recorded changes</h2>
    {!data.events.length && <p>No entries yet. Start from any passage in the transcript.</p>}
    {data.events.slice().reverse().map(e => {
      const issue = data.issues.find(q => q.id === (e.kind === "issue" ? e.id : e.issue));
      return <article className="iq-note" key={e.id}>
        <small>{when(e.at)} · {e.actor}</small>
        <h3>{e.kind === "issue" ? "New question" : e.kind === "note" ? relations[e.relation] : "Review · " + statuses[e.status]}</h3>
        <p className="iq-text">{e.text || e.question}</p>
        <button className="lr-link" onClick={() => go(issueView(issue.id))}>{issue.title} →</button>
        <details><summary>Receipt</summary><code>{e.id}</code></details>
      </article>;
    })}
  </section>;
}

export default function Inquiry() {
  const [data, setData] = useState(null);
  const [view, setView] = useState(home);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const main = useRef(null);
  function go(next, message = "") {
    setNotice(message); setError(""); setView(next);
  }
  async function refresh() {
    setError("");
    try { setData(await inquiryInfo()); }
    catch (e) { setError(e.message); }
  }
  useEffect(() => { refresh(); }, []);
  useEffect(() => {
    if (data) document.title = data.title + " · Episteme";
  }, [data]);
  useEffect(() => {
    window.scrollTo(0,0);
    main.current?.focus({preventScroll:true});
  }, [view]);
  async function save(event) {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const updated = await addInquiryEvent({...event, head:data.head});
      setData(updated);
      go(issueView(event.issue || updated.head), event.kind === "issue" ? "Question saved." :
        event.kind === "review" ? "Review recorded." : "Contribution saved.");
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  const cancel = () => go(view.page === "new" || view.pickIssue
    ? {page:"source", id:view.id, span:view.span} : issueView(view.id));
  const props = {data,view,go,save,busy,cancel};
  const issue = data?.issues.find(item => item.id === view.id);
  const tab = view.page;
  return <div className="lr-reader iq">
    <header><strong>Episteme</strong><span>Private investigation</span>
      <nav aria-label="Investigation">
        {[["home","Overview"],["source","Transcript"],["history","History"]].map(([page,label]) =>
          <button key={page} className="nav-tab" aria-current={tab === page ? "page" : undefined}
            disabled={busy} onClick={() => go({page, id:page === "source" ? view.id : undefined})}>{label}</button>)}
      </nav>
      <ThemeToggle />
    </header>
    {error && <div role="alert">{error} <button className="btn" onClick={refresh}>Refresh record</button></div>}
    <main ref={main} tabIndex={-1} className="lesson">
      {!data ? !error && <p role="status">Opening the transcript…</p> : <>
        {tab === "home" && <Overview {...props} />}
        {tab === "source" && <Transcript {...props} />}
        {tab === "history" && <History {...props} refresh={refresh} />}
        {tab === "issue" && <Issue key={issue.id} {...props} issue={issue} notice={notice} />}
        {tab === "new" && <NewQuestion {...props} />}
        {tab === "note" && <Contribution {...props} />}
        {tab === "review" && <Review {...props} note={data.events.find(e => e.id === view.target)} />}
        <footer className="iq-between"><span>Episteme · Local review</span><a href="/practice">Other investigations →</a></footer>
      </>}
    </main>
  </div>;
}
