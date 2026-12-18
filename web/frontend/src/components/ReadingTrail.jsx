import { useEffect, useRef, useState } from "react";
import { NODE_TYPES } from "./Graph.jsx";
import "./ReadingTrail.css";

const modes = {
  conjunctive: "This argument needs all of these premises.",
  disjunctive: "Any one of these premises would suffice.",
  independent: "Each premise contributes separately.",
};

function role(node) {
  return NODE_TYPES[node.is_root ? "thesis" : node.node_type || node.type] || NODE_TYPES.claim;
}

function title(node) {
  if (node.is_root && node.notes) return node.notes;
  return node.label || node.notes || "Untitled";
}

// Only walk one step. A reader can follow cycles deliberately or jump to
// disconnected nodes, without expanding a tree or counting mirrored links.
function neighbours(id, nodes, edges = []) {
  const reasons = new Map(), assumptions = [], objections = [], related = [], uses = new Map();
  const local = [];
  for (const edge of edges) {
    const from = edge.source?.id ?? edge.source;
    const to = edge.target?.id ?? edge.target;
    if (id !== from && id !== to) continue;
    const incoming = id === to;
    const node = nodes.get(incoming ? from : to);
    if (node) local.push({ edge, incoming, node });
  }

  // graph_io mirrors grounds with an argument. Keep its argument grouping
  // and support mode, even when more than one argument uses the premise.
  const supported = new Set(local.filter(x => x.incoming && x.edge.type === "supports").map(x => x.node.id));
  for (const { edge, incoming, node } of local) {
    const { type } = edge;
    if (type === "supports" || type === "grounds") {
      if (!incoming) {
        uses.set("premise:" + node.id, { node, label: "Uses this as a premise" });
        continue;
      }
      if (type === "grounds" && supported.has(node.id)) continue;
      const key = edge.argument_id || node.id;
      if (!reasons.has(key)) reasons.set(key, { key, edge, premises: new Map() });
      reasons.get(key).premises.set(node.id, { node });
    } else if (type === "assumes") {
      // Unlike supports, assumes points from the conclusion to the premise.
      if (incoming) uses.set(node.id, { node, label: "Assumes this" });
      else assumptions.push({ node });
    } else if (type === "supersedes") {
      related.push({ node, label: incoming ? "Newer version" : "Earlier version", note: edge.notes });
    } else {
      const list = incoming ? objections : related;
      list.push({ node, label: incoming ? `This ${type} the current claim` : `Current position ${type} this`, note: edge.notes });
    }
  }
  return { reasons, assumptions, objections, related, uses: [...uses.values()] };
}

function webLink(value) {
  try {
    const url = new URL(value);
    if (["https:", "http:"].includes(url.protocol) && !url.username && !url.password) return url.href;
  } catch { /* A source can also be a plain citation. */ }
}

function Source({ node }) {
  const record = node.provenance_detail || {};
  const recorded = node.provenance === "recorded";
  const citations = [...new Set([record.url, node.source].filter(Boolean))];
  return (
    <section className="trail-source">
      <strong>{recorded ? "Recorded source" : "Unverified source"}</strong>
      <p>{recorded ? "The workspace records this source. Check whether it supports the claim."
        : "The workspace has no recorded source for this evidence."}</p>
      {record.quote && <blockquote>{record.quote}</blockquote>}
      {citations.map(value => {
        const url = webLink(value);
        return <p key={value}>{url
          ? <a href={url} target="_blank" rel="noopener noreferrer">{url} ↗</a>
          : value}</p>;
      })}
      {record.evidence_id && <p>Library evidence <code>{record.evidence_id}</code></p>}
      {record.source_id != null && <p>Legacy source <code>{record.source_id}</code></p>}
      {record.retrieved_at && <p>Retrieved {record.retrieved_at}</p>}
    </section>
  );
}

function Links({ items, visit, current }) {
  return items.map(({ node, label, note }, i) => (
    <button key={i} type="button" className="trail-link" onClick={() => visit(node.id)} disabled={node === current}>
      <span className="trail-meta">
        <strong style={{ color: role(node).color }}>{role(node).label}</strong>
        {node.type === "evidence" && (node.provenance === "recorded" ? " · recorded" : " · unverified")}
        {node.status && ` · ${node.status}`}
        {label && ` · ${label}`}
        {node === current && " · Refers to itself"}
      </span>
      {title(node)}
      {note && <span className="trail-meta">{note}</span>}
      {node !== current && <span className="trail-arrow" aria-hidden="true">→</span>}
    </button>
  ));
}

export default function ReadingTrail({ graph, onInspect, initialId }) {
  const nodes = new Map(graph?.nodes?.map(n => [n.id, n]));
  const start = nodes.get(initialId) || graph?.nodes?.find(n => n.is_root) ||
    graph?.nodes?.find(n => n.node_type === "thesis") || graph?.nodes?.[0];
  if (!start) return <p>This workspace has no claims or evidence to explore yet.</p>;
  return <Trail key={start.id} graph={graph} nodes={nodes} start={start} onInspect={onInspect} />;
}

function Trail({ graph, nodes, start, onInspect }) {
  const [history, setHistory] = useState([start]);
  // Drop the path if the graph was replaced, even if the new fork shares IDs.
  const trail = history.every(item => nodes.get(item.id) === item) ? history : [start];
  const node = trail[trail.length - 1];
  const header = useRef(null);
  const moved = useRef(false);
  const { reasons, assumptions, objections, uses, related } = neighbours(node.id, nodes, graph.edges);
  const challenges = node.defeaters || [];
  const visit = id => {
    const next = nodes.get(id);
    if (!next || next === node) return;
    const index = trail.indexOf(next);
    moved.current = true;
    setHistory(index < 0 ? [...trail, next] : trail.slice(0, index + 1));
  };
  const links = items => <Links items={items} visit={visit} current={node} />;
  useEffect(() => {
    if (moved.current) {
      header.current.focus({ preventScroll: true });
      header.current.scrollIntoView({ block: "start" });
      moved.current = false;
    }
  }, [node]);

  return (
    <section className="reading-trail" aria-label="Explore the reasoning">
      <nav aria-label="Reading path">
        {trail.length > 1 && <button type="button" className="btn" onClick={() => visit(trail[trail.length - 2].id)}>← Back</button>}
        {trail.length > 2 && <button type="button" className="btn" onClick={() => visit(start.id)}>Return to start</button>}
        <select className="btn" aria-label="Jump to any item" value="" onChange={e => visit(e.target.value)}>
          <option value="" disabled>Browse {nodes.size} {nodes.size === 1 ? "item" : "items"}</option>
          {graph.nodes.map(n => <option key={n.id} value={n.id}>{role(n).label} · {title(n).slice(0, 120)}</option>)}
        </select>
        {onInspect && <button type="button" className="btn" onClick={() => onInspect(node.id)}>Open in Inspect</button>}
      </nav>
      <article key={node.id}>
        <div className="trail-meta">
          <strong style={{ color: role(node).color }}>{role(node).label}</strong>
          {node.status && ` · ${node.status}`}
          {node.atms && ` · ${node.atms} in the working model`}
        </div>
        <h2 ref={header} tabIndex={-1}>{title(node)}</h2>
        {node.notes && node.notes !== title(node) && <p>{node.notes}</p>}
        {node.type === "evidence" && <Source node={node} />}

        {reasons.size > 0 && <section>
          <h3>What supports this?</h3>
          {trail.length === 1 && <p className="trail-meta">Choose a reason to see what it rests on. Follow the links until you reach a source or a gap.</p>}
          {[...reasons.values()].map(({ key, edge, premises }) => (
            <div key={key} className="trail-argument">
              {edge.label && !/^(supports|grounds): /.test(edge.label) && <strong>{edge.label}</strong>}
              {premises.size > 1 && <p className="trail-meta">{modes[edge.support_mode]}</p>}
              {links([...premises.values()])}
            </div>
          ))}
        </section>}
        {!reasons.size && node.type !== "evidence" && <p className="trail-meta">No supporting argument is linked here.</p>}
        {assumptions.length > 0 && <details open>
          <summary>What does this assume?</summary>
          {links(assumptions)}
        </details>}
        {(objections.length > 0 || challenges.length > 0) && <details open>
          <summary>Objections and limits</summary>
          {links(objections)}
          {challenges.map(d => (
            <div key={`${d.argument_id}-${d.index}`} className="trail-objection">
              <strong>{d.status === "active" ? "Unresolved" : d.status} · {d.type}</strong>
              {d.argument_label && <p className="trail-meta">On {d.argument_label}</p>}
              <p>{d.description}</p>
              {d.response && <p>Response · {d.response}</p>}
            </div>
          ))}
          {challenges.some(d => d.response) && <p className="trail-meta">These are working responses. Check Summary for pending reviews.</p>}
        </details>}
        {uses.length > 0 && <details>
          <summary>If this changed, what would need another look?</summary>
          <p>These conclusions rely on this item directly. Other arguments may still support them.</p>
          {links(uses)}
        </details>}
        {related.length > 0 && <details>
          <summary>History and other connections</summary>
          {links(related)}
        </details>}
      </article>
    </section>
  );
}
