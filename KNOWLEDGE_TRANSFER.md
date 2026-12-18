# Learn and the private reader

Minimize the cost of acquiring justified understanding without sacrificing its quality. Transfer understanding without requiring allegiance to a conclusion. A justified refutation can demonstrate understanding. A quick correct guess is weak evidence. Ask for the rule, its basis, what would reverse the decision and what the record leaves open.

See the [architecture and evidence register](docs/transfer/README.md), [experiment design](docs/transfer/experiments.md) and [requirements and delivery gates](docs/transfer/roadmap.md). The original A/B protocol below remains a separate study.

## Ways to examine an investigation

**[Investigate a conversation](docs/transfer/transcripts.md)** opens a transcript and lets you check alternative explanations against the original passages. Select a new exchange, raise a question, add a source manually or through a reviewed AI web search, and record a correction. The local journal preserves disputed readings.

**Start here** opens a short example at the [local demo](http://127.0.0.1:8112/) when the first practice entry includes an opening. Find out why two people disagree. Follow the facts they share, check each interpretation against its source and see what remains open. Stop there or explore the investigation. The walkthrough collects no responses.

**Private practice** is a separate, opt-in path at `/practice` on a configured demo reader. Try contrasting cases before an explanation, change a suggested starting point or teach the argument back. Close the reading to try an unfamiliar case. Save a private receipt or clear the session. [Offline review](docs/transfer/review.md) separates the reader's stated judgment from their explanation.

**Argue → Learn** works on any workspace. Try `?ws=NAME&tab=learn`. Follow a premise or assumption, inspect a recorded passage, look at objections, jump to another claim or ask which conclusions depend directly on the selected item. A dependency indicates what to recheck. The truth of other arguments may be unchanged. Inspect, Analysis and the original graph remain available. Review status and confidence belong to the authoring tools.

**The study reader** serves one curated edition on a separate loopback port. A is continuous prose. B adds a navigable sequence, a choice of focus with its prerequisites, links from interpretations to passages, and worked examples with changeable facts. Both render the same facts, cases, alternatives, limits, excerpts and questions. Before using a guide, check both renderings for omissions or cues. The author preview can show the full, unfiltered research history, which can itself contain solved examples. Never use that page with study participants.

**[Peer review](PEER_REVIEW.md)** opens a separate, private copy of the guided reading. Readers can cite a passage, challenge an interpretation and sign a proposed correction. Another key must review the change. The shared reading is reconstructed from that history. Keep this exercise separate from the matched comparison to avoid coaching and prior exposure.

## Reproduce locally

Start from a private copy of a workspace, its guide and a fresh log path outside all public repositories, static assets and library builds. Run from this repository with dependencies installed. Replace the paths and workspace name with the local study package.

```sh
source ~/python/global/bin/activate
umask 077
export PRIVATE="$HOME/private-reader"
export EPIST_WORKSPACES="$PRIVATE/workspaces" EPIST_GUIDES="$PRIVATE/guides"
export EPIST_LESSON="$EPIST_GUIDES/trails.json"
export EPIST_STUDY_DB="$PRIVATE/demo.sqlite" EPIST_STUDY_KIND=demo
export EPISTEMIC_BRANCH=dev EPIST_WEB_ACTOR=agent:workbench-preview
make build
python -m uvicorn web.reader:create_app --factory --host 127.0.0.1 --port 8112 --no-access-log
```

Open [the reader](http://127.0.0.1:8112/read). For the optional author preview, use the same exports in another terminal and run `EPIST_PREVIEW_ONLY=1 EPIST_READER_URL=http://127.0.0.1:8112/read make serve PORT=8113`. Set the reader link only for a matching single-guide preview. The preview blocks mutations and Braid exchange. The normal Workbench is unchanged without these settings. The reader has no author, library, export, grading or admin endpoints. Its API honors the existing server bearer token if configured. Keep it on loopback. Stop the author server and restrict access to local files and other apps during an actual session.

## Author a guide

Use the synthetic walking-trail example in [test_reader.py](tests/test_reader.py) as a complete input fixture. The guide lives at `$EPIST_GUIDES/<workspace>.json`. Review it as a private, versioned interpretation. Never embed it in frontend code, the graph, or a public fixture.

1. Set `workspace` and `graph_sha256`. The latter is `study.edition_id(graph_io.export_graph(store))`, SHA-256 over sorted compact Python JSON. Use the exact imported store, including its attribution and review fields. A changed graph invalidates the guide at preview or reader startup. A running reader holds its frozen edition. Preserve the original guide, export, code revision and environment alongside each log.
2. Write `topic`, `title`, `intro`, `crux`, `alternative`, `open` and `basis`. Include the scope, a plausible competing interpretation and a specific unresolved question. Optionally record the guide's `editor` channel.
3. Each ordered entry in `steps` names a `claim` and directly supporting `source` by node ID. Add `heading`, `explanation`, `section`, `scope` and an optional `requires` list of earlier claim IDs. These are pedagogical prerequisites. Graph assumptions are still independently inspectable. A recorded ID, quoted passage and HTTP(S) source link are required. Check the full source yourself. A recorded excerpt does not establish the truth of an interpretation. Optional `source_log` entries copy `source`, `evidence_id`, `actor` and `recorded_at` from a trace of the matching evidence.
4. List at least two step IDs in `compare`. For each of 1–16 practice `cases`, supply a `label`, `facts` and an `outcomes` map keyed by those IDs. Each cell has a consistent categorical `result` and a `why`. The smallest distinguishing set is found by trying subsets in increasing size until each column has a distinct prediction sequence. Ties use author order. An empty set means the supplied cases cannot separate all columns. This compares authored predictions only. Validate them independently and hold out assessment cases.
5. Use separate `immediate` and `retention` item lists. Each question needs a unique string `id`, `prompt`, distinct `choices`, zero-based integer `correct`, `dimension` and private `rubric`. Only the ID, prompt and choices are sent for the open phase. Inspect the learner fields themselves for inadvertent answers. Never use a stored claim confidence as a grade.

The guide digest, including the graph digest and rubric, identifies the edition. A change creates a new comparison group. See [lesson.py](epist/lesson.py) for the projection and [reader.py](web/reader.py) for the HTTP boundary.

## Feasibility protocol

- **Demonstration and simulation.** Demo lets the visitor choose A or B. Use `simulation` and a disposable log for scripted traffic. Automated checks exercise the instrument. No software test counts as a participant.
- **Human study, pending independent review.** Freeze the edition, primary criterion and review instructions first. Arrange informed consent, retention and withdrawal handling before recording. Use a dedicated private log and `EPIST_STUDY_KIND=human` only for authorized sessions. Recruit fresh independent readers. Record familiarity before assignment. Start each person once in a fresh environment. The server chooses A or B with equal probability and rejects client assignment. Random assignment can produce unequal group sizes. Avoid crossovers and external help. Log deviations and authoring effort separately.
- **Immediate measure.** Permit the supplied material and links equally. Ask for independent reasoning, evidence, assumptions, error detection, a changed fact and application to an unfamiliar rule. Collect probability of correctness per answer. Encourage a supported challenge and proposed improvement. Leave omissions missing. Starting a session records the assignment, even without a submission.
- **Follow-up.** Give each participant their private return code. Seven days after submission, the first eligible resume opens fresh questions without the reading. Withhold feedback until completion. Record actual delay. A missing return includes people whose window has yet to open. A code identifies a session and permits use by its holder. It cannot authenticate a person, prevent repeat enrollment or police access to outside material.
- **History.** Raw responses are separate research observations. Each session has an append-only sequence of digest-linked events under a pseudonymous reader channel. Replay detects edits within a chain, with no external protection against truncation or deletion. A proposed correction carries the original claim ID, server-derived text digest and edition. It remains unreviewed and never changes a claim, source, belief or owner sign-off. Keep logs private and separate from archived library data.

## Blind review and reporting

Run once per frozen edition. Use a fresh private output directory for every export. Keep the full observations away from the reviewer until grades are locked.

```sh
out=$(mktemp -d "$PRIVATE/review.XXXXXX")
python -m epist.study "$EPIST_STUDY_DB" "$EPIST_LESSON" --blind > "$out/blind.jsonl"
python -m epist.study_report "$out/blind.jsonl" --template > "$out/grades.jsonl"
```

Grade each submitted reason against its item rubric. Also grade three overall criteria separately. Does the reader explain the decisive inference, identify the controlling evidence and recognize the relevant assumptions? Score a challenge separately for a specific objection with supporting grounds and an actionable correction. Enter 1 for demonstrated, 0 for failed or leave null for unassessed. A well-founded disagreement can receive full reasoning credit. The strict composite still depends on the frozen answer key, so flag disputed items and report them separately. Free text may reveal the reading format. Preserve reviewer identity and any adjudication in a private versioned review record.

```sh
python -m epist.study "$EPIST_STUDY_DB" "$EPIST_LESSON" > "$out/observed.jsonl"
python -m epist.study_report "$out/observed.jsonl" --grades "$out/grades.jsonl"
```

Results are descriptive, grouped by edition, session kind and condition. The proposed proxy for time to justified understanding is elapsed time to a complete submission with all choices correct, all reasons passing and all three overall criteria passing. Report how many were assigned, submitted, completed, reviewed and met the criterion alongside the median for those who met it. Compare errors and missingness even if one group is faster. The proxy measures time to a successful submission, not the instant of learning. There is no estimate when nobody qualifies.

The report also includes outcomes by dimension, wrong answers at ≥80% confidence, mean squared probability error (Brier score), challenge quality and follow-up. Brier uses answered items and lower is better. Server time includes interruptions. Client reading and response times exclude hidden tabs, restart on resume and cannot measure attention. Clicks and self-reported help approximate effort. Technical checks or a small feasibility cohort cannot establish learning gains or equivalence.

## Living roadmap and acceptance checks

| Stage | Status | Exit check |
|---|---|---|
| 1 · Source and instrument | Private baseline audited | Reproduce the case table and discriminating pairs from frozen inputs. Check each rule against a recorded passage and state the evidence limit. |
| 2 · Reader | Implemented locally | Run `make build` and `make test`. In a fresh browser exercise both formats, evidence, a changed case, a skipped answer, a challenge and code-based resume. Check a narrow viewport. Verify no keys, graph calls or mutations on the study surface. Confirm drift and replay rejection. |
| 3 · Independent correction | Implemented locally and rehearsed with simulated signers | Two participants can challenge and review a change privately. Bind responses to the exact prior version. A third reader must reconstruct the original, objections, review state, affected conclusions and correction. Test stale versions, forgery, replay and revocation. Independent human use is still untested. |
| 4 · Human feasibility | Protocol prepared, human sessions pending | Rehearse both assignments, an incomplete record, a timed return and blind review on a disposable log. With consenting readers, report assignment, incomplete cases, time and quality by format, seven-day return, authoring cost and usability failures. Resolve any severe errors before a larger trial. |

**Integration gaps.** The editor uses a process-wide author channel. Reader codes and review keys cannot confer owner authority. Existing review and fork history cover working arguments. A peer correction affects its room only. An author must separately evaluate any proposal for the graph and publish a new guide edition through the normal gates. The [identity review](PEER_REVIEW.md#identity-and-limits) covers Braid, KERI and Veridian. The dormant mapper’s shared-ground and crux concepts are useful when authoring guides.

Keep any later host rollout separate. Verify deployed code revisions, exercise the development build, review the promotion gate and obtain authorization before deployment. The local study log is outside production backup and promotion.
