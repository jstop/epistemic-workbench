# Research traceability and delivery gates

Last reviewed 18 December 2026. The original four weeks identify outcomes. They are not deadlines or evidence that an experiment succeeded. A verified implementation can be ready for a pilot while the learning question remains open.

## Reconcile the original milestones

| Milestone | Preserved work | Change in priority |
|---|---|---|
| 1 · Source and benchmark | Frozen private graph, reproducible case table, common diagnostic subset | Test missing rules and indistinguishable outcomes. Keep target-specific teaching sets distinct from a common separating set. |
| 2 · Native transfer | Learn, full Inspect, evidence, brief and guided paths, controlled reader, blind reporting | Add reviewed history, contrasting cases, an overridable starting point, teach-back and a reading-closed application. Measure stance separately. |
| 3 · Independent correction | Signed review decisions and preserved disagreement with a read-only observer | Use a verified historical prefix for editorial prompts. Keep separate access controls, private first answers and author review. Human collaboration remains untested. |
| 4 · Human feasibility | Frozen A/B protocol and simulated dry run | Keep that protocol intact. Validate the new materials, independence of the rubric and withdrawal of assistance before proposing a separately assigned intervention. No recruitment or human results implied. |

## Requirements and evidence

References point to [P1–P8](primary.md), [S1–S15](adjacent.md), [J1–J9](projects.md) and the [architecture decisions](README.md#ownership-trust-and-decisions). These are reasons to test the requirement. None establishes an effect in this system.

| Requirement | Basis | Decision and delivery | Test or falsifier |
|---|---|---|---|
| R1 · Preserve sources and opposing interpretations | S11–12, J4–6 | ADR 01–02. Use existing typed argument and evidence IDs. Distinguish an excerpt of a disputed position from a registered source. | [Practice tests](../../tests/test_practice.py) reject source promotion and changed guides. A reader must find both the claim and the objection. |
| R2 · Recover useful past distinctions | P3, J6 | ADR 02. Extract a candidate from an explicit revision, active defeater or a verified room decision. Require editorial selection. | [History tests](../../tests/test_learning_history.py) check references, status and tampering. Reject unsupported author psychology. |
| R3 · Select informative examples under uncertainty | P1, P5, S1, S5, S7, S13 | ADR 03. Compute minimum common subsets in bounded tables, keep tied columns, ask for the rule and permit no match. | Exhaust small pools, add a plausible hidden rule and test a case outside the selected rows. Check actual reasoning separately from predictions. |
| R4 · Offer contrasting cases before telling | P2, P6, S8 | ADR 03. C presents selected facts first and requests a reason. | Check the first response contains no outcomes or explanation. Compare against a matched explanation-first activity. |
| R5 · Make adaptation inspectable and optional | S2–6, S10, J1, J3, J7–8 | ADR 03. D uses definite responses only and permits a correction. The relation is suggested background. | [Routing tests](../../web/frontend/tests/practice.mjs) cover ambiguous, partial, inconsistent and new interpretations. Compare with fixed order. |
| R6 · Recognize understanding through dissent | P4, P7, S11–12, J2, J4–5 | ADR 04. E elicits a reconstruction. All formats support independent reasons, challenges and a separate optional judgment. | [Blind review tests](../../tests/test_practice_review.py) withhold stated position and reject a stance score. Mirror-answer audit remains required. |
| R7 · Distinguish assistance, application and retention | P8, S9, S15, J9 | ADR 04–05. Record an attempt or skip on a new task, declared help and timing. Keep A/B follow-up separate. | Browser check for a hidden reading. [Reader tests](../../tests/test_reader.py) verify the timed delay and rejection of early submission. Test durable learning with new readers. |
| R8 · Control one's own record | S11, S14, J6 | ADR 01, 05–06. The practice tab has no identity requirement or response endpoint. Support local export, revision and clearing. | Inspect traffic, replay against an independent receipt, then change a field or truncate the log. Keep exports out of public repos. |
| R9 · Preserve collaboration without enforced consensus | P7, S12, S14, J4–6 | ADR 06. Reuse [signed review](../../PEER_REVIEW.md) separately from practice. | Two independent keys, a pending objection and a third observer. A later trial must distinguish new information from conformity. |
| R10 · Minimize cost subject to quality | P2, P4, P6, P8, S6, S10, S13 | ADR 03–05. Keep attempt, effort, uncertainty, evidence and independent reasoning visible. | Compare distributions per [protocol](experiments.md). Reject a faster intervention if independent quality is worse beyond an agreed margin. |
| R11 · Make the beginning discoverable | First-use feedback, P2 | Explain the purpose and the concrete disagreement before any specialist question. Offer a single starting action and optional access to other paths. | Verify visibility without scrolling, both interpretations and a way back. If new readers still ask where to start or why the example matters, revise the opening. |
| R12 · Test a proposed misunderstanding | R1, R6, direct reader feedback | [Open the conversation](transcripts.md), compare accounts, inspect and correct attributions, add cited evidence and retain opposing reviews. | Check exact quoted lines. Reject a forged search reference. Ask each participant separately whether the interpretation captures their position. |

## Dependency-aware backlog

| Priority and stage | Needs | Exit criterion | State |
|---|---|---|---|
| P0 · Preserve baseline | Frozen inputs | Reproduce the deterministic audit, A/B reader, signed correction, history replay and blind export with temporary stores. | Automated |
| P0 · Transcript investigation | Pinned source and private guide | Add a new question, manual and AI-assisted citations and a contested correction. Reopen without changing source text. | Local browser rehearsal with offline search fixture |
| P1 · Participant review | Transcript investigation, consent and separately controlled access | Compare independent speaker corrections with the inferred turns. Preserve contrary accounts and uncertainty before proposing any change in an upstream workspace. | Pending |
| P0 · Private practice | Baseline | Two investigation types, five self-selected approaches, a contestable rule match, private revision, original response retained, independent packet with no stance field. | Automated |
| P0 · First visit | Practice and source links | Open old and new demo links. Reach a cited distinction without a form, account or recorded attempt. Separately observe whether a first-time visitor can explain why the example was selected and find both accounts unaided. | Browser checks passed. Human usability check pending |
| P0 · Independent materials audit | Practice | A separate reviewer verifies anchors, omitted alternatives, history wording, response burden, position symmetry and transfer novelty. Resolve or exclude ambiguous items. | Next |
| P0 · Assigned A/B feasibility | Baseline, source audit, consent and approved data arrangements | Report allocation, deviations, interruptions, missingness, reviewer agreement and timed seven-day returns. Document any unusable tasks. No power claim from feasibility. | Awaiting authorized readers |
| P1 · Mechanism trial | Materials audit and feasibility findings | Implement matched ordering control, fixed assignment, assistance exposure events, first-attempt denominators and fresh delayed cases for one comparison. Freeze registration and test by rehearsal before enrollment. | Proposed |
| P1 · Author and learner corrections | Materials audit | A second editor can contest a generated prompt, compare versions and withdraw it. Readers can choose among alternative background paths without changing logical edges. | Proposed |
| P1 · Independent collaboration trial | Independent private attempts and consent | Compare before/after reconstructions and unique evidence, preserve disputes, and ask a third reader to reproduce decisions. | Proposed |
| P2 · Better selection and learner inference | Adequate held-out observations, privacy review | Beat simple targeting on later independent application, calibration and cost including subgroup checks. Publish failures. Otherwise retain simple matching. | Deferred |
| P2 · Personal exchange and external adapters | Specific cross-device need, authorized scope and recovery policy | Round-trip one consented proposal without learner history. Verify permissions and revocation independently of factual review. | Deferred |

## Main risks and open decisions

**Persuasion by selection.** A system can hide alternatives, make a contested dependency mandatory or optimize for agreement. Record the candidate set and tie-breaker, allow correction, ask a separate editor for the strongest omitted case and run mirrored grading. It remains open whether readers actually notice or use those controls.

**Selection and privacy.** Voluntary exports exclude non-exporters. Private text can identify people or reveal a condition. Do not infer prevalence or attrition from downloads. Test retention, access and withdrawal arrangements before collecting research observations.

**Cost displacement.** Curating an accurate contrast can consume more time than many readers save. Record editorial and review effort, rejected candidates and reuse before scaling. Reopening a source can reveal later changes. Keep the original source ID and edition.

**Authority and representation.** A key authenticates a signing channel. A credible speaker can still be wrong, and a recorded passage can be misinterpreted. A nominally independent reviewer may share the editor's assumptions. A challenge requires separate evaluation and can remain unresolved. No inferred personal status is a condition of participation.
