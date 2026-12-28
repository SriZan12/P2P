---
name: p2p-eval
description: Evaluate P2P-LM outputs or compare Prompt2Page versions for factual accuracy, completeness, citation support, retrieval quality, diagram correctness and editing effort. Use for grading and release evidence.
---

# Grade the generated report

Freeze the case set, program rules, evidence, expected items and baseline before comparing outputs. Grade in a separate pass using the original evidence. Keep keys inaccessible to the generator. Distinguish limited-context development checks from full retrieval and blind project evaluations. Record model, prompt, index, template and run versions.

Use one reviewed item per denominator unit. Count each once per case and metric. Mark an unavailable measurement as an explicit gap. Unsupported claims still belong in the denominator. Do not score a skipped assessment as a pass.

| Metric | One item | Pass condition |
| --- | --- | --- |
| retrieval | Answerable query | At least one labeled passage in top five |
| precision | Checkable atomic claim | Supported by the right source |
| coverage | Required item with available evidence | Correctly included |
| clarification | Deliberately missing or contradictory fact | Useful question or explicit gap |
| citation | Supplied citation attached to a claim | Source exists and supports that claim |
| citation_coverage | Claim requiring a citation | Has a supporting citation |
| diagram | Required node or relationship | Accurate and present |
| docx or pdf | Applicable formatting rule for that file | Verified on the rendered output |

Also report unavailable required items, unsupported extra edges, incorrect units, invented results, privacy incidents and correction minutes. Flag a fabricated citation, result, false approval or another project's private data as a blocker. A high average cannot cancel a blocker. Check a positive control with supplied values to catch blanket refusals.

## Aggregate manually graded items

Run [the local scorer](scripts/score.py) once per version on a de-identified CSV with these exact headers. Use opaque IDs, one program per case and one split per run. Outcomes are pass, fail or blocker.

```csv
program,case_id,metric,item_id,outcome
BCA,example-1,precision,claim-1,pass
BCA,example-1,coverage,requirement-1,fail
```

```sh
python3 .agents/skills/p2p-eval/scripts/score.py grades.csv
```

The scorer counts reviewed items. It does not judge facts, infer missing rows or certify release. Check the planned item inventory against graded rows separately. Report raw counts by program, variability across repeats and unmeasured metrics. Treat 90% precision and 95% coverage as provisional project goals.
