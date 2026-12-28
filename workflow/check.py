"""Validate P2P workflow files offline. Requires Python 3.11+ and PyYAML."""

import re
import tomllib
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
ROLES = {"p2p_planning", "p2p_architecture", "p2p_development", "p2p_ml",
         "p2p_data", "p2p_verification", "p2p_review", "p2p_memory"}
READ_ONLY = {"p2p_planning", "p2p_architecture", "p2p_review"}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def check(root=ROOT):
    config = root / ".codex"
    agents = tomllib.loads((config / "config.toml").read_text())["agents"]
    guide = (root / "AGENTS.md").read_text()
    require(agents.get("enabled") is True and agents.get("max_depth") == 1
            and agents.get("max_concurrent_threads_per_session") == 2, "Agent limits changed")
    require({k for k, v in agents.items() if isinstance(v, dict)} == ROLES, "Role registry drift")
    require({f.stem for f in (config / "agents").rglob("*.toml")} == ROLES, "Role file drift")
    skills = {p.parent.name: p for p in (root / ".agents/skills").glob("*/SKILL.md")}
    require(len(skills) == 13, "Expected the 13 approved skills")
    linked = set()
    for name in sorted(ROLES):
        filename = agents[name]["config_file"]
        require(filename == f"agents/{name}.toml", f"Unexpected role file for {name}")
        role = tomllib.loads((config / filename).read_text())
        require(role["name"] == name and name in guide and role["description"].strip(), name)
        require(role.get("sandbox_mode") == ("read-only" if name in READ_ONLY else None),
                f"Unexpected role permission in {name}")
        bindings = set(re.findall(r'\$([a-z][a-z0-9-]*)', role["developer_instructions"]))
        require(bindings and bindings <= skills.keys(), f"Check skill bindings for {name}")
        linked.update(bindings)
        print(name, ", ".join(sorted(bindings)))
    require(linked == skills.keys(), f"Unassigned skills: {sorted(skills.keys()-linked)}")
    for name, file in skills.items():
        head, fields, body = file.read_text().split("---", 2)
        meta = yaml.safe_load(fields)
        require(not head and meta["name"] == name and meta["description"].strip()
                and body.strip() and str(file.relative_to(root)) in guide, f"Bad skill {name}")
        ui = yaml.safe_load((file.parent / "agents/openai.yaml").read_text())["interface"]
        require("$"+name in ui["default_prompt"] and ui["display_name"], f"Bad skill UI {name}")
        for link in re.findall(r'\]\(([^)]+)\)', body):
            if "://" not in link:
                require((file.parent / link).is_file(), f"Missing skill reference {link}")
    issue = yaml.safe_load((root / ".github/ISSUE_TEMPLATE/p2p-task.yml").read_text())
    owners = next(item["attributes"]["options"] for item in issue["body"] if item.get("id") == "owner")
    require(set(owners) == ROLES and issue["labels"] == ["stage: backlog"], "Issue form drift")
    require((root / ".github/pull_request_template.md").is_file(), "Missing PR checklist")
    require((root / "workflow/README.md").is_file(), "Missing operating guide")
    print(f"OK: {len(ROLES)} roles, {len(skills)} skills, issue and review templates")


if __name__ == "__main__":
    check()
