"""Mirror one trusted public issue's stage to the private P2P project."""

import http.client
import json
import os
import sys
import time
from itertools import pairwise
from pathlib import Path

STAGES = ("Backlog", "Ready", "In progress", "Verification", "Founder review", "Done")
LABELS = {"stage: " + name.lower(): name for name in STAGES}
# Keep the transition graph aligned with board.MOVES without opening the local tracker.
MOVES = {(None, "Backlog"), *pairwise(STAGES)}
MOVES.update((stage, "Backlog") for stage in STAGES[1:-1])
MOVES.update({("Verification", "In progress"), ("Founder review", "In progress")})

ISSUE = """
query Source($number: Int!) {
  repository(owner: "SriZan12", name: "P2P") {
    issue(number: $number) {
      id labels(first: 100) { nodes { name } pageInfo { hasNextPage } }
    }
  }
}"""

PROJECT = """
query Destination($issue: ID!) {
  user(login: "SriZan12") {
    projectV2(number: 1) {
      id public closed viewerCanUpdate
      repositories(first: 100) { nodes { nameWithOwner } pageInfo { hasNextPage } }
      field(name: "Status") {
        ... on ProjectV2SingleSelectField { id options { id name } }
      }
    }
  }
  node(id: $issue) {
    ... on Issue {
      projectItems(first: 100, includeArchived: true) {
        pageInfo { hasNextPage }
        nodes {
          id isArchived project { id }
          fieldValueByName(name: "Status") {
            ... on ProjectV2ItemFieldSingleSelectValue { optionId }
          }
        }
      }
    }
  }
}"""

ADD = """
mutation Add($project: ID!, $issue: ID!) {
  addProjectV2ItemById(input: {projectId: $project, contentId: $issue}) {
    item { id }
  }
}"""

UPDATE = """
mutation SetStatus($project: ID!, $item: ID!, $field: ID!, $option: String!) {
  updateProjectV2ItemFieldValue(input: {
    projectId: $project, itemId: $item, fieldId: $field, value: {singleSelectOptionId: $option}
  }) { projectV2Item { id } }
}"""


class Stop(Exception):
    """Only fixed, public-safe messages may be reported."""


def require(condition, message):
    if not condition:
        raise Stop(message)


def post(query, variables):
    """Use a fixed host with TLS and no redirects or command-line secrets."""
    token = os.environ["ISSUE_TOKEN" if query == ISSUE else "P2P_PROJECT_TOKEN"]
    body = json.dumps({"query": query, "variables": variables}).encode()
    headers = {"Authorization": "Bearer " + token, "Content-Type": "application/json",
               "User-Agent": "P2P-board-sync"}
    conn = http.client.HTTPSConnection("api.github.com", timeout=12)
    try:
        conn.request("POST", "/graphql", body, headers)
        response = conn.getresponse()
        return response.status, json.load(response) if response.status == 200 else None
    finally:
        conn.close()


def graphql(query, **variables):
    """Retry transient reads only. Never replay mutations."""
    for attempt in range(3):
        try:
            status, result = post(query, variables)
            if status == 200:
                require(not result.get("errors") and result.get("data"),
                        "GitHub refused the query or returned incomplete data.")
                return result["data"]
            require(status in (500, 502, 503, 504),
                    "GitHub request denied. Check permissions, expiry and rate limits.")
        except (OSError, http.client.HTTPException):
            pass
        if query not in (ISSUE, PROJECT) or attempt == 2:
            raise Stop("GitHub request interrupted. Check state before retrying.")
        time.sleep(2 ** attempt)


def nodes(connection):
    require(connection["pageInfo"]["hasNextPage"] is False, "Incomplete list. Review manually.")
    return connection["nodes"]


def target(event, lane):
    repo, issue = event["repository"], event["issue"]
    require(repo["id"] == 1514671179 and repo["full_name"] == "SriZan12/P2P"
            and repo["fork"] is False and event["sender"]["id"] == 98076207
            and "pull_request" not in issue and type(issue["number"]) is int
            and issue["number"] > 0 and issue["node_id"], "Unexpected event source.")
    require(event["action"] in ("opened", "labeled"), "Unexpected event type.")
    label = "stage: backlog" if event["action"] == "opened" else event["label"]["name"]
    require(label in LABELS and label in [entry["name"] for entry in issue["labels"]],
            "Expected a known stage event.")
    stage = LABELS[label]
    protected = stage in ("In progress", "Done")
    require(lane == ("p2p-founder" if protected else "p2p-board"),
            "Incorrect or missing environment configuration.")
    return stage


def check_source(api, issue, stage):
    current = api(ISSUE, number=issue["number"])["repository"]["issue"]
    require(current["id"] == issue["node_id"], "Issue identity changed.")
    labels = [entry["name"] for entry in nodes(current["labels"])
              if entry["name"].strip().lower().startswith("stage:")]
    require(len(labels) == 1 and LABELS.get(labels[0]) == stage,
            "Stale event or ambiguous issue stage. Check the current labels.")


def destination(api, issue):
    result = api(PROJECT, issue=issue["node_id"])
    project = result["user"]["projectV2"]
    require(project and project["public"] is False and project["closed"] is False
            and project["viewerCanUpdate"] is True
            and any(r["nameWithOwner"] == "SriZan12/P2P" for r in nodes(project["repositories"])),
            "Destination checks failed.")
    field = project["field"]
    require(field and tuple(o["name"] for o in field["options"]) == STAGES,
            "Check the Status configuration.")
    options = {o["name"]: o["id"] for o in field["options"]}
    require(project["id"] and field["id"] and all(options.values())
            and len(set(options.values())) == len(STAGES), "Invalid field identifiers.")
    matches = [item for item in nodes(result["node"]["projectItems"])
               if item["project"]["id"] == project["id"]]
    require(len(matches) <= 1 and all(i["isArchived"] is False and i["id"] for i in matches),
            "Card requires manual review.")
    item = matches[0] if matches else None
    value = item["fieldValueByName"] if item else None
    current = None
    if value is not None:
        current = next((name for name, key in options.items() if key == value["optionId"]), None)
        require(current is not None, "Unknown Status value.")
    return project["id"], field["id"], options, item["id"] if item else None, current


def synchronize(event, lane, api):
    issue, stage = event["issue"], target(event, lane)
    check_source(api, issue, stage)
    project, field, options, item, current = destination(api, issue)
    if current == stage:
        check_source(api, issue, stage)
        return
    require((current, stage) in MOVES, "Stage change requires manual review.")
    if item is None:
        check_source(api, issue, stage)
        added = api(ADD, project=project, issue=issue["node_id"])
        item = added["addProjectV2ItemById"]["item"]["id"]
        # Never set a field on an unverified or unrelated item.
        snapshot = destination(api, issue)
        require(item and snapshot[:4] == (project, field, options, item),
                "Could not verify card creation.")
        if snapshot[4] == stage:
            check_source(api, issue, stage)
            return
        require(snapshot[4] is None, "Unexpected initial Status. Review manually.")
    check_source(api, issue, stage)
    changed = api(UPDATE, project=project, item=item, field=field, option=options[stage])
    require(changed["updateProjectV2ItemFieldValue"]["projectV2Item"]["id"] == item
            and destination(api, issue) == (project, field, options, item, stage),
            "Status verification failed. Check state before retrying.")
    check_source(api, issue, stage)


def run_workflow():
    require(os.getenv("GITHUB_ACTIONS") == "true" and os.getenv("GITHUB_EVENT_NAME") == "issues"
            and os.getenv("GITHUB_REF") == "refs/heads/main"
            and os.getenv("GITHUB_TRIGGERING_ACTOR") == "SriZan12", "Unsupported invocation.")
    require(os.getenv("ISSUE_TOKEN") and os.getenv("P2P_PROJECT_TOKEN"),
            "Missing workflow configuration.")
    event = json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_text())
    synchronize(event, os.getenv("P2P_BOARD_LANE"), graphql)


def main():
    try:
        run_workflow()
    except Stop as error:
        print("::error::" + str(error))
        return 1
    except Exception:
        # Public logs must never include exception details, headers or API/event payloads.
        print("::error::Unexpected response or configuration. Review privately.")
        return 1
    print("Issue stage verified.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
