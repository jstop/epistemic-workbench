# Reviewing a practice attempt offline

Practice belongs to the reader. Export and share a copy only by choice. Keep the original, the private pack and all reports outside public repositories and served directories. The pack contains private grading material. Never send it to the browser or include it in the participant download.

## Check and prepare

Use the complete JSON download and independently save the full receipt displayed for **that download**. Further challenges change the receipt. From the Workbench checkout, choose an existing private directory and set the input paths. Paste the saved receipt at the `read` step.

```sh
source ~/python/global/bin/activate
umask 077
private="$HOME/private-reader"
record="$private/attempt.json"
pack="$private/practice.json"
out=$(mktemp -d "$private/review.XXXXXX")
read -r receipt
python -m epist.practice_review "$record" --head "$receipt" --pack "$pack" --blind > "$out/blind.json"
```

Proceed only after a successful exit. The verifier hashes the exact UTF-8 messages, checks links, mode-specific phase order, elapsed times and answer shape, compares the final digest with the receipt and checks the edition against the sealed private pack. This can detect a changed or shortened record against a trusted receipt. A reader could generate another chain from scratch. There is no signature, independent clock, identity proof or verification of outside assistance.

In the descriptive report, `after_walkthrough` identifies a guided reading opened directly from the introductory example. False identifies a direct practice start. Null means the older record lacks the flag. This describes navigation. It cannot rule out prior exposure or prove learning. Timing starts on entry to practice and excludes the example. This field stays out of blind review.

## Review without seeing the condition

Give an independent reviewer only `blind.json`. It contains the receipt for matching, the prompt, private rubric, submitted response and reason, skip indicator and a blank `review` object. Skipped text is suppressed. Free text can reveal the reader's stance, identity or mode. Inspect for accidental disclosures before sharing and record any loss of blinding privately. Withhold the summary until grades are locked.

The reviewer saves a copy as `grades.json`, changing **only** values inside `review`. Use integer 1 for demonstrated, 0 for failed and `null` for unassessed or inapplicable. Leave every axis null for a skip. Assess only what the question and rubric elicited.

| Axis | What would warrant credit? |
|---|---|
| `reconstruction` | Accurately explains the relevant positions and their reasoning. |
| `assumptions` | Identifies a condition the inference relies on and its limits. |
| `evidence` | Identifies relevant support or explains a material evidence gap. |
| `counterexample` | Describes a case that tests or defeats the proposed explanation. |
| `application` | Applies or defensibly revises the reasoning for the unfamiliar situation. |

A sound refutation can earn full credit on each applicable axis. Agreement earns no credit by itself. Preserve the reviewer's rationale, rubric disputes and any later adjudication in separate private notes. Keep the original review intact.

## Join and interpret

```sh
python -m epist.practice_review "$record" --head "$receipt" --pack "$pack" --grades "$out/grades.json" > "$out/report.json"
```

Omit both `--blind` and `--grades` for an ungraded summary. Each report describes one export. It includes per-axis marks, mode, reported help, confidence, skip status and a count of subsequent challenges. `elapsed_ms` runs from start to answer or skip. `transfer_ms` runs from the transfer prompt to that same event. These are browser-reported intervals. A skip supplies no successful completion time. Challenge counts say nothing about challenge quality.

Keep assisted attempts separate from those with no reported help. Neither demonstrates durable learning. Practice exports are voluntary and omit people who did not export. Do not pool them with [assigned study sessions](../../KNOWLEDGE_TRANSFER.md), infer attrition from them or report simulations as human findings.
