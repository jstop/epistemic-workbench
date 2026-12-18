# Epistemic Workbench

An argument-graph analyzer and editor. Each workspace holds one thesis with its
claims, arguments, evidence, objections and concessions, versioned as its own git
repo (forks are branches, every change is a tagged commit). The engine computes
ATMS status, coherence checks, blind spots, and conjunction-aware confidence
propagation; nothing derived is ever persisted.

Three surfaces share the same engine and workspaces:

- **Episteme, the unified MCP server** — `episteme_server.py`: one server over
  the whole pipeline, composing the living library's tools (`belief_*`), this
  workbench's tools (`argue_*`), and a trace lens neither had (`trace_claim`,
  `trace_evidence`, `trace_workspace`, `trace_runs`, `episteme_status`). It
  serves whichever library branch `EPISTEMIC_BRANCH` names, so it is wired into
  Claude Code and Claude Desktop as `episteme-dev` (branch `dev`) beside the
  older per-system servers until dev is promoted. `pattern_*` (the mapper) is
  reserved, not served.
- **MCP server (workbench only)** — `epist/mcp_server.py`, wired into Claude
  Desktop as `epistemic-workbench` (32 tools).
- **Web UI** — `web/server.py` (FastAPI) serving the React app in `web/frontend`.
  Run with `EPISTEMIC_BRANCH=dev make web` to read the dev library build.

```bash
make web      # build the frontend and serve on http://127.0.0.1:8111
make serve    # serve only
make test
```

Workspaces live in `../workspaces`, beside this repo (override with
`EPIST_WORKSPACES`). The CLI is `epist/cli.py`.

## Configuration and remote mode

Every setting is an environment variable; `platform/config/episteme.env` is the
one place they are set for the Mac, and Terraform's first-boot script writes the
same names into `/etc/episteme/episteme.env` on the host.

| Variable | Meaning |
|---|---|
| `EPIST_MODEL` | model for every LLM call (default `claude-opus-5-5`) |
| `EPIST_CLAUDE_CLI` | Claude Code binary the Agent SDK drives (falls back to `~/.local/bin/claude`, then the SDK's bundle) |
| `EPISTEME_TRANSPORT` | `stdio` (default, what Claude Code / Desktop spawn) or `http` |
| `EPISTEME_TOKEN` | set = **remote mode**: `/mcp` and every `/api` route need `Authorization: Bearer <token>`, and a workspace is a name, never a path |
| `EPISTEME_HOST`, `EPISTEME_PORT` | bind address in http mode (default 127.0.0.1:8010) |
| `EPIST_GATE_ANCHORS` | `1` lets the nightly gate execute belief anchors (shell strings any client can store); off by default |

Every model call goes through the Claude Agent SDK on the owner's subscription
(`CLAUDE_CODE_OAUTH_TOKEN` on a headless host); nothing uses an API key. The
generate agent is limited to the in-process graph tools.

Remote: `EPISTEME_TRANSPORT=http EPISTEME_TOKEN=… python episteme_server.py`
serves streamable HTTP at `/mcp` with `/healthz` open. Connect Claude Code with
`claude mcp add --transport http episteme https://<host>/mcp --header "Authorization: Bearer <token>"`.
The web app (`web.server:app`) applies the same token to `/api`; the frontend
asks for it once and keeps it in the browser. The container image, compose
stack and host live in `platform/deploy`.

## Web UI

The app is organised around the four questions, with a status strip always in
view (served build, last gate result, unreviewed beliefs, what the channel
writes as, code revisions):

| View | Question | What it holds |
|---|---|---|
| Believe | What do I believe? | The library on the served branch, grouped by stance in attention order, with Unreviewed and per-stance filters; belief detail (envelope, whose word, evidence with spans, claim history, runs) |
| Argue | Does this argument hold? | The workspaces and everything below (the sidebar and the tabs in the next table) |
| Trace | Where did this come from? | A claim or evidence id traced across beliefs, interpretations, workspaces and runs; evidence detail; the interpreter-run ledger |
| Patterns | Where do people disagree? | Reserved for the mapper (dormant) |
| Admin | (operations) | Builds with last gate, run gate / reproject / rebuild / promote (gated, main backed up first); scheduled jobs with last outcome and run-now; what each Claude surface is wired to; the source archive manifest; library health and the authorship census with the owner-only attribution commands |

Deep links: `?view=believe|argue|trace|patterns`; `?ws=<name>&tab=<tab>` opens Argue.

### Argue tabs

| Tab | What it does |
|---|---|
| Summary | Thesis, supporting arguments, objections, confidence assessment with stored vs derived confidence, confidence gap (adopt derived), conjunction weakest links, evidence recorded/asserted; linked living-library beliefs with their live stance; recent history with who wrote each change |
| Learn | Follow a conclusion back to its sources, assumptions and objections. A pinned guide also offers an interactive reading and a matched written brief. See the [reader protocol and roadmap](KNOWLEDGE_TRANSFER.md) for the separate local study server. |
| Peer review | Challenge a passage, compare a proposed correction with the original and replay independent decisions in a [private local room](PEER_REVIEW.md). |
| Private practice | Compare predictions, inspect a suggested route, reconstruct an argument and challenge it after trying a new case. See the [architecture, research register and roadmap](docs/transfer/README.md). |
| Graph | Layered layout by default (thesis on top, premises below, evidence at the bottom, objections beside what they attack); switch to a free force layout in the corner. Roles: ◉ thesis, ● claim, ◆ objection, ◇ concession, ■ evidence (dashed = asserted, unverified). Typed edges: supports, grounds, rebuts/refutes, concedes, narrows, supersedes. Superseded/retired positions stay visible, dimmed. `→n%` marks a derived confidence that differs from the stored one |
| Inspect | A node's stored and derived confidence (with one-click adopt), provenance (attach a real source to flip asserted → recorded), support mode per supporting argument, defeaters, manual interventions, lifecycle (supersede, retire, typed links). Hard delete is offered only for nodes nothing references |
| Add | Plain-text nodes with a dialectical role; structured claim/evidence/argument forms (argument gets a support mode); typed links; import/export of the lossless `epist-graph/v1` JSON or a flat `{nodes, edges}` document |
| Sources | Unsourced-evidence audit; document ingestion (LLM proposes claims/arguments/objections grounded in verbatim spans; nothing is committed until you accept nodes) |
| Analysis | Coherence checks, blind spots, stress test and assumptions for the selected node |

`CURRENT_MODEL.md` is the as-built description of the object model and the
F1–F5 decisions.

## Rules the engine now enforces

- **A source string is not provenance.** Evidence that is merely asserted starts
  `provisional` in the ATMS, never `accepted`; only evidence registered in the
  living library (a snapshot or a referenced uri) is grounded. Generated graphs
  are asserted until you attach sources.
- **Deletion loses the dialectic.** Claims are superseded or retired, never
  removed; both stay in the graph as dimmed history with the reason kept.
- **Answering an objection is free; signing off is the owner's, at publishing.**
  Any channel may answer or withdraw a defeater, and the answer counts in the
  working view at once, so an agent can follow its own line. Each answer records
  who gave it. The reviewed view treats every answer no owner channel has
  accepted as still active, and that is what a belief's anchor
  (`epist verify-thesis`) and a Braid publish read; publishing is refused while
  anything awaits review. The owner reviews in a batch: Summary → Awaiting your
  review, or `epist review` from a terminal. Concessions need no review (they
  only weaken the case), and an import never carries a sign-off into a
  non-owner channel.
- **A stored confidence is an estimate, and says whose.** Every write records
  its source on the figure: the generating model (with the model id), the
  agent or owner channel that added or set it, a calculation method it was
  adopted from, or an import. Figures from before this rule are attributed
  from the workspace's git history (the commit that created the node, a later
  "Set confidence"), marked as inferred. The estimate is shown, given to agents
  and published as a fifth row beside the calculation methods, labelled by its
  source and never folded into their spread.
- **No calculation method is privileged.** Derived confidence is computed
  under every method — by pattern, product, weakest link, noisy-OR — and shown,
  given to agents and published to Braid side by side, with the spread between
  them reported (a wide spread means the figure depends on how premises are
  combined, not on the evidence). An argument's support mode follows its
  inference pattern (independent for induction/statistical, conjunctive
  otherwise) unless someone chooses one; a choice records who made it and holds
  under every method. The confidence gap fires only when every method falls
  below the stored value; `verify-thesis --min-derived` must hold under every
  method unless `--method` names some.
- **Who wrote it is a property of the channel.** Every workspace commit carries
  the actor as its git author and an `Actor:` trailer: `owner:web` from the
  browser, `agent:claude-desktop` from the MCP server (set `EPIST_AGENT` to
  rename), `owner` from an interactive terminal, `agent:cli` from a script.
  Commits from before this rule read as `unattributed`.

## The living library is the substrate

Decided 2026-09-15: the library's canonical log (`~/workspace/epistemic/memory`)
is the one provenance substrate. The workbench is an interpreter over it and
never owns beliefs.

- Sources a workspace cites are registered in the library as evidence; the
  workspace stores the library `evidence_id`. Ingested documents are
  content-addressed snapshots there.
- A belief **grounds in** a workspace, never the reverse: `ground-belief`
  snapshots the workspace at its commit into the library
  (`epist-workspace://<name>@<commit>`), adds it under the belief with the
  thesis as a located span, and sets the belief's anchor to
  `epist verify-thesis <name>`, which exits 2 when the thesis is defeated and 3
  when its derived confidence is below `--min-derived`. The library's
  `memory_verify` then literally re-runs the argument.
- Which beliefs a workspace argues for is a query against the library (beliefs
  whose evidence includes a snapshot of it), shown in the Summary tab.
- `capture-belief` creates a new `derived` belief from the thesis, grounded and
  anchored the same way. Captures are written under the workbench's own agent
  identity and become the owner's word only when stood behind from the owner's
  terminal.
- Every claim carries its content hash (sha256 of the text, unnormalised); an
  accepted ingestion proposal records the accepted hashes in its commit.

- **Run identity.** Every interpreter run is recorded in the library with its
  identity (`epistemic-workbench/<component>@<model or version>`), its canonical
  inputs and what it produced: `generate` (output: a workspace snapshot),
  `extract` (output: the proposal plus one grounded interpretation per proposed
  node, located verbatim in the source), `curate` (output: the accepted nodes by
  content hash, with the accepting channel's actor). A proposed node is an
  interpretation until a person commits it; it is never a belief. The Summary
  tab lists the runs against a workspace.

If the library is not present (`EPIST_MEMORY_PATH`), the bridge reports
unavailable, evidence stays asserted, and runs go unrecorded (the proposal says
so). The design memo with the full decision
record: https://claude.ai/artifact/9zBDqaNorWVwLkvBKqTRMg

## Workspaces

The sidebar filters by name or thesis. Archiving a workspace writes a
`.archived` marker inside it and hides it from the list; nothing is deleted.
