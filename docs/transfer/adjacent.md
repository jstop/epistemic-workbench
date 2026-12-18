# Research register · Learning, diagnosis and independence

The decision to explain something and the decision that a reader understands it require different evidence. A plausible difficulty can justify offering help. Claiming independent performance requires observing the reader without that help.

This is a targeted review across fifteen fields. The linked studies, syntheses and formal models describe other settings. Each **Design**, **Test** or **Defer** paragraph is a proposal for Workbench. None of the reported effects measures this application. The [existing protocol](../../KNOWLEDGE_TRANSFER.md) permits the reading during the immediate assessment. Distinguish those results from tasks completed with all materials put away.

## Choosing what to offer

### S1 · Knowledge tracing

[Corbett & Anderson (1995), programming tutor study and model](https://doi.org/10.1007/BF01099821) distinguish a latent learned state from observable successes and mistakes by allowing guesses and slips. In their [discussion of slip estimates](https://perso.liris.cnrs.fr/pierre-antoine.champin/2014/m2iade-ia2/_static/893CorbettAnderson1995.pdf), they explicitly consider a different rule that usually agrees with the target. Occasional errors could be systematic under that rule.

**Design.** Preserve the actual prediction and reason. Ask for a case where the proposed rules diverge. Let the reader supply a different rule or say they changed their mind. Even a perfect run over indistinguishable examples leaves the underlying reasoning unresolved.

### S2 · Cognitive diagnostic assessment

[de la Torre & Chiu (2016), model, simulation and fraction-subtraction illustration](https://pubmed.ncbi.nlm.nih.gov/25943366/) examine the Q-matrix, a table relating items to the skills they require. Expert assignments can be wrong. Their statistical method depends on a specified model and response data.

**Design.** Version each proposed item–skill link alongside its rationale and rubric. If an item requires both source selection and applying an exception, one error leaves the cause ambiguous. Probe them separately before recommending either prerequisite. Review ambiguous items with readers before fitting a diagnostic model.

### S3 · Knowledge space theory

[Doignon, Falmagne & Cosyn (2013), chapter 8, §8.3](https://doi.org/10.1007/978-3-642-35329-1_8) define feasible sets of problem types and the *outer fringe* of a state, the items that could individually be added while keeping the state feasible. The mathematics assumes a specified family of states. An argument graph supplies no such guarantee.

**Design.** Offer several plausible next topics and show which proposed background links put each on the list. Permit skipping or disputing a link. Successful unaided work after a skip is a reason to re-examine the teaching order. A reader might already know the background.

### S4 · Bayesian learner modeling

[Käser et al. (2017), five educational datasets](https://cgl.ethz.ch/publications/papers/paperKae17a.php) used dynamic Bayesian networks to represent related skills jointly and reported better prediction on unseen data than the compared methods. Predicting an answer and improving the result of instruction are different objectives.

**Defer Bayesian fitting.** Retain observations separately from versioned, revisable inferences. First compare any proposed model against a simple rule on later unaided responses from held-out people and topics. Check calibration and failure cases by familiarity. Even a predictive improvement needs a separate comparison of the resulting teaching decisions.

### S5 · Active learning and adaptive testing

[Cohn, Ghahramani & Jordan (1996), statistical active learning](https://mlg.eng.cam.ac.uk/pub/pdf/CohGhaJor96b.pdf) select queries to reduce a machine learner's expected predictive variance under assumptions about bias. [Han (2018), adaptive testing review](https://pubmed.ncbi.nlm.nih.gov/29575849/) treats item selection, content coverage and exposure control as separate concerns. Neither objective establishes which example teaches a person best.

**Design.** Adapt practice only. Keep a common set of unseen assessment items outside the selector. Exclude previously revealed items, check coverage of each objective, explain the tie-break and allow another route. Test the exclusion with a deliberately informative held-out item that would otherwise win.

### S6 · Intelligent tutoring systems

[Kulik & Fletcher (2016), meta-analysis of 50 controlled evaluations](https://doi.org/10.3102/0034654315581420) report a median advantage of 0.66 standard deviations, with substantial variation between locally developed and standardized outcome measures. Alignment between instruction and evaluation can change the apparent benefit.

**Test.** Compare targeted and fixed explanations with the same content budget. Use both a closely aligned task and an independently authored unfamiliar case. Report them separately with actual time and help. An advantage confined to near copies of practice warrants checking for cues.

## Learning and assessing reasoning

### S7 · Concept inventories and misconceptions

The [Force Concept Inventory, Hestenes, Wells & Swackhamer (1992), Table II](https://davidhestenes.net/modeling/R%26E/FCI.PDF) maps choices to possible everyday models of motion. [Yasuda et al. (2018), follow-up probes on four items](https://doi.org/10.1103/PhysRevPhysEducRes.14.010112) found that correct choices sometimes concealed erroneous reasoning, with differences by item. A physics inventory provides limited guidance about contested value judgments.

**Test.** Elicit a reason before feedback. Add a probe changing just the decisive fact. Audit cases where prediction, stated rule and later application disagree. For a disputed question, ask what each position predicts before inviting the reader's own view. Keep dissent out of the misconception labels.

### S8 · Productive failure

[Sinha & Kapur (2021), 53 studies and 166 comparisons](https://doi.org/10.3102/00346543211019105) found an average advantage for problem solving before instruction over the reverse sequence (Hedges’ g = 0.36, 95% CI 0.20–0.51). Subgroup trends favored instruction first for younger children and domain-general skills. An invitation to guess is a smaller intervention than the designs reviewed.

**Test.** Compare the same paired cases, prediction prompts and explanation in opposite orders. Include a final reconciliation of the reader's attempt with the worked example in both conditions. Hold other assistance fixed. Measure abandonments, time and unaided transfer. If the prompts also change, describe the comparison as a bundle.

### S9 · Retrieval practice

[Butler (2010), four prose-learning experiments](https://pubmed.ncbi.nlm.nih.gov/20804289/) found benefits of repeated tests over restudy on one-week tests including new inference questions. [Pan & Rickard (2018), meta-analysis of 122 experiments](https://doi.org/10.1037/bul0000151) found substantial dependence on the relation between practice and test tasks, elaboration and initial performance.

**Test.** Separate delayed recall of an earlier distinction from applying it to new facts. Match retrieval opportunities across groups when testing another mechanism. Otherwise an extra diagnostic prompt could itself improve later performance. Log the actual delay and keep missing returns visible.

### S10 · Expertise reversal

[Kalyuga (2007), review of prior knowledge and instructional guidance](https://doi.org/10.1007/s10648-007-9054-3) describes instructional supports that become redundant or detrimental with increasing domain experience. The crossover depends on the task and the learner.

**Design.** Offer a short path and expandable worked reasoning, with a way back at every step. Use an optional demonstration to suggest depth. Self-reported familiarity can inform analysis. It cannot certify ability. Check whether extra steps cost experienced readers time without improving unaided reasoning.

### S11 · Epistemic cognition

[Rinehart, Chinn & Buckland (2014), AIR framework](https://scholarworks.uni.edu/facpub/5736/) distinguish the goal of inquiry, criteria for judging its success and processes capable of reaching that goal. This is a conceptual account. It supplies no universal threshold for sufficient evidence.

**Design.** Ask what the reader is trying to establish, which evidence would be adequate and how they would check it. Preserve a disagreement over the standard itself. Have reviewers grade two equally faithful reconstructions that reach opposing conclusions. A systematic preference for the author's stance would invalidate this rubric.

### S12 · Argumentation-based learning

In [Nussbaum & Schraw (2007), a four-condition experiment with 84 undergraduates](https://doi.org/10.3200/JEXE.76.1.59-92), a graphic organizer increased refutations while instruction about evaluation criteria improved integration of opposing arguments. [Kuhn & Crowell (2011)](https://pubmed.ncbi.nlm.nih.gov/21422465/) found stronger individual essays on new topics after a multiyear dialogue intervention with adolescents. A brief reconstruction exercise may have different effects.

**Test.** Ask readers to reconstruct the strongest objection, state its warrant and explain which premise would change their judgment. Compare active reconstruction with viewing the same completed argument. Use a fresh individual task graded for fidelity to both sides, evidential support and handling of uncertainty. Count rebuttals only as activity.

## Choosing objectives and interpreting outcomes

### S13 · Information gain and optimal experimental design

[Huan, Jagalur & Marzouk (2024), mathematical review](https://doi.org/10.1017/S0962492924000023) describe expected information gain as the expected reduction in uncertainty about a specified target. [Nelson et al. (2010), three information-search experiments](https://doi.org/10.1177/0956797610372637) found that expected improvement in decision accuracy better described choices in their experience-based setting. Different objectives can rank questions differently.

**Design.** Start with the [smallest separating set](../../epist/lesson.py) over authored predictions. To rank one more probe, a transparent candidate is the number of unresolved pairs of rules that give different answers. For four rules, a binary split of two versus two separates four pairs. Three versus one separates three. A rare but consequential exception may justify choosing the second probe. Show the rationale and expose any remaining ties.

**Defer probabilistic selection.** With an explicit prior over rules and a response model, compare that heuristic with `H(rule) − E_answer[H(rule | answer, probe)]` using a common starting distribution. Under deterministic answers and a uniform prior the two example splits yield 1 bit and about 0.81 bits respectively. These are illustrative calculations about four hypotheses. Unknown rules, slips and learning during the probe can invalidate that model. Stop probing when the remaining cases cannot distinguish any of the surviving rules. Report ambiguity and invite another explanation.

### S14 · Collective intelligence and distributed cognition

[Hutchins (1995), cockpit analysis](https://pages.ucsd.edu/~johnson/COGS102B/Hutchins95.pdf) describes memory distributed across people and artifacts. [Lu, Yuan & McLeod (2012), meta-analysis of 65 hidden-profile studies](https://doi.org/10.1177/1088868311417243) found that groups discussed shared information more often than information available to only one member. Broader coverage of unique evidence was associated with better decisions. Those tasks had identifiable solutions.

**Test.** Collect a private first reconstruction before exposing peer decisions. With permission, compare what unique evidence appeared, what was overlooked and whether the investigation improved. Assess each person's later reconstruction separately from what the room can reconstruct. Keep judgments and minority objections attributable and accessible without converting agreement into a reward.

### S15 · Human–AI knowledge transfer

[Bastani et al. (2025), randomized high-school mathematics field experiment](https://doi.org/10.1073/pnas.2422633122) found that both AI interfaces improved assisted practice. The general chat group scored lower than controls when access was withdrawn. A tutor with safeguards largely mitigated that harm. The [published correction](https://doi.org/10.1073/pnas.2518204122) concerns an affiliation. In another context, [Kestin et al. (2025), two-lesson undergraduate physics crossover trial](https://www.nature.com/articles/s41598-025-97652-6) found higher immediate post-test scores after a structured AI tutor than classroom active learning. These studies differ in populations, comparators and tutoring designs. Neither establishes durable transfer here.

**Design.** Record what assistance was available, what was used and what was self-reported. Preserve attempts before hints. Separate assisted completion, fresh unaided application and delayed performance. A reader who consulted help can still contribute valuable observations. Keep those attempts distinguishable when testing independence. A faster assisted solution accompanied by weaker unaided reasoning is a reason to reject the intervention.
