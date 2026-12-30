"""Step 3.4B. Exercise the existing decision logic on in-memory records only."""

import re
from copy import deepcopy
from dataclasses import dataclass, field
from datetime import datetime, timedelta

import board_sync as sync
from board_validate import check_metadata, complete

CREATED = "MOCK ONLY - New Backlog card verified."
NOOP = "MOCK ONLY - Existing Backlog card verified. No change."
REJECTED = "MOCK ONLY - Checks failed before any change."
UNCERTAIN = "MOCK ONLY - Change attempted. Inspect the fixture before any further action."

OWNER = "SriZan12"
OWNER_ID = 98076207
REPO = "SriZan12/P2P"
BACKLOG = "stage: backlog"
MARKER = "p2p:sync-test"
WINDOW = timedelta(minutes=15)


@dataclass(frozen=True)
class Approval:
    """Invented review evidence for one run. No real reviewer is authenticated."""
    reviewer_id: int
    run_id: str
    revision: str
    number: int
    node: str
    at: datetime
    expires: str
    approved: bool


@dataclass
class MockBoard:
    """Only synthetic dictionaries. No client, callback or endpoint for transport."""
    source: dict
    data: dict
    writes: list = field(default_factory=list)

    def add(self, issue):
        items = self.data["node"]["projectItems"]
        items["nodes"].append({
            "id": "mock-card", "isArchived": False, "content": {"id": issue},
            "project": {"id": self.data["user"]["projectV2"]["id"]},
            "fieldValueByName": None,
        })
        items["totalCount"] += 1
        return "mock-card"

    def set_status(self, option):
        item, = self.data["node"]["projectItems"]["nodes"]
        item["fieldValueByName"] = {"optionId": option}
        return item["id"]


def require(condition):
    if not condition:
        raise ValueError


def owner(user):
    require(user["login"] == OWNER and type(user["id"]) is int and user["id"] == OWNER_ID)


def check_repository(repo):
    require(repo["full_name"] == REPO and type(repo["id"]) is int and repo["id"] == 1514671179)
    require(repo["fork"] is False and repo["default_branch"] == "main")


def check_issue(issue, approval, labels):
    require("pull_request" not in issue and issue["state"] == "open")
    require(type(issue["number"]) is int and issue["number"] == approval.number)
    require(issue["node_id"] == approval.node)
    owner(issue["user"])
    require(type(labels) is list and len(labels) == 2)
    require({label["name"] for label in labels} == {MARKER, BACKLOG})


def authorize(job, event, approval, now):
    required = {
        "GITHUB_ACTIONS": "true", "GITHUB_EVENT_NAME": "issues", "GITHUB_RUN_ATTEMPT": "1",
        "GITHUB_REPOSITORY": REPO, "GITHUB_REPOSITORY_ID": "1514671179",
        "GITHUB_REF": "refs/heads/main", "GITHUB_ACTOR": OWNER, "GITHUB_ACTOR_ID": str(OWNER_ID),
        "GITHUB_TRIGGERING_ACTOR": OWNER, "GITHUB_RUN_ID": approval.run_id,
        "GITHUB_WORKFLOW_REF": REPO + "/.github/workflows/board-sync-test.yml@refs/heads/main",
        "GITHUB_SHA": approval.revision, "GITHUB_WORKFLOW_SHA": approval.revision,
        "P2P_BOARD_SYNC_TEST_ENABLED": "true", "P2P_BOARD_LANE": "p2p-founder",
        "P2P_BOARD_TEST_ISSUE_NUMBER": str(approval.number),
        "P2P_BOARD_TEST_ISSUE_NODE_ID": approval.node, "P2P_BOARD_TEST_EXPIRES_AT": approval.expires,
    }
    require(all(job[k] == v for k, v in required.items()))
    for key in ("P2P_BOARD_SYNC_ENABLED", "P2P_BOARD_VALIDATION_ENABLED"):
        require(job.get(key, "") in ("", "false"))
    require(job.get("RUNNER_DEBUG", "") == "")
    require(type(approval) is Approval and approval.approved is True)
    require(type(approval.reviewer_id) is int and approval.reviewer_id == OWNER_ID)
    require(re.fullmatch(r"[1-9][0-9]*", approval.run_id))
    require(re.fullmatch(r"[0-9a-f]{40}", approval.revision))
    require(type(approval.number) is int and approval.number > 0)
    require(re.fullmatch(r"I_[A-Za-z0-9_-]{1,120}", approval.node))
    require(re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z", approval.expires))
    expires = datetime.fromisoformat(approval.expires)
    require(approval.at <= now < expires <= approval.at + WINDOW)

    check_repository(event["repository"])
    owner(event["sender"])
    require(event["action"] == "labeled" and event["label"]["name"] == BACKLOG)
    check_issue(event["issue"], approval, event["issue"]["labels"])


class _Trial:
    """Restrict the four operations requested by sync.synchronize to one fixture."""

    def __init__(self, job, event, approval, board, clock):
        require(type(board) is MockBoard and type(board.writes) is list)
        self.job, self.event, self.approval = job, event, approval
        self.board, self.clock = board, clock
        self.pinned = None
        self.initial_item = None
        self.created = None
        self.attempted = set()

    def source(self):
        authorize(self.job, self.event, self.approval, self.clock())
        source = deepcopy(self.board.source)
        require("errors" not in source)
        check_repository(source["repository"])
        check_issue(source, self.approval, complete(source["labels"]))
        return {"repository": {"issue": {"id": source["node_id"], "labels": source["labels"]}}}

    def project(self):
        data = deepcopy(self.board.data)
        require("errors" not in data and check_metadata(data) is True)
        node = data["node"]
        require(node["id"] == self.approval.node)
        project = data["user"]["projectV2"]
        status = project["field"]
        identity = (project["id"], status["id"], tuple(o["id"] for o in status["options"]))
        items = complete(node["projectItems"])
        require(len(items) <= 1)
        item_id = items[0]["id"] if items else None
        if self.pinned is None:
            self.pinned, self.initial_item = identity, item_id
        require(identity == self.pinned and item_id == (self.created or self.initial_item))
        if items:
            item, = items
            require(item["project"]["id"] == project["id"] and item["isArchived"] is False)
            require(item["content"]["id"] == self.approval.node)
            require(type(item["id"]) is str and item["id"].strip())
            value = item["fieldValueByName"]
            if value is None:
                require(self.created == item["id"] and sync.UPDATE not in self.attempted)
            else:
                require(value["optionId"] == identity[2][0])
        return data

    def __call__(self, query, **variables):
        if query == sync.ISSUE:
            require(variables == {"number": self.approval.number} and type(variables["number"]) is int)
            return self.source()
        if query == sync.PROJECT:
            require(variables == {"issue": self.approval.node})
            return self.project()

        # Re-read the destination and source immediately before each simulated change.
        require(query in (sync.ADD, sync.UPDATE) and query not in self.attempted)
        require(self.pinned is not None)
        self.source()
        project, field_id, options, item, current = sync.destination(self, self.event["issue"])
        require(current is None)
        if query == sync.ADD:
            # A timeout consumes the fixture's add budget even if no card appears.
            require(not self.attempted and not self.board.writes and item is None)
            require(variables == {"project": project, "issue": self.approval.node})
            action = "add"
        else:
            require(self.attempted == {sync.ADD} and item and item == self.created)
            require(variables == {"project": project, "item": item, "field": field_id,
                                  "option": options["Backlog"]})
            action = "status"

        self.attempted.add(query)
        self.board.writes.append((action, variables))
        if query == sync.ADD:
            self.created = self.board.add(self.approval.node)
            require(type(self.created) is str and self.created.strip())
            return {"addProjectV2ItemById": {"item": {"id": self.created}}}
        changed = self.board.set_status(options["Backlog"])
        return {"updateProjectV2ItemFieldValue": {"projectV2Item": {"id": changed}}}

    def run(self):
        authorize(self.job, self.event, self.approval, self.clock())
        # Founder approval is an extra prerequisite. Backlog keeps its normal routing.
        sync.synchronize(self.event, "p2p-board", self)
        self.source()
        _, _, _, item, status = sync.destination(self, self.event["issue"])
        require(item and status == "Backlog")
        if self.attempted:
            # A different writer could have filled Status during the add.
            require(item == self.created and self.attempted == {sync.ADD, sync.UPDATE})
            return CREATED
        return NOOP


def simulate(job, event, approval, board, clock):
    """Return only fixed messages, including for malformed data and partial changes."""
    trial = None
    try:
        trial = _Trial(job, event, approval, board, clock)
        return trial.run()
    except Exception:
        return UNCERTAIN if trial and trial.attempted else REJECTED


if __name__ == "__main__":
    raise SystemExit("Simulation only. Use the offline test suite.")
