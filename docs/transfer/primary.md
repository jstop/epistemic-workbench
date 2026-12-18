# Evidence register for knowledge transfer

Reviewed 18 December 2026. This is a targeted reading of eight requested works. Each entry separates the published result from a proposal for Workbench. The experiments below have no human results here. Keep the existing [matched reading protocol](../../KNOWLEDGE_TRANSFER.md) identifiable when testing a new mechanism.

| ID | Evidence | Decision to test | Primary failure signal |
|---|---|---|---|
| [P1](#p1) | Formal teaching dimension | Compare model predictions before choosing cases | A new plausible rule survives the supposed diagnostic |
| [P2](#p2) | Three classroom studies | Elicit a distinction before explaining it | No gain on new predictions at comparable cost |
| [P3](#p3) | Meta-analysis of training | Use revisions to prompt expert elicitation | Unsupported reconstructions or excessive review time |
| [P4](#p4) | Meta-analysis of prompting | Ask readers to supply a missing inference | Paraphrase improves while unaided transfer stalls |
| [P5](#p5) | Formal model and three experiments | Expose selection intent and omitted alternatives | Readers mistake selected cases for prevalence or endorsement |
| [P6](#p6) | Randomized visual categorization | Check comprehensibility independently of separation | A clearer, less optimized case teaches more |
| [P7](#p7) | Quasi-experimental seminar | Reconstruct reasoning with objections and implicit premises | Better diagrams without better analysis of unseen arguments |
| [P8](#p8) | Randomized assistance experiments | Separate assistance, withdrawal and delayed performance | Stronger aided work alongside worse unaided attempts |

## P1

**Goldman & Kearns (1995), [On the Complexity of Teaching](https://www.sciencedirect.com/science/article/pii/S0022000085710033).** Access covered the journal abstract and [authors’ report abstract](https://repository.library.washu.edu/cse_research/591/). The original full text was unavailable. [Doliwa et al., §2.2](https://www.jmlr.org/papers/volume15/doliwa14a/doliwa14a.pdf) gives the formal definition. A teaching set for a target contains labeled instances consistent with that target alone in a specified class. The teaching dimension takes the **maximum across targets** of their minimum teaching-set sizes.

[Workbench’s selector](../../epist/lesson.py) solves a related problem. It finds one smallest subset of cases whose prediction columns distinguish **every pair**. A synthetic example shows the difference. Let four rules each predict yes only for their own one of four cases. Each rule has a one-example teaching set, the case it labels yes. A shared diagnostic needs three cases because any two leave two rules predicting no twice. The order of a fixed set cannot affect its separation, though order may affect learning.

**Decision and check.** Retain the candidate pool, model versions, tie-breaker and residual collisions. Check small pools by exhaustive enumeration. Add a duplicate column and a rule differing only outside the pool. Report unresolved ambiguity for both. Elicit the learner’s own reason, permit a new rule and let them correct a match. Matching a pattern only establishes consistency with those predictions. A guess, a rule switch or a missing hypothesis can produce the same pattern. Test on held-out cases and ask independent reviewers whether the reason actually supports the proposed interpretation.

## P2

**Schwartz & Bransford (1998), [A Time for Telling](https://www.wright.edu/sites/www.wright.edu/files/uploads/2017/Feb/event/Schwartz_Bransford_1998_TimeForTelling.pdf), full article, especially Experiment 3.** College students analyzed contrasting psychology data before a text or lecture. They subsequently predicted outcomes of a hypothetical experiment more successfully than comparison groups. In Experiment 3, 36 students took part, with 80 minutes of initial work and a later 30-minute lecture or more analysis. Prediction was assessed seven days later. Analysis followed by explanation outperformed both summary followed by lecture and repeated analysis. This leaves a short, self-guided adaptation untested.

**Decision and check.** In C ask what differs, what stayed fixed and what would change the prediction. Accept uncertainty, then provide the passage and interpretation. Compare with an explanation-first B variant using the same cases, prompt, feedback and time allowance in reverse sequence. Comparing against an existing B without the prompt bundles order and generation. Measure pre-reveal distinctions, extra time, abandonment and novel predictions after the explanation is withdrawn.

## P3

**Tofel-Grehl & Feldon (2013), [Cognitive Task Analysis–Based Training](https://doi.org/10.1177/1555343412474821), [full text](https://scispace.com/pdf/cognitive-task-analysis-based-training-a-meta-analysis-of-2f4wpk4sxt.pdf), pp. 297–301.** The synthesis reports mean Hedges’ *g* of 0.871 over 56 comparisons from 20 studies. Multiple outcomes could come from one study. Methods, settings, comparison groups and outcomes varied, including historical baselines and self-efficacy. These studies concern training designed through task analysis. They provide no estimate for automatic inference from a revision log.

**Decision and check.** Treat a substantive change as an elicitation prompt. Show the earlier and later records, source references and dates. Ask the investigator which cue mattered, which alternative seemed plausible and what would reverse the change. Keep the answer, a generated suggestion and the actual change separately attributable. Preserve unknown causes and rejected suggestions. Compare history-assisted authoring against authoring from the final graph alone. Have a second reviewer check supported distinctions, false causal attributions, omissions and minutes of review per usable candidate. Test the approved candidates with readers separately.

## P4

**Bisra et al. (2018), [Inducing Self-Explanation](https://eric.ed.gov/?id=EJ1186664), [full article](https://gwern.net/doc/psychology/spaced-repetition/2018-bisra.pdf), Results and Discussion.** The random-effects synthesis of 69 effects from 64 reports found a mean benefit of *g* = 0.55 (95% CI 0.45–0.65) for prompted self-explanation. Heterogeneity was substantial (I² ≈ 65%). Many studies did not fully report time on task. An average learning benefit does not establish a time saving.

**Decision and check.** In E ask the learner to explain how a passage warrants an inference and when it could fail. Use a time-matched summarization task as a comparator. Preserve the first attempt and revisions following feedback separately. Blind reviewers to condition where feasible. Score inferential links, assumptions and defensible counterexamples independently of verbosity, conclusion and writing style. Keep a new unaided problem as a common endpoint because producing the explanation is itself an intervention.

## P5

**Shafto, Goodman & Griffiths (2014), [A Rational Account of Pedagogical Reasoning](https://pubmed.ncbi.nlm.nih.gov/24607849/), [full article](https://shaftolab.com/assets/papers/shaftogg14.pdf), §§6–11.** Their model connects teachers’ choice of examples to learners’ beliefs about how the examples were selected. Teaching games covered rules, prototypes and causal concepts. For example, people teaching a hidden rectangle favored positive points near corners. The model describes patterns under structured assumptions about the task and teacher. Its fit does not establish a reader’s actual reasoning process or the truth of the teacher’s view.

**Decision and check.** Separate the teaching rationale from the evidential warrant. Show why a case was selected, the alternatives compared, an omitted case and the limits of the comparison. Let the learner request a counterexample. Keep the rationale available in both arms and test showing it by default versus on demand. Ask whether the sample warrants claims about typicality or real-world frequency. Check whether readers can reconstruct a competing position even when it conflicts with the curator’s preferred interpretation.

## P6

**Mac Aodha et al. (2018), [Teaching Categories to Human Learners with Visual Explanations](https://arxiv.org/abs/1802.06924), [full paper](https://arxiv.org/pdf/1802.06924), §5, Table 1.** Crowd workers were randomly assigned to teaching strategies and image datasets, with 20 training examples and 20 test images without feedback. Joint example and explanation selection using image-derived hypotheses led on two of three datasets. On characters it fell behind random images with explanations. Performance improved with a human-similarity representation and manually assigned interpretability scores. Both inputs changed, so the gain cannot be attributed to either alone.

**Decision and check.** Require author review of what a novice can discern, independently of the number of models separated. Try a cue pointing to the changed fact and a trace to the relevant passage. Compare case selection and cue visibility as separate factors with the same assessment, access to sources and number of examples. Track confusion by case, language difficulty and unfamiliar transfer. A visually salient feature in a classification task is only an analogy for a relevant passage in an argument.

## P7

**Cullen et al. (2018), [Improving Analytical Reasoning and Argument Understanding](https://pmc.ncbi.nlm.nih.gov/articles/PMC6279835/), full article, Results and Methods.** A 12-week seminar combined diagram construction, small-group work, gradually reduced scaffolding and individualized feedback. Students improved more than controls on LSAT Logical Reasoning forms (*d* = 0.71, 95% CI 0.37–1.04). A separate comparison of blindly graded essays also favored seminar participants. Enrollment was nonrandom. Instructor time, selection, practice and collaboration limit attribution to visualization.

**Decision and check.** Compare constructing an argument against inspecting the completed argument with equal feedback. Ask readers to distinguish jointly necessary premises from separate reasons, supply an unstated assumption and locate the strongest objection. Preserve equivalent alternative structures. Evaluate an unseen text without the diagram. If adding peer review, collect a private answer first and randomize collaboration separately so agreement after discussion cannot substitute for independent reconstruction.

## P8

**Liu et al. (2026), [AI Assistance Reduces Persistence and Hurts Independent Performance](https://arxiv.org/abs/2604.04721).** The supplied arXiv record is a preprint (v6 dated 13 October 2026). A [COLM 2026 record](https://proceedings.colm.cc/paper_files/paper/2026/hash/c2166d01fe4bcd694aba89f608737678-Abstract-Conference.html) appears in the conference pre-proceedings. The [full conference paper](https://proceedings.colm.cc/paper_files/paper/2026/file/c2166d01fe4bcd694aba89f608737678-Paper-Conference.pdf) identifies itself as published at COLM, and the [Oxford repository](https://ora.ox.ac.uk/objects/uuid%3A52f0b738-d802-49f4-9976-21ce4deb6b66) lists it as published and peer reviewed. These are versions of the same evidence.

The randomized experiments report better assisted performance and poorer performance immediately after withdrawal. In Experiment 3, 168 participants remained after exclusions. Mean solve rates on three unaided reading problems were 0.76 following AI access and 0.89 for controls. Skip rates were 0.08 and 0.01, with responses under five seconds also counted as skips. The aggregate skip difference in Experiment 2 was statistically inconclusive. Participants chose how to use assistance, so hint versus direct-answer subgroups cannot establish a causal difference between those modes. The authors explicitly leave durability open (§6).

**Decision and check.** Distinguish material available, assistance actually used and self-reported outside help. Preserve the open-book A/B task as such. Assess a fresh problem with the reading and feedback withheld, then a distinct delayed problem. Report attempts, explicit skips, incomplete sessions, correctness among attempts, reasoning quality and actual return delay separately. Never infer motivation from a skip alone. Compare staged hints with direct answers only under a separate randomized design. Treat any drop in unaided reasoning as a reason to investigate the intervention even if completion becomes faster.
