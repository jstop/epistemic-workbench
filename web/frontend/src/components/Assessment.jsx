import { useState } from "react";

function Question({ item, number, answer, update }) {
  const skipped = answer === null;
  return <fieldset className="lr-sheet">
    <legend>Question {number}</legend>
    <p>{item.prompt}</p>
    {skipped ? <p>Skipped. This will be marked missing.</p> : <>
      {item.choices.map((choice, i) => <label key={i} className="lr-option">
        <input type="radio" required name={item.id} checked={answer?.choice === i}
          onChange={() => update({ ...answer, choice: i })} />{choice}
      </label>)}
      <label>Your reasoning
        <textarea required maxLength={4000} rows={3} value={answer?.reason ?? ""}
          onChange={e => update({ ...answer, reason: e.target.value })}
          placeholder="What matters here? Give your reason and any limits." />
      </label>
      <label>How confident are you that your choice is correct? (%)
        <input type="number" inputMode="numeric" min="0" max="100" placeholder="0–100" required
          value={answer?.confidence ?? ""} onChange={e => update({ ...answer, confidence: e.target.value })} />
      </label>
    </>}
    <button type="button" className="lr-link" onClick={() => update(skipped ? {} : null)}>
      {skipped ? "Answer this question" : "Skip this question"}
    </button>
  </fieldset>;
}

export default function Assessment({ session, submit, busy }) {
  const { reading, questions } = session;
  const [answers, setAnswers] = useState({});
  const [challenge, setChallenge] = useState(null);
  const [help, setHelp] = useState(false);
  const skipped = questions.filter(q => answers[q.id] === null).length;
  function send(event) {
    event.preventDefault();
    const responses = Object.fromEntries(Object.entries(answers)
      .filter(([, a]) => a).map(([id, a]) => [id, { ...a, confidence: Number(a.confidence) }]));
    submit(responses, challenge, help);
  }
  return <form className="lr-assess" onSubmit={send}>
    <h1>{reading ? "Try it yourself" : "What do you remember?"}</h1>
    <p>{reading ? "You can revisit the reading while you work. Your draft stays here until you leave the page." :
      "Work from memory without consulting the reading."} Explain each choice and give your confidence before submitting. You may skip any item.</p>
    {questions.map((q, i) => <Question key={q.id} item={q} number={i+1} answer={answers[q.id]}
      update={a => setAnswers({ ...answers, [q.id]: a })} />)}
    {reading && <fieldset className="lr-sheet">
      <legend>Challenge the investigation</legend>
      <p>Is a claim too broad or missing evidence? Help another reader improve it. Proposals stay separate and unreviewed.</p>
      <label className="lr-check"><input type="checkbox" checked={!!challenge}
        onChange={e => setChallenge(e.target.checked ? { claim: "", reason: "", correction: "", source: "" } : null)} />
        Add a challenge or correction</label>
      {challenge && <>
        <label>Claim to challenge<select value={challenge.claim} required onChange={e => setChallenge({ ...challenge, claim: e.target.value })}>
          <option value="">Choose a claim</option>
          {reading.steps.map(s => <option key={s.claim} value={s.claim}>{s.heading}</option>)}
        </select></label>
        {challenge.claim && <p>{reading.steps.find(s => s.claim === challenge.claim).explanation}</p>}
        {[["reason", "What is wrong or uncertain?"], ["correction", "Proposed correction (optional)"], ["source", "Supporting source or test (optional)"]].map(([key, label]) =>
          <label key={key}>{label}<textarea rows={2} required={key === "reason"} maxLength={4000} value={challenge[key]}
            onChange={e => setChallenge({ ...challenge, [key]: e.target.value })} /></label>)}
      </>}
    </fieldset>}
    <label className="lr-check"><input type="checkbox" checked={help} onChange={e => setHelp(e.target.checked)} />I used help beyond the supplied material.</label>
    <p className="lr-muted">{skipped} of {questions.length} skipped. You can submit once. No grades will be shown here.</p>
    <button className="lr-primary" disabled={busy}>Submit responses</button>
  </form>;
}
