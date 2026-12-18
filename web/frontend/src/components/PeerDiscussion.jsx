import { useState } from "react";
import { Citation } from "./Lesson.jsx";
import "./PeerDiscussion.css";

const statusLabel = {
  pending: "Awaiting review", accepted: "Accepted by peer",
  disputed: "Disputed", stale: "Earlier version",
};

function outcomes(reading, claim) {
  const column = reading.compare.indexOf(claim);
  return column < 0 ? [] : reading.cases.map(c => c.cells[column]);
}

function changed(before, after) {
  return before.result !== after.result || before.why !== after.why;
}

function Cases({ cases, before, after }) {
  if (!before.length) return null;
  return <dl className="pd-cases">
    {before.map((cell, i) => {
      const next = after?.[i];
      const differs = next && changed(cell, next);
      return <div key={i}>
        <dt>{cases[i].label}</dt>
        <dd>
          <div className="lr-muted">{cases[i].facts}</div>
          {differs && <div className="lr-muted">Before · {cell.result} · {cell.why}</div>}
          <strong>{differs ? next.result : cell.result}</strong> · {differs ? next.why : cell.why}
          {next && !differs && <span className="lr-muted"> · Unchanged</span>}
        </dd>
      </div>;
    })}
  </dl>;
}

function ChallengeForm({ reading, step, propose, send, busy, close }) {
  // Keep the exact version the contributor saw. A refresh must never silently
  // attach a draft to someone else's newly accepted explanation.
  const [base] = useState(() => ({ ...step, cells: outcomes(reading, step.claim) }));
  const [reason, setReason] = useState("");
  const [sourceClaim, cite] = useState(base.claim);
  const [include, setInclude] = useState(propose);
  const [correction, revise] = useState(base.explanation);
  const [cells, edit] = useState(base.cells);
  const passage = reading.steps.find(s => s.claim === sourceClaim);
  const stale = step.version !== base.version;
  const unchanged = correction === base.explanation && !cells.some((cell, i) => changed(base.cells[i], cell));
  const incomplete = !correction.trim() || cells.some(c => !c.result.trim() || !c.why.trim());
  const disabled = busy || stale || !reason.trim() || (include && (unchanged || incomplete));
  const modify = (index, patch) => edit(cells.map((c, i) => index === i ? { ...c, ...patch } : c));
  async function submit(e) {
    e.preventDefault();
    if (!disabled && await send({
      type: "challenge", claim: base.claim, version: base.version, reason,
      source: passage.evidence.evidence_id, source_claim: sourceClaim,
      correction: include ? correction : "", cells: include ? cells : [],
    })) close();
  }
  return <form onSubmit={submit} className="pd-form">
    <h3>Challenge this explanation</h3>
    {stale && <p role="alert">The claim changed while you were editing. Save your text, cancel this draft and check the current version before signing.</p>}
    <label>Reason for challenge
      <textarea required rows={3} maxLength={4000} value={reason} onChange={e => setReason(e.target.value)}
        placeholder="What does this explanation miss or get wrong?" />
    </label>
    <label>Source to cite
      <select value={sourceClaim} onChange={e => cite(e.target.value)}>
        {reading.steps.map(s => <option key={s.claim} value={s.claim}>{s.heading} · {s.section}</option>)}
      </select>
    </label>
    {sourceClaim !== step.claim && <Citation step={passage} />}
    <label className="lr-check"><input type="checkbox" checked={include} onChange={e => setInclude(e.target.checked)} />
      Include a correction</label>
    {include && <>
      <label>Proposed explanation
        <textarea required rows={4} maxLength={4000} value={correction} onChange={e => revise(e.target.value)} />
      </label>
      {!!cells.length && <p>Check each example. Edit any result or reasoning that would change.</p>}
      {cells.map((cell, i) => {
        const example = reading.cases[i];
        return <fieldset className="pd-case" key={i}>
          <legend>{example.label}</legend>
          {example.facts}
          <div>
            <label>Result for {example.label}
              <input required maxLength={4000} value={cell.result} onChange={e => modify(i, { result: e.target.value })} />
            </label>
            <label>Reason for {example.label}
              <textarea required rows={2} maxLength={4000} value={cell.why} onChange={e => modify(i, { why: e.target.value })} />
            </label>
          </div>
        </fieldset>;
      })}
      {unchanged ? <p className="lr-muted">Change the explanation or an example to propose a correction.</p> :
        <div className="pd-preview">
          <strong>Preview if a peer accepts</strong>
          <p>{correction}</p>
          <Cases cases={reading.cases} before={base.cells} after={cells} />
        </div>}
    </>}
    <div className="lr-actions">
      <button className="lr-primary" disabled={disabled}>Sign challenge</button>
      <button type="button" onClick={close} disabled={busy}>Cancel</button>
    </div>
  </form>;
}

function ReviewForm({ thread, send, busy }) {
  const [reason, setReason] = useState("");
  const review = decision => send({ type: "review", thread: thread.id, decision, reason });
  return <div className="pd-form">
    <label>Review reason
      <textarea rows={2} maxLength={4000} required value={reason} onChange={e => setReason(e.target.value)}
        placeholder="Which evidence supports your decision?" />
    </label>
    <p className="lr-muted">Your decision will be signed. A dispute leaves the current explanation in place.</p>
    <div className="lr-actions">
      {thread.correction && <button className="lr-primary" disabled={busy || !reason.trim()}
        onClick={() => review("accept")}>Accept correction</button>}
      <button disabled={busy || !reason.trim()} onClick={() => review("dispute")}>Dispute challenge</button>
    </div>
  </div>;
}

function Byline({ record, members }) {
  const member = members[record.actor];
  const time = new Date(record.at * 1000);
  return <div className="lr-muted">
    <strong>{member?.label || record.actor}</strong>{member?.revoked && " · Access revoked"} ·{" "}
    <time dateTime={time.toISOString()}>{time.toLocaleString()}</time>
  </div>;
}

function Thread({ thread: t, reading, actor, members, canWrite, send, busy }) {
  const source = reading.steps.find(s => s.claim === t.source_claim);
  const reviewable = t.status === "pending" && canWrite && t.actor !== actor && !members[t.actor]?.revoked;
  return <article className="lr-sheet pd-thread">
    <div className="pd-head">
      <Byline record={t} members={members} />
      <strong className="pd-status" data-status={t.status}>{statusLabel[t.status]}</strong>
    </div>
    <p className="lr-lead">{t.reason}</p>
    <details>
      <summary>Citation · {source.section}</summary>
      <Citation step={source} />
    </details>
    <div className="pd-change">
      <strong>{t.correction ? "Before" : "Challenged explanation"}</strong>
      <p>{t.before}</p>
      {t.correction && <>
        <strong>{t.status === "accepted" ? "Accepted correction" : "Proposed correction"}</strong>
        <p>{t.correction}</p>
      </>}
      <Cases cases={reading.cases} before={t.before_cells} after={t.cells} />
      {!!t.affected.length && <p className="lr-muted">Also recheck {t.affected.map(id =>
        reading.steps.find(s => s.claim === id)?.heading || id).join(", ")}.</p>}
    </div>
    {t.review && <div className="pd-decision">
      <Byline record={t.review} members={members} />
      <p>{t.review.reason}</p>
    </div>}
    {t.status === "stale" && <p>This challenge applies to an earlier version. Compare it with the current explanation before raising it again.</p>}
    {t.status === "pending" && members[t.actor]?.revoked && <p>The author’s access was revoked. This proposal can no longer be reviewed.</p>}
    {t.status === "pending" && t.actor === actor && <p className="lr-muted">A different participant must review your challenge.</p>}
    <details>
      <summary>Signed record · {t.id.slice(0, 12)}</summary>
      Claim version<code>{t.version}</code>
      Challenge signer<code>{t.actor}</code>
      Challenge receipt<code>{t.id}</code>
      {t.review && <>Review signer<code>{t.review.actor}</code>Review receipt<code>{t.review.id}</code></>}
    </details>
    {reviewable && <ReviewForm thread={t} send={send} busy={busy} />}
  </article>;
}

export default function PeerDiscussion({ reading, threads, actor, members, canWrite, send, busy,
  claim, select, draft, start, historical }) {
  const step = reading.steps.find(s => s.claim === claim) || reading.steps[0];
  const history = threads.filter(t => t.claim === step.claim).reverse();
  const accepted = history.find(t => t.status === "accepted");
  return <section className="peer-discussion" aria-label="Claim discussion">
    <label>Claim to examine
      <select value={step.claim} onChange={e => select(e.target.value)} disabled={!!draft || busy}>
        {reading.steps.map(s => {
          const records = threads.filter(t => t.claim === s.claim);
          const statuses = [...new Set(records.map(t => statusLabel[t.status]))];
          return <option key={s.claim} value={s.claim}>{[s.heading, ...statuses].join(" · ")}</option>;
        })}
      </select>
    </label>
    <article className="lr-sheet">
      <div className="lr-tag">{historical ? "Explanation at this point" : "Current explanation"}</div>
      <h2>{step.heading}</h2>
      {accepted && <p className="lr-muted">Corrected by {members[accepted.actor].label} · Accepted by {members[accepted.review.actor].label}</p>}
      <p className="lr-lead">{step.explanation}</p>
      <Citation key={step.claim} step={step} />
      <p>{step.scope}</p>
      <Cases cases={reading.cases} before={outcomes(reading, step.claim)} />
      {canWrite && (draft ? <ChallengeForm key={step.claim} step={step} reading={reading}
        propose={draft === "correction"} send={send} busy={busy} close={() => start(null)} /> :
        <div className="lr-actions">
          <button className="lr-primary" disabled={busy} onClick={() => start("correction")}>Propose a correction</button>
          <button disabled={busy} onClick={() => start("objection")}>Challenge this claim</button>
        </div>)}
    </article>
    <h3>Discussion history · {history.length}</h3>
    <p className="lr-muted">Peer decisions affect this shared reading only. The original investigation and owner review remain separate.</p>
    {history.length === 0 && <p>No challenges for this claim yet.</p>}
    {history.map(t => <Thread key={t.id} thread={t} reading={reading} actor={actor}
      members={members} canWrite={canWrite} send={send} busy={busy} />)}
  </section>;
}
