# Prompt2Page · Development Workflow v1.0

Prompt2Page aims to help TU BCA and BSc CSIT students prepare evidence-backed major project reports. Try the [Week 1 draft review](DAY7.md) or learn how to [select a CSV run](DAY6.md) or [enter a log manually](DAY4.md). The [local model](DAY3.md) can suggest wording for Results. This repository also contains the engineering workflow, eight on-demand Codex roles and thirteen project skills.

[Operating guide](workflow/README.md) · [Skill directory](AGENTS.md) · [Milestones](https://github.com/SriZan12/P2P/milestones) · [CI runs](https://github.com/SriZan12/P2P/actions/workflows/workflow-checks.yml)

## Start a planning session

Open the repository root in a compatible, trusted Codex session. Try this request.

> Use p2p_planning and $p2p-plan to draft one outcome for the first milestone. Include a positive case, a counterexample and a regression. Stay read-only.

Use the [task form](https://github.com/SriZan12/P2P/issues/new?template=p2p-task.yml) for public tasks. Keep private records and student data off GitHub. A planning session does not start the prototype clock or authorize implementation.

## Verify the workflow

Run from the repository root with Python 3.11 or later and PyYAML 6.0.3 installed in an isolated environment.

```sh
python3 workflow/check.py
python3 -B -m unittest discover -s workflow -p 'test_*.py' -v
python3 workflow/board.py list
```

These checks validate workflow configuration and synthetic examples. They do not run a model, grade real reports or deploy the application.

The Jupyter notebook and GitHub Actions troubleshooting skills are adapted from [openai/skills](https://github.com/openai/skills/tree/49f948faa9258a0c61caceaf225e179651397431/skills/.curated). Their licenses and modification notices are included in their skill directories.
