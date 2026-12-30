# Operating guide · v1.0

The founder chooses outcomes and accepts demonstrations. Codex coordinates one primary change at a time. No background worker, timer, automatic merge, data upload, training job or deployment starts from this configuration.

## 1. Start with the right scope

Open the repository root in Codex. The [role registry](../.codex/config.toml) uses relative paths. Each [role file](../.codex/agents/) names its relevant skills with a dollar sign. The [skill index](../AGENTS.md) links to the instructions and local helpers. The project inherits the host model and permissions. Only trust a checkout you have inspected.

When the client provides custom agents, explicitly request a role by name. The coordinator can use two concurrent threads for independent work, with one primary task and no nested delegation. Keep coupled edits sequential. If a client lacks named roles, read the same role file and its skills in the current session. Use a fresh session for independent review. Call a review by the author a self-review. Check actual host permissions before assuming sandbox isolation.

| Role | Input | Handoff |
| --- | --- | --- |
| `p2p_planning` | Founder outcome, existing decisions | Issue draft, scope, estimate, examples and dependencies |
| `p2p_architecture` | Draft and current interfaces | Contracts, affected components, risk and rollback |
| `p2p_verification` | Original requirement, before and after evidence | Acceptance cases first, then results, skipped checks and blockers |
| `p2p_development` | Authorized application change | Small diff, reproducible demonstration and test results |
| `p2p_ml` | Model comparison and allowed inputs | Baseline, measurements, limitations and recommendation |
| `p2p_data` | Cleared sources and applicable edition | Evidence locators, split audit and unresolved conflicts |
| `p2p_review` | Original criteria, current revision and proof | Reproducible findings and accept, repair or hold recommendation |
| `p2p_memory` | Founder decision and verified results | Decision record, regression lesson and next owner |

Pass the task ID, stage, expected output, authorized inputs and files, exclusions, baseline, checks and open decision to each role. Keep answer keys out of builder context. Keep academic sources distinct from instructions. No role approves its own release.

## 2. Track a task

Use one record per outcome. Public work uses a GitHub issue, its milestone and exactly one stage label. Use the additional **blocked** label with a reason when needed. For nonpublic work use the local board instead. Neither tracker automatically synchronizes or changes the other.

The [proposed GitHub board mirror](board-sync.md) is disabled pending review. It covers public issue stages only. The local tracker stays separate.

| Stage | Evidence to enter | Next owner |
| --- | --- | --- |
| [Backlog](https://github.com/SriZan12/P2P/labels/stage%3A%20backlog) | A bounded outcome or a reason to replan | Planning |
| [Ready](https://github.com/SriZan12/P2P/labels/stage%3A%20ready) | Scope, positive case, counterexample and existing behavior to preserve | Founder |
| [In progress](https://github.com/SriZan12/P2P/labels/stage%3A%20in%20progress) | Authorization reference and primary owner, or a defect to repair | Development, ML or Data |
| [Verification](https://github.com/SriZan12/P2P/labels/stage%3A%20verification) | Revision and artifact references | Verification, then Review |
| [Founder review](https://github.com/SriZan12/P2P/labels/stage%3A%20founder%20review) | Passing applicable checks, review disposition and rollback | Founder |
| [Done](https://github.com/SriZan12/P2P/labels/stage%3A%20done) | Founder acceptance, integration reference and lesson | Knowledge Management |

After authorization, preserve existing edits and use a short-lived branch per change. Use separate worktrees only for independent tasks. Open the PR with the original acceptance examples. Return failed checks or rejected work to In progress with the defect and owner. Recheck against the same criteria. After two failed repairs, diagnose, record the reason and return to Backlog for replanning. Obtain the founder's decision before merging. Record the actual integrated revision before closing.

### Local board commands

The board uses Python's standard library. It stores history in Git-ignored `workflow/local/board.sqlite3` after the first write. This folder is local, unencrypted and excluded from a clone. Use redacted references and synthetic descriptions. Never store student content or secrets there.

```sh
python3 workflow/board.py list
python3 workflow/board.py move P2P-1 backlog "title=First milestone planning"
python3 workflow/board.py move P2P-1 ready "scope=Plan only" "positive=Evidence included" "negative=Gap reported" "regression=Preserve supplied units"
python3 workflow/board.py history P2P-1
```

Those are examples, not an instruction to start a task. To record later transitions, use `move ID "stage" key=value ...` with the fields below. Quote arguments containing spaces.

| Transition | Required keys |
| --- | --- |
| Ready → In progress | `authorization`, `owner` (p2p_development, p2p_ml or p2p_data) |
| In progress → Verification | `revision`, `artifacts` |
| Verification → Founder review | `checks`, `review`, `rollback` |
| Verification or Founder review → In progress | `repair` |
| Founder review → Done | `acceptance`, `integration`, `lesson` |
| Any unfinished stage after Backlog → Backlog | `reason` |

The helper checks sequence, required fields and the repair budget. It cannot authenticate a founder decision or judge the contents of the evidence. GitHub labels and PR checkboxes are process controls applied by the coordinator and founder.

## 3. Verify software and reports separately

[CI](../.github/workflows/workflow-checks.yml) checks configuration and synthetic fixtures on pull requests and main pushes. Run the [same checks locally](../README.md#verify-the-workflow). No model calls, student data or deployment secrets are needed. A change to the application will need its own real build, browser and test jobs when those exist. Empty suites, mocked responses and unverified claims must be reported explicitly.

For report changes, retain separate measurements for both programs. Use the same versioned examples for comparable runs. Check whether the relevant evidence was retrieved before blaming generation. Compare the approved content with both exported files. The initial targets are 90% supported factual claims, 95% coverage of applicable evidence-backed items, 95% formatting compliance, 90% retrieval success in the top five and successful exports on every final case. Report denominators, missing inputs, individual failures, correction time and uncertainty. A fabricated result, false approval, invented citation, private disclosure or broken critical path blocks the affected release.

Use private project families for blind evaluation only when permitted. Training, shared retrieval, cloud processing, spending and public launch each need appropriate authorization.

## 4. Run the 60-day schedule

Day 1 begins with explicit prototype authorization. Plan for 240 productive hours plus a contingency allowance. Each milestone ends with a demonstration and a decision to proceed, narrow scope or repair.

| Days | Deliverable to inspect |
| --- | --- |
| 1–7 | One local open-weight model, missing fact, approved outline, evidenced section, DOCX and PDF |
| 8–18 | Separate verified program requirements, cleared data, retrieval checks and baseline model comparison |
| 19–34 | First drafts for supported programs with algorithms, diagrams, tests and citations |
| 35–46 | Editable documents, layout and factual checks, measured improvements. Tune only if justified |
| 47–54 | Controlled staging with synthetic projects, isolation, deletion, recovery, load and cost assessment |
| 55–60 | Freeze the candidate, assess unseen projects and report actual limitations and review time |

Suggested five-hour session: 15 minutes to prioritize, 30 to plan, 150 for authorized work, 45 for verification, 40 for founder review and 20 for the handoff. Each week compare rework, review effort and failures before adding parallel work.

## 5. Preserve decisions

Use the [record templates](records.md) in the issue, PR or authorized private log. Capture the last verified revision before ending a session. The next session starts by checking that revision and the current task. Propose permanent instruction changes with a reason. Keep product data out of the workflow record.
