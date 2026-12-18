import { useEffect, useRef, useState } from "react";
import { ThemeToggle } from "./ThemeToggle.jsx";
import Lesson from "./Lesson.jsx";
import PeerDiscussion from "./PeerDiscussion.jsx";
import { signer } from "../peerIdentity.js";
import { demoInvite, peerInfo } from "../api.js";
import "./PeerRoom.css";

function Join({ demo, join, busy }) {
  const [code, setCode] = useState("");
  return <main className="lesson lr-welcome">
    <div className="lr-tag">{demo ? "Local practice" : "Private invitation"}</div>
    <h1>Check the reasoning together</h1>
    <p className="lr-lead">Read the evidence, challenge an explanation and see how a correction changes the examples. A second participant must review each proposal.</p>
    <section className="lr-sheet">
      {demo ? <>
        <h2>Try a signed review</h2>
        <p>This demonstration includes simulated contributions. Use a separate browser profile for each participant. An observer can replay changes without editing.</p>
        <div className="lr-actions">
          <button className="lr-primary" disabled={busy} onClick={() => join(null, "participant")}>Join as participant</button>
          <button disabled={busy} onClick={() => join(null, "observer")}>Join as observer</button>
        </div>
      </> : <form onSubmit={e => { e.preventDefault(); join(code.trim()); }}>
        <label>Invitation code<input type="password" required autoComplete="off" value={code} onChange={e => setCode(e.target.value)} /></label>
        <button className="lr-primary" disabled={busy || !code.trim()}>Join review</button>
      </form>}
      <p className="lr-muted">Joining creates a signing key in this browser profile. Use a profile only you control. Your contributions and review decisions remain in the local history under a pseudonym. Leave out personal information.</p>
    </section>
  </main>;
}

function History({ data, replay, download, busy }) {
  const { history, reading, members, head } = data;
  const actions = history.filter(event => event.claim);
  const label = event => members[event.actor]?.label || event.actor;
  return <section className="pr-history">
    <h2>Replay history</h2>
    <p>Open the original explanation or stop after a signed change. Each view is rebuilt from the record. Access status and the download always cover the full history.</p>
    <div className="lr-actions"><button disabled={busy} onClick={() => replay(0)}>View original</button></div>
    <ol>
      {actions.map(event => <li key={event.id}>
        <div>
          <div className="lr-tag">{reading.steps.find(s => s.claim === event.claim)?.heading}</div>
          <strong>{label(event)}</strong> {event.type === "challenge" ? "raised a challenge" :
            event.decision === "accept" ? "accepted a correction" : "disputed a challenge"}
          <div className="lr-muted">{new Date(event.at * 1000).toLocaleString()} · {event.id.slice(0, 12)}</div>
        </div>
        <button disabled={busy} onClick={() => replay(event.seq, event.claim)}>View change {event.seq} →</button>
      </li>)}
    </ol>
    {!actions.length && <p>No challenges yet.</p>}
    <details>
      <summary>Access history</summary>
      {history.filter(e => !e.claim).map(e => <p key={e.id}>
        #{e.seq} · {new Date(e.at * 1000).toLocaleString()} · {e.type === "invite" ? "Local operator issued an invitation" :
          e.type === "join" ? label(e) + " joined" : "Local operator revoked access for " + members[e.target].label}
      </p>)}
    </details>
    <div className="lr-sheet">
      <h3>Verify a copy offline</h3>
      <p>Save this receipt separately. The download includes the private reading, public signing keys, proposals and decisions. Keep it private.</p>
      <code className="lr-code">{head}</code>
      <button onClick={download} disabled={busy}>Download signed history</button>
    </div>
  </section>;
}

function Workroom({ data, busy, run, identity, update }) {
  const [tab, setTab] = useState("discuss");
  const [focus, setFocus] = useState(data.reading.compare[0]);
  const [draft, start] = useState(null);
  const { actor, members, threads, reading, head } = data;
  const me = members[actor];
  const historical = data.seq != null;
  const pending = threads.filter(t => t.status === "pending").length;
  const disputed = threads.filter(t => t.status === "disputed").length;
  const accepted = threads.filter(t => t.status === "accepted").length;

  function discuss(claim) {
    setFocus(claim);
    setTab("discuss");
    window.scrollTo(0, 0);
  }
  function replay(seq, claim) {
    return run(async () => {
      const result = await identity.read(head, seq);
      update(result);
      if (claim || seq === 0) discuss(claim || focus);
    });
  }
  function submit(action) {
    return run(async () => {
      const result = await identity.submit(head, action);
      update(result);
    });
  }
  function download() {
    return run(async () => {
      const bundle = await identity.read(head, null, "export");
      const url = URL.createObjectURL(new Blob([JSON.stringify(bundle)], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "peer-review-" + head.slice(0, 12) + ".json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  }
  return <main className="lesson pr-main">
    <div className="pr-row">
      <div className="lr-tag">{reading.topic}</div>
      <div className="lr-muted">{me.label} · {actor.slice(5, 15)}</div>
    </div>
    <h1>{reading.title}</h1>
    <p className="pr-note">{reading.basis}</p>
    <div className="pr-row">
      <nav className="lr-actions" aria-label="Review views">
        {[["discuss", "Examine claims"], ["lesson", "Read investigation"], ["history", "Replay history"]].map(([id, label]) =>
          <button key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>{label}</button>)}
      </nav>
      {!historical && <button disabled={busy} onClick={() => replay(null)}>Refresh</button>}
    </div>
    {historical && <div className="pr-row pr-past" role="status">
      <strong>{data.seq === 0 ? "Original reading" : "After change " + data.seq} · Read only</strong>
      <button disabled={busy} onClick={() => replay(null)}>Return to latest</button>
    </div>}
    <div className="pr-counts" aria-live="polite">
      <span>{pending} awaiting review</span><span>{accepted} accepted</span><span>{disputed} disputed</span>
      <span>Receipt {(data.snapshot || head).slice(0, 12)}</span>
    </div>
    <div hidden={tab !== "discuss"}>
      <PeerDiscussion key={data.snapshot || "current"} reading={reading} threads={threads} actor={actor} members={members}
        canWrite={!historical && me.role === "participant"} send={submit} busy={busy}
        claim={focus} select={setFocus} draft={draft} start={start} historical={historical} />
    </div>
    {draft && tab !== "discuss" && <p role="status">Finish or cancel your draft in Examine claims before switching claims or replaying history.</p>}
    {tab === "lesson" && <Lesson key={data.snapshot || head} reading={reading} condition="B" onDiscuss={draft ? null : discuss} />}
    {tab === "history" && <History data={data} replay={replay} download={download} busy={busy || !!draft} />}
  </main>;
}

export default function PeerRoom() {
  const identity = useRef(null);
  const [info, setInfo] = useState(null);
  const [data, update] = useState(null);
  const [busy, working] = useState(false);
  const [error, warn] = useState("");
  async function run(action) {
    if (busy) return false;
    warn(""); working(true);
    try { await action(); return true; }
    catch (e) {
      warn(e.message || "Could not open the signed record.");
      window.scrollTo(0, 0);
      return false;
    }
    finally { working(false); }
  }
  useEffect(() => {
    run(async () => {
      const details = await peerInfo();
      setInfo(details);
      identity.current = await signer(details.room);
      if (identity.current) update(await identity.current.read(details.head));
    });
  }, []);
  function join(code, role) {
    return run(async () => {
      identity.current = await signer(info.room, true);
      if (role) code = (await demoInvite(role)).code;
      update(await identity.current.join(code));
    });
  }
  return <div className="lr-reader">
    <header><strong>Episteme</strong><span>Peer review</span>
      <span>{info?.mode === "demo" ? "Simulated exercise" : "Private room"}</span>
      <ThemeToggle />
    </header>
    {error && <div role="alert">{error}</div>}
    {data ? <Workroom data={data} update={update} identity={identity.current} run={run} busy={busy} />
      : info && <Join demo={info.mode === "demo"} join={join} busy={busy} />}
  </div>;
}
