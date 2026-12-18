import { useEffect, useRef, useState } from "react";

export const stamp = time => time.startsWith("00:") ? time.slice(3) : time;

export function interval(data, span) {
  const from = stamp(data.lines[span.start - 1].time);
  const to = stamp(data.lines[span.end - 1].time);
  return from === to ? from : from + "–" + to;
}

export function Passage({ data, span, open }) {
  const chunks = [];
  for (let i = span.start; i <= span.end; i++) {
    const line = data.lines[i - 1];
    const last = chunks[chunks.length - 1];
    const turn = span.turns?.find(t => t.start === i);
    if (!last || turn || (!span.turns && /[.?!-]$/.test(last.text))) chunks.push({ ...line, speaker:turn?.speaker });
    else last.text += " " + line.text;
  }
  return <figure className="iq-passage">
    <figcaption>
      <span className="iq-time">{interval(data, span)}</span>
      {open && <button type="button" className="lr-link" onClick={() => open(span)}>Read in context ↗</button>}
    </figcaption>
    {chunks.map((chunk, i) => <div key={i}>
      {chunk.speaker && <small className="iq-speaker">{chunk.speaker} · inferred</small>}
      <blockquote>{chunk.text}</blockquote>
    </div>)}
  </figure>;
}

function findMatches(lines, input) {
  const query = input.trim().toLowerCase().replace(/\s+/g, " ");
  if (!query) return [];
  const starts = [];
  let text = "";
  lines.forEach(line => {
    starts.push(text.length);
    text += line.text.trim().toLowerCase().replace(/\s+/g, " ") + " ";
  });
  const results = [];
  let i = 0;
  for (let pos = text.indexOf(query); pos >= 0; pos = text.indexOf(query, pos + query.length)) {
    while (starts[i + 1] <= pos) i++;
    const start = i + 1;
    while (starts[i + 1] < pos + query.length) i++;
    results.push({ start, end: i + 1 });
  }
  return results;
}

export function Transcript({ data, view, go }) {
  const [selection, select] = useState(view.span);
  const [anchor, setAnchor] = useState(null);
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const pane = useRef(null);
  const hits = findMatches(data.lines, query);
  const locate = line => {
    const box = pane.current;
    const row = box.children[line - 1];
    if (row) box.scrollTop = row.offsetTop - 60;
  };
  useEffect(() => { if (view.span) locate(view.span.start); }, [view]);
  function jump(matches, index) {
    setCursor(index);
    setAnchor(null);
    const hit = matches[index];
    select(hit);
    if (hit) locate(hit.start);
  }
  function pick(n) {
    if (!anchor) {
      setAnchor(n);
      select({start: n, end: n});
    } else {
      select({ start: Math.min(n, anchor), end: Math.max(n, anchor) });
      setAnchor(null);
    }
  }
  const linked = selection ? data.issues.filter(q =>
    q.passages.some(p => p.start <= selection.end && p.end >= selection.start)) : [];
  const prev = view.id ? { page: "issue", id: view.id } : { page: "home" };
  return <section>
    <button className="lr-link" onClick={() => go(prev)}>← {view.id ? "Back to question" : "Overview"}</button>
    <h1>Full transcript</h1>
    <p className="lr-muted">{data.source.title} · {data.caution}</p>
    <div className="iq-find">
      <input type="search" aria-label="Find in transcript" value={query} placeholder="Find words in the transcript"
        onChange={e => { setQuery(e.target.value); jump(findMatches(data.lines, e.target.value), 0); }}
        onKeyDown={e => { if (e.key === "Enter" && hits.length) jump(hits, (cursor + 1) % hits.length); }} />
      {query && <><span role="status">{hits.length ? (cursor + 1) + " / " + hits.length : "No match"}</span>
        <button disabled={!hits.length} aria-label="Previous match" onClick={() => jump(hits, (cursor - 1 + hits.length) % hits.length)}>↑</button>
        <button disabled={!hits.length} aria-label="Next match" onClick={() => jump(hits, (cursor + 1) % hits.length)}>↓</button></>}
    </div>
    <div className="iq-columns iq-transcript">
      <aside>
        <h2>{selection ? interval(data, selection) : "Select a passage"}</h2>
        <p className="lr-muted">{anchor ? "Choose the last line to extend this selection." : "Choose the first and last timestamps to select a passage."}</p>
        {selection && <>
          <div className="lr-actions">
            <button className="lr-primary" onClick={() => go({page:"new", span:selection, id:view.id})}>Ask a question</button>
            {data.issues.length > 0 && <button onClick={() => go({page:"note", span:selection, id:view.id || linked[0]?.id || data.issues[0].id, pickIssue:true})}>Cite this passage</button>}
            <button className="lr-link" onClick={() => { select(null); setAnchor(null); }}>Clear selection</button>
          </div>
          {linked.map(q => <button className="lr-link" key={q.id} onClick={() => go({page:"issue", id:q.id})}>{q.title} →</button>)}
        </>}
      </aside>
      <div className="iq-lines" role="region" aria-label="Meeting transcript" tabIndex={0} ref={pane}>
        {data.lines.map((line, i) => {
          const number = i + 1;
          const selected = !!selection && selection.start <= number && selection.end >= number;
          return <div key={number} className={selected ? "is-selected" : ""}>
            <button aria-label={"Line " + number + " at " + stamp(line.time)}
              aria-pressed={selected} className="iq-time" onClick={() => pick(number)}>{stamp(line.time)}</button>
            <span>{line.text}</span>
          </div>;
        })}
      </div>
    </div>
  </section>;
}
