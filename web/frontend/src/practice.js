// Predictions constrain a small table, never the set of things a reader may believe.
export function suggest({ reading, focus, selected }, values) {
  const { compare, cases, steps } = reading;
  const heading = id => steps.find(s => s.claim === id).heading;
  const known = selected.map((row, i) => [row, values[i]]).filter(([, v]) => v !== null);
  const matches = compare.filter((id, column) =>
    known.every(([row, v]) => cases[row].cells[column].result === v));
  const different = focus && known.find(([row, v]) => cases[row].cells[compare.indexOf(focus)].result !== v);
  const match = matches.length === 1 ? matches[0] : null;
  let inference;
  if (!known.length) inference = "No definite predictions to compare. You can begin anywhere.";
  else if (!matches.length) inference = "No listed interpretation fits your predictions. There may be a missing alternative.";
  else if (!match) inference = "Several interpretations fit your definite predictions. " + matches.map(heading).join(" · ");
  else inference = "One listed pattern fits your definite predictions. It’s “" + heading(match) + "”. Your reasoning may differ.";
  let first = steps[0].claim;
  let why = "Start with the background, or choose the distinction you care about.";
  if (match && known.length === selected.length) {
    if (!focus) {
      const others = compare.filter(id => id !== match);
      first = others[0];
      why = "Try a contrasting view first. It gives a different answer on at least one example.";
    } else if (different) {
      first = focus;
      why = "Start with “" + heading(focus) + "”. Your prediction for “" + cases[different[0]].label +
        "” differs from this reading. Check the source before deciding.";
    } else {
      first = compare.find(id => id !== focus);
      why = "Your examples fit the proposed rule. Try “" + heading(first) + "” to see where the outcomes diverge.";
    }
    const contrast = known.find(([row, v]) => cases[row].cells[compare.indexOf(first)].result !== v);
    if (contrast) {
      const example = cases[contrast[0]];
      const cell = example.cells[compare.indexOf(first)];
      why += " For “" + example.label + "”, " + heading(first) + " predicts “" + cell.result + "”. " + cell.why;
    }
  }
  return { first, matches, inference, why };
}

const hex = value => Array.from(new Uint8Array(value), b => b.toString(16).padStart(2, "0")).join("");

export async function record(events) {
  let previous = events[0].edition;
  const chain = [];
  for (const event of events) {
    const message = JSON.stringify({ previous, ...event });
    previous = hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(message)));
    chain.push({ message, digest: previous });
  }
  return { head: previous, bundle: { protocol: "practice/v1", events: chain } };
}
