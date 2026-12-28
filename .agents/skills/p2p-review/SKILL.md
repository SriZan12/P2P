---
name: p2p-review
description: Review a P2P change, proposed merge or release candidate against the user outcome and evidence. Use for read-only independent review, regression triage and concise founder handoffs.
---

# Review from the acceptance criteria

Start with the original request, expected behavior and current diff. Inspect newly created files as well as tracked changes. Read the builder's assessment only after identifying what evidence would convince you. If you authored the change, label this a self-review. Never claim independence based on role wording alone.

Check the applicable questions.

- Does a normal student complete the journey, and can they recover after skipping evidence or correcting a fact?
- Could a mock, stale project, placeholder bibliography, sample rule or prewritten chapter be mistaken for a real result?
- Do the tests cover both new behavior and existing behavior? Do any assertions simply repeat the implementation?
- For report or model changes, inspect actual claims with their evidence and both exports. Check that running code, plausible prose and supported facts are evaluated separately.
- For public use, check consent, isolation, retention, capacity and rollback. Separate demonstrated behavior from hosting or hardware projections.

Report findings in severity order. Give each an input, expected behavior, actual result, impact, file or page location and smallest useful correction. Distinguish confirmed failures from questions. An invented result or citation, false institutional approval, private-data disclosure or broken critical path blocks the affected release even if averages look good.

Finish with one recommendation, checks run and skipped, relevant before/after evidence and any decision needed. Suggest a regression case for recurring failures. Propose durable project instructions only when a rule will help future work. A review alone does not authorize changes, comments on a PR, merging or deployment.
