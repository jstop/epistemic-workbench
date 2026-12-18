import { bandMoved, bandText } from "./DerivedMethods.jsx";
import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import * as d3 from "d3";

// Argument graph. Nodes are cards that can be read; edges are quiet curves
// whose labels appear only for the node under the cursor or the selection.
// One visual channel per fact: left bar = dialectical role, dot = ATMS status,
// number = confidence, small dots = defeaters, dashed border = asserted
// evidence, fade = superseded / retired.
//
// Focus mode shows one inference at a time: the selected node, what it rests
// on, what it supports, and what attacks it — laid out the same layered way.
// Click selects (and re-centres focus); double-click opens Inspect.

export const EDGE_TYPES = {
  supports: { label: "supports", color: "var(--green)", dash: "none" },
  grounds: { label: "grounds", color: "var(--green)", dash: "2,3" },
  attacks: { label: "attacks", color: "var(--red)", dash: "6,4" },
  refutes: { label: "refutes", color: "var(--red)", dash: "6,4" },
  rebuts: { label: "rebuts", color: "var(--red)", dash: "6,4" },
  concedes: { label: "concedes", color: "var(--orange)", dash: "5,3" },
  narrows: { label: "narrows", color: "var(--purple)", dash: "3,3" },
  supersedes: { label: "supersedes", color: "var(--purple)", dash: "8,4" },
  assumes: { label: "assumes", color: "var(--yellow)", dash: "3,4" },
};

// node.type is the storage kind (claim | evidence); node.node_type is the
// dialectical role (claim | thesis | objection | concession | evidence).
export const NODE_TYPES = {
  claim: { label: "Claim", color: "var(--blue)" },
  thesis: { label: "Thesis", color: "var(--accent)" },
  objection: { label: "Objection", color: "var(--red)" },
  concession: { label: "Concession", color: "var(--orange)" },
  evidence: { label: "Evidence", color: "var(--green)" },
};

const REJECTED = new Set(["superseded", "defeated", "rebutted", "conceded", "retired"]);

const ATMS = {
  accepted: "var(--green)",
  provisional: "var(--yellow)",
  defeated: "var(--red)",
  unknown: "var(--text-3)",
};

const DEFEATER_COLORS = {
  active: "var(--red)",
  conceded: "var(--orange)",
  answered: "var(--green)",
  withdrawn: "var(--text-3b)",
};

const FONT = "-apple-system, BlinkMacSystemFont, Inter, system-ui, sans-serif";
const CARD_W = 210;
const THESIS_W = 270;
const LINE_H = 16;
const PAD = 10;
const HEADER_H = 18;
const MAX_LINES = 3;
const CHAR_W = 6.5; // average glyph width at 12.5px, for wrapping
const H_GAP = 36;   // min horizontal gap between cards in a band
const V_GAP = 90;   // vertical gap between bands

const edgeSourceId = (e) => e.source?.id || e.source;
const edgeTargetId = (e) => e.target?.id || e.target;

// Labels are often slug triples ("the-dispute has a-genuinely-misunderstood-part").
function humanize(label) {
  const s = label || "";
  const hyphens = (s.match(/-/g) || []).length;
  return hyphens > s.split(" ").length ? s.replace(/-/g, " ") : s;
}

function wrap(text, width) {
  const max = Math.floor((width - 2 * PAD) / CHAR_W);
  const words = text.split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (next.length <= max) { cur = next; continue; }
    if (cur) lines.push(cur);
    cur = w.length > max ? w.slice(0, max - 1) + "…" : w;
    if (lines.length === MAX_LINES) break;
  }
  if (lines.length < MAX_LINES && cur) lines.push(cur);
  if (lines.length === MAX_LINES && words.join(" ").length > lines.join(" ").length) {
    const last = lines[MAX_LINES - 1];
    lines[MAX_LINES - 1] = (last.length > max - 1 ? last.slice(0, max - 1) : last).replace(/[\s,.;:]+$/, "") + "…";
  }
  return lines;
}

function roleOf(n) { return n.is_root ? "thesis" : n.node_type || n.type; }
function isThesis(n) { return n.is_root || n.node_type === "thesis"; }

function measure(n) {
  const w = isThesis(n) ? THESIS_W : CARD_W;
  const lines = wrap(humanize(n.label), w);
  const h = PAD + HEADER_H + lines.length * LINE_H + PAD;
  return { w, h, lines };
}

// Layers: thesis on top, premises below their conclusions, evidence in the
// bottom band; objections beside what they attack, superseded beside successor.
function assignLayers(nodes, edges) {
  const layer = new Map();
  const roots = nodes.filter(isThesis);
  const seeds = roots.length ? roots : nodes.filter((n) => !edges.some((e) => edgeSourceId(e) === n.id && (e.type === "supports" || e.type === "grounds")));
  const premisesOf = new Map();
  const attackersOf = new Map();
  const supersededBy = new Map();
  edges.forEach((e) => {
    const src = edgeSourceId(e), tgt = edgeTargetId(e);
    if (e.type === "supports" || e.type === "grounds" || e.type === "assumes") {
      if (!premisesOf.has(tgt)) premisesOf.set(tgt, []);
      premisesOf.get(tgt).push(src);
    } else if (e.type === "supersedes") {
      supersededBy.set(tgt, src);
    } else {
      if (!attackersOf.has(tgt)) attackersOf.set(tgt, []);
      attackersOf.get(tgt).push(src);
    }
  });
  const queue = seeds.map((n) => [n.id, 0]);
  let guard = 0;
  while (queue.length && guard++ < 10000) {
    const [id, d] = queue.shift();
    if (layer.has(id) && layer.get(id) >= d) continue;
    layer.set(id, d);
    (premisesOf.get(id) || []).forEach((p) => queue.push([p, d + 1]));
    (attackersOf.get(id) || []).forEach((a) => queue.push([a, d]));
  }
  supersededBy.forEach((newer, older) => { if (layer.has(newer) && !layer.has(older)) layer.set(older, layer.get(newer)); });
  let maxLayer = 0;
  layer.forEach((d) => { if (d > maxLayer) maxLayer = d; });
  nodes.forEach((n) => { if (!layer.has(n.id)) layer.set(n.id, n.type === "evidence" ? maxLayer + 1 : maxLayer); });
  let deepest = 0;
  layer.forEach((d) => { if (d > deepest) deepest = d; });
  nodes.forEach((n) => { if (n.type === "evidence") layer.set(n.id, Math.max(layer.get(n.id), deepest)); });
  return layer;
}

// Deterministic layered placement: each band is ordered and centred on the
// barycentre of its already-placed neighbours, then pushed apart to the
// minimum gap. Two sweeps (down, then up) untangle most crossings.
function layeredLayout(nodes, edges, size) {
  const layers = assignLayers(nodes, edges);
  const bands = new Map();
  nodes.forEach((n) => { const d = layers.get(n.id) || 0; if (!bands.has(d)) bands.set(d, []); bands.get(d).push(n); });
  const order = [...bands.keys()].sort((a, b) => a - b);
  const nbrs = new Map();
  edges.forEach((e) => {
    const a = edgeSourceId(e), b = edgeTargetId(e);
    if (!nbrs.has(a)) nbrs.set(a, []); nbrs.get(a).push(b);
    if (!nbrs.has(b)) nbrs.set(b, []); nbrs.get(b).push(a);
  });
  const x = new Map();
  const place = (band, ref) => {
    const want = band.map((n, i) => {
      const xs = (nbrs.get(n.id) || []).filter((m) => ref.has(m)).map((m) => ref.get(m));
      return { n, want: xs.length ? xs.reduce((s, v) => s + v, 0) / xs.length : (x.has(n.id) ? x.get(n.id) : i * (CARD_W + H_GAP)) };
    }).sort((a, b) => a.want - b.want);
    // push apart left to right
    const pos = [];
    want.forEach((w, i) => {
      const half = size.get(w.n.id).w / 2;
      if (i === 0) { pos.push(w.want); return; }
      const prev = want[i - 1], prevHalf = size.get(prev.n.id).w / 2;
      pos.push(Math.max(w.want, pos[i - 1] + prevHalf + H_GAP + half));
    });
    // recentre so the band sits on its wanted positions on average
    const shift = want.reduce((s, w, i) => s + (w.want - pos[i]), 0) / want.length;
    want.forEach((w, i) => x.set(w.n.id, pos[i] + shift));
  };
  order.forEach((d, i) => place(bands.get(d), i === 0 ? new Map() : new Map([...x].filter(([id]) => (layers.get(id) || 0) < d))));
  [...order].reverse().slice(1).forEach((d) => place(bands.get(d), new Map([...x].filter(([id]) => (layers.get(id) || 0) > d))));
  // y: stack bands by their tallest card
  let y = 0;
  const yOf = new Map();
  order.forEach((d) => {
    const band = bands.get(d);
    const tallest = Math.max(...band.map((n) => size.get(n.id).h));
    band.forEach((n) => yOf.set(n.id, y + tallest / 2));
    y += tallest + V_GAP;
  });
  nodes.forEach((n) => { n.x = x.get(n.id); n.y = yOf.get(n.id); });
}

// Point where the segment from a card's centre toward (tx, ty) leaves the card.
function boundary(n, s, tx, ty) {
  const dx = tx - n.x, dy = ty - n.y;
  if (dx === 0 && dy === 0) return [n.x, n.y];
  const hw = s.w / 2, hh = s.h / 2;
  const t = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity);
  return [n.x + dx * t, n.y + dy * t];
}

// Point at parameter t on a cubic Bézier.
function bez(t, p0, p1, p2, p3) {
  const u = 1 - t;
  return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
}

// Path plus a label anchor (lx, ly) two-thirds of the way toward the target,
// so labels for different conclusions separate instead of stacking mid-gap.
function edgePath(src, ss, tgt, ts) {
  const vertical = Math.abs(tgt.y - src.y) > (ss.h + ts.h) / 2;
  if (vertical) {
    const down = tgt.y > src.y;
    const x1 = src.x, y1 = src.y + (down ? ss.h / 2 : -ss.h / 2);
    const x2 = tgt.x, y2 = tgt.y + (down ? -ts.h / 2 : ts.h / 2);
    const my = (y1 + y2) / 2;
    return { d: `M${x1},${y1} C${x1},${my} ${x2},${my} ${x2},${y2}`, lx: bez(0.68, x1, x1, x2, x2), ly: bez(0.68, y1, my, my, y2) };
  }
  const [x1, y1] = boundary(src, ss, tgt.x, tgt.y);
  const [x2, y2] = boundary(tgt, ts, src.x, src.y);
  const mx = (x1 + x2) / 2;
  return { d: `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`, lx: bez(0.68, x1, mx, mx, x2), ly: bez(0.68, y1, y1, y2, y2) };
}

export default function Graph({ nodes: allNodes, edges: allEdges, selectedId, highlightIds, onSelectNode, onOpenNode, onSelectDefeater }) {
  const svgRef = useRef(null);
  const zoomRef = useRef(null);
  const [transform, setTransform] = useState(d3.zoomIdentity);
  const [, setTick] = useState(0);
  const [hoverId, setHoverId] = useState(null);
  const [focusOn, setFocusOn] = useState(false);
  const focusRoot = focusOn && selectedId && allNodes.some((n) => n.id === selectedId) ? selectedId : null;

  // The nodes on screen: everything, or the focused node and its direct neighbours.
  const { nodes, edges } = useMemo(() => {
    if (!focusRoot) return { nodes: allNodes, edges: allEdges };
    const keep = new Set([focusRoot]);
    allEdges.forEach((e) => {
      if (edgeSourceId(e) === focusRoot) keep.add(edgeTargetId(e));
      if (edgeTargetId(e) === focusRoot) keep.add(edgeSourceId(e));
    });
    return {
      nodes: allNodes.filter((n) => keep.has(n.id)),
      edges: allEdges.filter((e) => keep.has(edgeSourceId(e)) && keep.has(edgeTargetId(e))),
    };
  }, [allNodes, allEdges, focusRoot]);

  // f toggles focus, Esc leaves it — only while the graph is on screen and not while typing.
  useEffect(() => {
    const onKey = (ev) => {
      if (!svgRef.current || svgRef.current.getClientRects().length === 0) return;
      if (ev.target.closest?.("input, textarea, select, [contenteditable]")) return;
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
      if (ev.key === "Escape") setFocusOn(false);
      else if (ev.key === "f" && selectedId) setFocusOn((f) => !f);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedId]);

  const nodeIds = new Set(nodes.map((n) => n.id));
  const validEdges = edges.filter((e) => nodeIds.has(edgeSourceId(e)) && nodeIds.has(edgeTargetId(e)));
  const size = new Map(nodes.map((n) => [n.id, measure(n)]));

  // Fit shows everything. readable (the automatic view) stops shrinking on
  // narrow screens while cards can still be read, and starts from the thesis.
  const fit = useCallback((animate = true, readable = false) => {
    const svg = svgRef.current;
    if (!svg || !zoomRef.current || nodes.length === 0) return;
    const W = svg.clientWidth, H = svg.clientHeight;
    if (!W || !H) return; // tab hidden: the resize observer fits when it appears
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    nodes.forEach((n) => {
      const s = measure(n);
      if (n.x == null || isNaN(n.x)) return;
      x0 = Math.min(x0, n.x - s.w / 2); x1 = Math.max(x1, n.x + s.w / 2);
      y0 = Math.min(y0, n.y - s.h / 2); y1 = Math.max(y1, n.y + s.h / 2);
    });
    if (!isFinite(x0)) return;
    const k = Math.min(1.1, 0.9 * Math.min(W / (x1 - x0), (H - 40) / (y1 - y0)));
    let t = d3.zoomIdentity.translate(W / 2 - k * (x0 + x1) / 2, (H + 20) / 2 - k * (y0 + y1) / 2).scale(k);
    if (readable && W < 600 && k < 0.6) {
      const top = nodes.find(isThesis) || nodes[0];
      t = d3.zoomIdentity.translate(W / 2 - 0.6 * top.x, 64 - 0.6 * y0).scale(0.6);
    }
    const sel = d3.select(svg);
    (animate ? sel.transition().duration(350) : sel).call(zoomRef.current.transform, t);
  }, [nodes]);

  // Zoom / pan. Mouse drags that start on a node move the node; touch drags
  // always pan, since cards fill most of a phone screen. A tap still selects.
  useEffect(() => {
    if (!svgRef.current) return;
    const z = d3.zoom()
      .scaleExtent([0.15, 2.5])
      .filter((ev) => (ev.type.startsWith("touch") || !ev.target.closest?.("[data-node]")) && (!ev.ctrlKey || ev.type === "wheel") && !ev.button)
      .on("zoom", (ev) => setTransform(ev.transform));
    zoomRef.current = z;
    d3.select(svgRef.current).call(z).on("dblclick.zoom", null);
    return () => d3.select(svgRef.current).on(".zoom", null);
  }, []);

  const firstLayout = useRef(true);
  useEffect(() => {
    if (!svgRef.current || nodes.length === 0) return;
    layeredLayout(nodes, validEdges, size);
    setTick((t) => t + 1);
    const animate = !firstLayout.current;
    firstLayout.current = false;
    requestAnimationFrame(() => fit(animate, true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodes, edges]);

  // Refit when the graph first becomes visible or its width changes (rotation).
  // Height alone is ignored: phone browsers change it as their bars hide.
  const fitRef = useRef(fit);
  fitRef.current = fit;
  useEffect(() => {
    let width = svgRef.current.clientWidth;
    const ro = new ResizeObserver(([entry]) => {
      const w = Math.round(entry.contentRect.width);
      if (w === Math.round(width)) return;
      width = w;
      if (w) fitRef.current(false, true);
    });
    ro.observe(svgRef.current);
    return () => ro.disconnect();
  }, []);

  const handleDragStart = (ev, node) => {
    if (ev.button !== 0) return;
    ev.stopPropagation();
    const rect = svgRef.current.getBoundingClientRect();
    const start = transform.invert([ev.clientX - rect.left, ev.clientY - rect.top]);
    const ox = node.x - start[0], oy = node.y - start[1];
    let moved = false;
    const onMove = (e) => {
      const [px, py] = transform.invert([e.clientX - rect.left, e.clientY - rect.top]);
      if (!moved && Math.hypot(px - start[0], py - start[1]) < 3) return;
      moved = true;
      node.x = px + ox; node.y = py + oy;
      setTick((t) => t + 1);
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      if (!moved) onSelectNode(node.id);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  // Spotlight = hovered node, else the selection. Its neighbourhood stays bright.
  const focusId = hoverId || selectedId;
  const focusSet = new Set();
  if (focusId) {
    focusSet.add(focusId);
    validEdges.forEach((e) => {
      if (edgeSourceId(e) === focusId) focusSet.add(edgeTargetId(e));
      if (edgeTargetId(e) === focusId) focusSet.add(edgeSourceId(e));
    });
  }
  const highlightSet = new Set(highlightIds || []);
  const byId = new Map(nodes.map((n) => [n.id, n]));

  const ctl = (active) => ({
    background: active ? "color-mix(in srgb, var(--accent) 14%, var(--surface))" : "var(--surface)",
    color: active ? "var(--accent)" : "var(--text-2)",
    borderColor: active ? "color-mix(in srgb, var(--accent) 50%, transparent)" : "var(--border-strong)",
  });

  return (
    <>
    <div style={{ position: "absolute", top: "12px", right: "14px", display: "flex", gap: "6px", zIndex: 2 }}>
      {selectedId && onOpenNode && (
        <button className="btn phone-only" onClick={() => onOpenNode(selectedId)} style={ctl(false)}>Inspect</button>
      )}
      <button className="btn" onClick={() => setFocusOn((f) => !f)} disabled={!selectedId} style={ctl(!!focusRoot)}
        title={selectedId ? "Show only the selected node, its premises, conclusions and objections (F)" : "Select a node to focus on it"}>
        Focus
      </button>
      <button className="btn" onClick={() => fit()} style={ctl(false)} title="Fit graph to view">Fit</button>
    </div>
    {focusRoot && (
      <div className="focus-note" style={{
        position: "absolute", top: "12px", left: "14px", zIndex: 2, maxWidth: "60%",
        display: "flex", alignItems: "center", gap: "10px", fontSize: "12px", color: "var(--text-3)",
        background: "color-mix(in srgb, var(--surface) 92%, transparent)", border: "1px solid var(--border)",
        borderRadius: "8px", padding: "6px 6px 6px 12px",
      }}>
        <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          Focused on <span style={{ color: "var(--text)" }}>{humanize(allNodes.find((n) => n.id === focusRoot)?.label || "")}</span>
          {" "}· {nodes.length - 1} connected
        </span>
        <button className="btn" onClick={() => setFocusOn(false)} title="Show the whole graph (Esc)">Show all</button>
      </div>
    )}
    <svg ref={svgRef} style={{ width: "100%", height: "100%", background: "transparent", cursor: "default", display: "block", touchAction: "none" }}
      onClick={() => setHoverId(null)}>
      <defs>
        {Object.entries(EDGE_TYPES).map(([key, cfg]) => (
          <marker key={key} id={`arrow-${key}`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="10" markerHeight="10" markerUnits="userSpaceOnUse" orient="auto">
            <path d="M0,0.5 L7.5,4 L0,7.5 Z" style={{ fill: cfg.color }} />
          </marker>
        ))}
        <filter id="card-shadow" x="-20%" y="-20%" width="140%" height="160%">
          <feDropShadow dx="0" dy="2" stdDeviation="3" floodColor="#000" floodOpacity="0.35" />
        </filter>
      </defs>
      <g transform={transform.toString()}>
        {/* Edges (labels drawn after, one per argument) */}
        {validEdges.map((e, i) => {
          const src = byId.get(edgeSourceId(e)), tgt = byId.get(edgeTargetId(e));
          if (!src || !tgt || src.x == null || isNaN(src.x) || isNaN(tgt.x)) return null;
          const cfg = EDGE_TYPES[e.type] || EDGE_TYPES.supports;
          const { d } = edgePath(src, size.get(src.id), tgt, size.get(tgt.id));
          const touches = focusId && (src.id === focusId || tgt.id === focusId);
          const faded = focusId && !touches;
          return (
            <g key={`${src.id}-${tgt.id}-${i}`} style={{ pointerEvents: "none" }}>
              <path d={d} fill="none" style={{ stroke: cfg.color }} strokeWidth={touches ? 2 : 1.25}
                strokeDasharray={cfg.dash} markerEnd={`url(#arrow-${e.type in EDGE_TYPES ? e.type : "supports"})`}
                opacity={faded ? 0.12 : touches ? 0.95 : 0.45} />
            </g>
          );
        })}

        {/* Argument labels for the focused node: premises of one argument share a label */}
        {focusId && (() => {
          const groups = new Map();
          validEdges.forEach((e) => {
            const src = byId.get(edgeSourceId(e)), tgt = byId.get(edgeTargetId(e));
            if (!src || !tgt || src.x == null || isNaN(src.x)) return;
            if (src.id !== focusId && tgt.id !== focusId) return;
            const key = e.argument_id || `${src.id}-${tgt.id}`;
            const { lx, ly } = edgePath(src, size.get(src.id), tgt, size.get(tgt.id));
            if (!groups.has(key)) groups.set(key, { e, pts: [] });
            groups.get(key).pts.push([lx, ly]);
          });
          const labels = [...groups.entries()].map(([key, { e, pts }]) => {
            const cfg = EDGE_TYPES[e.type] || EDGE_TYPES.supports;
            const raw = e.label || cfg.label;
            const text = raw.length > 52 ? raw.slice(0, 50) + "…" : raw;
            return {
              key, cfg, text, w: text.length * 6.1 + 18,
              mx: pts.reduce((s, p) => s + p[0], 0) / pts.length,
              my: pts.reduce((s, p) => s + p[1], 0) / pts.length,
            };
          }).sort((a, b) => a.my - b.my || a.mx - b.mx);
          // Stack any label that would overlap one already placed.
          const placed = [];
          labels.forEach((l) => {
            let moved = true;
            while (moved) {
              moved = false;
              for (const q of placed) {
                if (Math.abs(l.mx - q.mx) < (l.w + q.w) / 2 + 6 && Math.abs(l.my - q.my) < 24) { l.my = q.my + 24; moved = true; }
              }
            }
            placed.push(l);
          });
          return labels.map(({ key, cfg, text, w, mx, my }) => {
            return (
              <g key={key} transform={`translate(${mx},${my})`} style={{ pointerEvents: "none" }}>
                <rect x={-w / 2} y={-10} width={w} height={20} rx={10} style={{ fill: "var(--surface)", stroke: cfg.color }} strokeOpacity={0.5} />
                <text textAnchor="middle" dominantBaseline="central" fontSize="11" fontFamily={FONT} style={{ fill: cfg.color }}>{text}</text>
              </g>
            );
          });
        })()}

        {/* Nodes */}
        {nodes.map((node) => {
          if (node.x == null || isNaN(node.x)) return null;
          const s = size.get(node.id);
          const role = roleOf(node);
          const cfg = NODE_TYPES[role] || NODE_TYPES[node.type] || NODE_TYPES.claim;
          const isSelected = node.id === selectedId;
          const rejected = REJECTED.has(node.status);
          const asserted = node.type === "evidence" && node.provenance !== "recorded";
          const statusColor = rejected ? "var(--purple)" : (ATMS[node.atms] || ATMS.unknown);
          // provisional/accepted read from the dot; only a loss of standing is spelled out
          const statusText = rejected ? node.status : node.atms === "defeated" ? "defeated" : null;
          const derivedMoved = bandMoved(node.derived, node.confidence);
          let opacity = 1;
          if (focusId && !focusSet.has(node.id)) opacity = 0.3;
          if (highlightSet.size && !highlightSet.has(node.id) && !isSelected) opacity = Math.min(opacity, 0.3);
          if (rejected && !isSelected) opacity = Math.min(opacity, 0.45);
          const x = node.x - s.w / 2, y = node.y - s.h / 2;
          const defeaters = node.defeaters || [];

          return (
            <g key={node.id} data-node="1" opacity={opacity} style={{ cursor: "pointer", transition: "opacity 120ms" }}
              onMouseDown={(ev) => handleDragStart(ev, node)}
              onDoubleClick={(ev) => { ev.stopPropagation(); onOpenNode && onOpenNode(node.id); }}
              onMouseEnter={() => setHoverId(node.id)}
              onMouseLeave={() => setHoverId(null)}>
              <title>{node.notes || humanize(node.label)}</title>
              <rect x={x} y={y} width={s.w} height={s.h} rx={8}
                style={{
                  fill: isSelected ? "var(--surface-3)" : "var(--surface-2)",
                  stroke: isSelected ? cfg.color : role === "thesis" ? "color-mix(in srgb, var(--accent) 53%, transparent)" : "var(--border-strong)",
                }}
                strokeWidth={isSelected ? 1.75 : 1}
                strokeDasharray={asserted ? "4,3" : "none"}
                filter="url(#card-shadow)" />
              {/* role bar */}
              <rect x={x} y={y} width={3} height={s.h} rx={1.5} style={{ fill: cfg.color }} />
              {/* header: role · status · confidence */}
              <text x={x + PAD + 2} y={y + PAD + 9} fontSize="10.5" fontFamily={FONT} style={{ fill: cfg.color }} fontWeight="600" letterSpacing="0.02em">
                {cfg.label}
              </text>
              <g transform={`translate(${x + s.w - PAD},${y + PAD + 9})`}>
                <text textAnchor="end" fontSize="10.5" fontFamily={FONT} style={{ fill: "var(--text-2)" }}>
                  {statusText && <tspan style={{ fill: statusColor }}>{statusText} · </tspan>}
                  {Math.round((node.confidence ?? 0) * 100)}%
                  {derivedMoved && <tspan style={{ fill: "var(--accent)" }}> → {bandText(node.derived)}</tspan>}
                </text>
              </g>
              {/* body */}
              <text fontSize="12.5" fontFamily={FONT} style={{ fill: role === "thesis" ? "var(--text)" : "var(--text-1a)" }} fontWeight={role === "thesis" ? 500 : 400}>
                {s.lines.map((ln, i) => (
                  <tspan key={i} x={x + PAD + 2} y={y + PAD + HEADER_H + 12 + i * LINE_H}>{ln}</tspan>
                ))}
              </text>
              {/* status dot at the top-right corner */}
              <circle cx={x + s.w} cy={y} r={4.5} style={{ fill: statusColor, stroke: "var(--bg)" }} strokeWidth={2} />
              {/* defeaters */}
              {defeaters.length > 0 && (
                <g transform={`translate(${x + s.w - PAD},${y + s.h + 1})`}>
                  {defeaters.slice(0, 6).map((d, i) => (
                    <circle key={`${d.argument_id}-${d.index}`} cx={-i * 11} cy={0} r={4}
                      strokeWidth={1.5}
                      style={{ cursor: "pointer", fill: DEFEATER_COLORS[d.status] || "var(--text-3b)", stroke: "var(--bg)" }}
                      onMouseDown={(ev) => ev.stopPropagation()}
                      onClick={(ev) => { ev.stopPropagation(); onSelectDefeater && onSelectDefeater(d); }}>
                      <title>{`${d.status} ${d.type}: ${d.description}`}</title>
                    </circle>
                  ))}
                  {defeaters.length > 6 && (
                    <text x={-6 * 11 - 4} y={3.5} textAnchor="end" fontSize="10" fontFamily={FONT} style={{ fill: "var(--text-2)" }}>+{defeaters.length - 6}</text>
                  )}
                </g>
              )}
            </g>
          );
        })}
      </g>
    </svg>
    </>
  );
}
