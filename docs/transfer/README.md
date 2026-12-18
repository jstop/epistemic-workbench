# Transfer understanding without requiring allegiance

> Minimize the cost of acquiring justified understanding without sacrificing its quality.

A reader who can explain why a conclusion seemed warranted, find its weakest premise and refute it with better evidence may have learned more than a reader who agrees. A useful test is whether a new participant can reconstruct the strongest cases on both sides and improve the investigation after the assistance disappears.

This is the design record for the experimental **Private practice** path. The [A/B study](../../KNOWLEDGE_TRANSFER.md) and [signed peer review](../../PEER_REVIEW.md) remain separate.

| Working document | Use |
|---|---|
| [Investigate a conversation](transcripts.md) | Compare interpretations against timestamped passages, introduce new questions, find sources and review corrections |
| [Primary studies](primary.md) and [adjacent fields](adjacent.md) | Findings, access limits, competing explanations and experiments |
| [Project comparison](projects.md) | Source and architecture review, reuse and licensing boundaries |
| [Requirements and roadmap](roadmap.md) | Evidence to decision to implementation to acceptance |
| [Experiment design](experiments.md) | Matched comparisons, measurements, falsification and human safeguards |
| [Reviewing a private record](review.md) | Verify a receipt, generate a blind packet and join independent judgments |

## A first visit

Start with the reader's problem. What would it take to check someone else's answer? Name a concrete disagreement and explain why it is worth following. A single **Start here** action leads to the situation, shared facts, contrasting interpretations and a conclusion with its limits. The example uses read-only requests. No code, prediction, choice of method or agreement is required. **Browse the investigations** and **Practice options** remain available.

An editor may add an `opening` before sealing a practice entry. Use the [synthetic example](../../tests/test_practice.py) as a template. The first entry supplies the welcome invitation. Its opening presents a setting and two illustrative voices. Keep outcomes and source commentary in the lesson. Each view must reference a distinct claim from the comparison. An optional three-group diagram shows counts. Distinguish the dialogue from quoted material. Review the prose for accuracy, assumed knowledge and unintended clues.

With an opening configured, `/practice` and `/read` lead to the welcome. The demo root also opens it unless a [transcript investigation](transcripts.md) is configured. `/read?study=1` opens the study demonstration directly. On the matching read-only author preview, setting `EPIST_PRACTICE_INVITATION` to the first entry's invitation alongside `EPIST_PRACTICE_URL` enables the same opening on the root and Learn links. **Open the full Workbench** returns to the author tools. Keep the private pack off the author frontend. Keep assigned readers away from this example before an independent test.

## Run an exercise

Use the [reader setup](../../KNOWLEDGE_TRANSFER.md#reproduce-locally) with a private workspace and guide. Build the frontend once. In a **demo-only** environment, give the reader the absolute path of a locally authored JSON list of sealed entries. Set `EPIST_PRACTICE_URL=http://127.0.0.1:8112/practice` on a matching author preview to show the link in Learn.

```sh
source ~/python/global/bin/activate
umask 077
make build
make test
node web/frontend/tests/practice.mjs
EPIST_STUDY_KIND=demo EPIST_PRACTICE="$PRIVATE/practice.json" \
  python -m uvicorn web.reader:create_app --factory --host 127.0.0.1 --port 8112 --no-access-log
```

Open [private practice](http://127.0.0.1:8112/practice). To author an entry, see the two [synthetic input fixtures](../../tests/test_practice.py). Use the exact `lesson.project` output with `uses_guide=True` for registered passages. A position-only entry has `uses_guide=False`, no registered evidence objects, an explicit status and an argument reference per step. Supply reviewed history, a prediction question, a teach-back prompt, a fresh application task and an offline rubric. Set `focus` to a comparison ID for a rule exercise or null for a genuine open question. Run `practice.seal(item)` on each entry, review the three outputs of `practice.project` for unintended cues, then write the sealed list outside git and static assets. Sealing detects drift against a retained edition. It cannot check the factual content of prose.

## Current state and gaps

| Existing part | Reuse | Boundary or debt |
|---|---|---|
| Living library | Append-only history, recorded evidence IDs and trace | It holds intellectual work. Sending learner profiles there by default would cross an ownership boundary. |
| Workbench | Workspace files, Git versions, typed arguments, defeaters, forks, provenance, graph exports, Learn and Inspect | Workspace history and the library log have different formats and retention. A snapshot alone cannot establish an author's learning chronology. Contributions can be asserted, generated or unverified. |
| [Guide](../../epist/lesson.py) and [reader](../../web/reader.py) | Digest-pinned graph, checked citations, matched formats, examples, prerequisites and separate answer keys | Subjects require curated material. A total presentation order cannot encode every alternative. The existing immediate test is open-book. |
| [Study](../../epist/study.py) and [report](../../epist/study_report.py) | Consent, random human A/B assignment, separate local observations, blind review, delayed return | The strict criterion includes key agreement. It can reject a defensible alternative. Retain it for the bounded study and report challenged items separately. No extension of its estimand to contested judgments. |
| [Peer log](../../epist/peer_log.py) and [projection](../../epist/peer_review.py) | Signed, independently replayable changes, dissent, worked outcomes | An acceptance changes a room's interpretation only. Identity, expertise, truth, owner review and consent to reuse are independent. |
| Mapper and exchange | Mapper suggests cruxes. Braid demonstrates signed exchange. Existing KERI and Veridian work concerns key state and membership. | The mapper is dormant. Public exchange can disclose private work. An authorized future bridge should carry selected propositions and source references only. Personal practice has no membership gate. |

The primary host serves the current library and workspaces. The local copy has no automatic synchronization. A feature branch and demo do not change the host. Continue using the existing platform runbook, development build and promotion gate for any later rollout.

## Three logical graphs, separate owners

```mermaid
flowchart TD
    H[Library history and evidence] --> G[Investigation graph and workspace versions]
    P[Signed peer room] --> X[Verify decisions and extract candidate prompts]
    G --> X
    X --> R[Editorial review and source check]
    G --> R
    R --> L[Versioned teaching graph]
    L --> C[Select distinguishing cases]
    C --> O[Private observations in the tab]
    O --> I[Revisable pattern hypothesis]
    I --> T[Suggested starting point]
    L --> T
    T --> U[Reading closed for a new case]
    U --> V[Reader-owned record and challenges]
    V -. voluntary export .-> B[Offline blind reasoning review]
    V -. separately authorized future proposal .-> P
```

These are projections with explicit joins. No new graph database, account service or model provider is required. Rebuild the teaching view from the sealed material and the personal view from local events. Use the graph digest, the source version, the practice edition and the independent receipt for different purposes. A later correction never silently changes an earlier learner's task.

### Domain model and relationship vocabulary

The names in italics describe logical relations. They need not be new workspace edge types.

| Plane | Nodes and relations | Implementation and constraints |
|---|---|---|
| Investigation | Evidence *grounds* a claim, premises *jointly support* a conclusion via an argument, a defeater *rebuts* a conclusion or *undercuts* an inference, a revision *supersedes* an earlier version | Preserve the actual argument ID and premise set. A challenge can remain open. Assumptions, definitions, confidence sources, opposing judgments and contradictions belong to the investigation. No inference of consensus from edge count. |
| Teaching | Step *explains* a claim, *quotes* a passage or *presents* a position. A step *may benefit from* earlier background. An example *distinguishes* proposed interpretations by outcome. A prompt *elicits* reasoning. A new case *probes* application. | A guide gives an ordered, cycle-free suggestion through `requires`. Steps can be visited in any order. The learner can replace the opening step and dispute a link. Alternative prerequisite sets with multiple editors, strength estimates and explicit concept IDs are future work. |
| Personal | Attempt *responds to* a case. Explanation *justifies* a response. A prediction vector *fits* zero, one or more named patterns. A correction *replaces* a suggested start. A challenge *qualifies* a representation or earlier response. Reviewer judgments *assess* individual dimensions. | Observations, recommendations, personal stance and independent evaluation remain separate. A self-reported prior is a report. A missing answer remains missing. The system makes no persistent claim about ability, ideology or identity. |

A step may explain a default rule by starting with its exception. A prerequisite about reading a map can help interpret a path without being a logical premise that a particular route is safe. A live objection can be pedagogically useful without being defeated. Never copy logical edges into teaching prerequisites by default.

## From history to examinable material

1. Give [the extractor](../../epist/learning_history.py) a frozen graph or a signed room export and a separately retained receipt. For graph revisions it needs an explicit predecessor and recorded rationale. It can also identify active defeaters. For a room, verify signatures, membership and order before extracting the proposal, decision, changes to examples and unresolved objections.
2. Preserve the observed statement, reason, status, graph or room identifiers, and generated question as separate fields. The candidate fingerprint covers the prompt and its inputs. It starts unreviewed. A proposal accepted in a room still needs a separate teaching decision.
3. Ask the author, if available, what changed their view, what seemed plausible before, and what evidence would reverse the change. Record that testimony separately. If absent, leave the mental explanation unknown. A simulated error must say so.
4. An editor selects a fingerprint, checks rights and sensitive content, supplies the teaching interpretation, scope, model predictions, new task and private rubric. Rebuild a new sealed edition after change. The present selection step is an offline authoring operation. A fingerprint can establish consistency against a retained input. The editor's identity requires separate verification.
5. The browser receives a bounded history excerpt with review attribution, source reference and limitation. A private correction can target the order, claim, assumption or historical interpretation. A reader may separately initiate a signed peer proposal. No attendance log, private explanation or correction goes into the graph automatically.

```sh
source ~/python/global/bin/activate
umask 077
python -m epist.learning_history "$PRIVATE/graph.json" > "$PRIVATE/candidates.json"
python -m epist.learning_history "$PRIVATE/history.json" --head "$SAVED_RECEIPT" > "$PRIVATE/changes.json"
```

## What the selector actually optimizes

For a small table, let a row be a case and a column a hypothesized rule. Each row covers the pairs of columns that disagree there. The aim is a common set covering every distinguishable pair. This differs from choosing examples for one known target, as explained in [P1](primary.md#p1). [The compiler](../../epist/practice.py) groups identical columns, records their collisions and invokes the existing exact selector on representatives. Subsets are tried by increasing size and then editor order. Stop at the first separating subset. All-identical columns fail authoring. The current bound is 16 examples and 12 columns. Preserve the larger benchmark as a separate audit.

| Proposed reading of “best path” | Dry ridge | Flooded valley |
|---|---|---|
| Least distance | Ridge | Valley |
| Least travel time | Valley | Valley |
| Lowest grade | Valley | Ridge |

Neither example alone separates all three. A reader choosing ridge twice fits none. A new rule such as “avoid mud” might fit an existing column until another example is added. Ask for their reason before revealing the table. Do not use the frequency of selected cases to estimate prevalence.

**Routing.** Compare definite choices with the displayed table. Keep the whole set of matching columns. Missing, inconsistent or ambiguous responses justify no specific match-based route. With a complete unique match, show the first divergence from the proposed interpretation and start there, or show an exception when the responses fit. For an open dispute with no target, open a contrasting position. The explanation states why. A replacement records the learner's reason and updates the starting step. The [selector](../../web/frontend/src/practice.js) does not parse free text, adjudicate disagreements or assign a misconception. The Next button and direct navigation remain under reader control.

**Next experiments.** Rank competing activities by expected improvement in independent dimensions at comparable cost. Keep a frontier of nondominated options over elapsed time, verification steps, prerequisite work, interruptions and self-reported effort. Treat uncertainty or unmeasured dimensions as unknown. Assess quality constraints independently before preferring a faster path. A minimal example count is a transparent starting heuristic, with no claim that it minimizes human cost.

| Question | Transparent next step | Condition for escalating complexity |
|---|---|---|
| Which prerequisite is missing? | Ask a brief prerequisite probe, offer alternative entry points, record a dispute. | Compare against self-selection and a fixed order on independent performance across prior knowledge. |
| What should distinguish the remaining interpretations? | Ask the reader to state their own rule. Add a reviewed counterexample with one changed fact. | Compare exact separation with weighted pair coverage and expected entropy reduction per unit of cost under explicit priors and response noise. Include an unknown-model outcome. |
| How much help? | Offer a short explanation, source passage, counterexample and detailed argument on request. | Randomize depth and compare assisted task completion, immediate independent attempts and delayed application. |
| When to stop? | Let readers stop, skip or try a new case. Stop matching once no row can split the current set. | Only after a prospective test, recommend stopping when a further prompt has negligible independent benefit relative to cost. Never translate indistinguishability into mastery. |

## Ownership, trust and decisions

| Record | Owner and default | Inspection, retention and correction |
|---|---|---|
| Graph, source and signed peer log | Existing investigation and room access policies | Read-only inputs for practice. Preserve earlier versions and separate review decisions. |
| Private pack | Local editor | Keep outside served directories. Contains private rubrics. Serve only stage-specific allowlists. Record digest and code revision. |
| Practice history | Reader, volatile browser memory | No response POST, browser account, analytics or automatic persistence. Clear or reload discards the tab's working record. An optional download contains sensitive free text. Readers control copies and can retain a new receipt after adding a correction. |
| Grading | Authorized reviewer, offline | Blind packet omits explicit stance, confidence, mode and challenge trail. Reasons may reveal them. Keep disputed grades and rationales separately. No central reputation or score. |
| Existing human study | Research operator under separate consent | Dedicated local study database and recorded assignment. Clearing practice has no effect on a study log. Never join reader codes, peer keys or identities by default. |

Hosts can observe requests for editions and stages. A source link visits an external site. Use loopback, a private machine and fresh profiles, disable access logs and keep author tools away from study readers. The stage boundary avoids accidental hints. It cannot prevent a determined reader reopening material. A receipt detects changes relative to an independently saved hash. It provides no proof of independence, authorship or attention.

| ADR | Decision | Consequence and revisit trigger |
|---|---|---|
| 01 | Keep three logical views and existing stores. | Simple offline reconstruction, no cross-device personal sync. Revisit only with a reader-controlled portability need. |
| 02 | Pin bounded editorial material. Label registered evidence and contested positions differently. | Additional review work buys source traceability. Reject changed anchors and re-review. |
| 03 | Exact finite comparisons, explicit ambiguity and overridable suggestions. | Transparent and falsifiable. Revisit probabilistic models after out-of-sample improvement relative to simple rules. |
| 04 | Separate stance, evidence, task support, transfer and later recall. | Independent grading is costly. Reduce unnecessary tasks after reviewer agreement and fatigue are measured. |
| 05 | Practice is self-selected and volatile. Existing controlled A/B sessions remain unchanged. | Voluntary exports cannot estimate attrition. An assigned C–E experiment needs its own protocol, consent and denominator. |
| 06 | No wallet, external annotation service or model dependency. | Keep participation possible without disclosure. Verify recipient scope, key state and revocation before any future signed sharing. |
