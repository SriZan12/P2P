"""One fixed, read-only GitHub Projects query. No synchronization code or inputs."""

import http.client
import json
import os
import sys

OWNER = "SriZan12"
REPOSITORY = "SriZan12/P2P"
STAGES = ("Backlog", "Ready", "In progress", "Verification", "Founder review", "Done")
MAX_BYTES = 256 * 1024

QUERY = """
query BoardValidation {
  viewer { login databaseId }
  user(login: "SriZan12") {
    login databaseId
    projectV2(number: 1) {
      id number public closed viewerCanUpdate
      repositories(first: 100) {
        totalCount pageInfo { hasNextPage }
        nodes { databaseId nameWithOwner }
      }
      field(name: "Status") {
        __typename
        ... on ProjectV2SingleSelectField { id name options { id name } }
      }
      views(first: 100) {
        totalCount pageInfo { hasNextPage }
        nodes {
          name layout
          verticalGroupByFields(first: 2) {
            totalCount pageInfo { hasNextPage }
            nodes { ... on ProjectV2SingleSelectField { id } }
          }
        }
      }
    }
  }
}"""


def require(condition):
    if not condition:
        raise ValueError


def check_job(env):
    # Recheck the supplied job context after the environment approval wait.
    required = {
        "GITHUB_ACTIONS": "true", "GITHUB_EVENT_NAME": "workflow_dispatch",
        "GITHUB_REPOSITORY": REPOSITORY, "GITHUB_REPOSITORY_ID": "1514671179",
        "GITHUB_REF": "refs/heads/main", "GITHUB_RUN_ATTEMPT": "1",
        "GITHUB_ACTOR": OWNER, "GITHUB_ACTOR_ID": "98076207",
        "GITHUB_TRIGGERING_ACTOR": OWNER, "P2P_BOARD_VALIDATION_ENABLED": "true",
        "GITHUB_WORKFLOW_REF": REPOSITORY + "/.github/workflows/board-validate.yml@refs/heads/main",
    }
    require(all(env.get(key) == value for key, value in required.items()))
    revision = env["GITHUB_SHA"]
    require(len(revision) == 40 and all(c in "0123456789abcdef" for c in revision)
            and revision == env["GITHUB_WORKFLOW_SHA"])
    require(not env.get("RUNNER_DEBUG") and env["P2P_BOARD_SYNC_ENABLED"] in ("", "false"))
    require(env["EXPECTED_LANE"] in ("p2p-board", "p2p-founder"))
    require(env["P2P_BOARD_LANE"] == env["EXPECTED_LANE"])


def unique_object(pairs):
    result = dict(pairs)
    require(len(result) == len(pairs))
    return result


def invalid_constant(_):
    # The Python decoder otherwise accepts NaN and infinities outside the JSON standard.
    raise ValueError


def read_metadata(token):
    require(isinstance(token, str) and token and all(33 <= ord(c) <= 126 for c in token))
    # GraphQL uses POST even for queries. No redirects, retries, or caller-supplied URLs.
    body = json.dumps({"query": QUERY}).encode()
    headers = {"User-Agent": "P2P-board-validation", "Content-Type": "application/json",
               "Authorization": "Bearer " + token}
    connection = http.client.HTTPSConnection("api.github.com", timeout=15)
    try:
        connection.request("POST", "/graphql", body, headers)
        response = connection.getresponse()
        require(response.status == 200)
        size = response.getheader("Content-Length")
        raw = response.read(MAX_BYTES + 1)
        require(len(raw) <= MAX_BYTES and size in (None, str(len(raw))))
        result = json.loads(raw.decode("utf-8"), object_pairs_hook=unique_object,
                            parse_constant=invalid_constant)
        require(isinstance(result, dict) and "errors" not in result)
        return result["data"]
    finally:
        connection.close()


def complete(connection):
    nodes = connection["nodes"]
    require(isinstance(nodes, list) and all(isinstance(item, dict) for item in nodes))
    require(connection["pageInfo"]["hasNextPage"] is False)
    require(type(connection["totalCount"]) is int and connection["totalCount"] == len(nodes))
    return nodes


def check_metadata(data):
    for identity in (data["viewer"], data["user"]):
        require(identity["login"] == OWNER and type(identity["databaseId"]) is int
                and identity["databaseId"] == 98076207)
    project = data["user"]["projectV2"]
    require(isinstance(project["id"], str) and project["id"].strip())
    require(type(project["number"]) is int and project["number"] == 1)
    require(project["public"] is False and project["closed"] is False)
    repositories = complete(project["repositories"])
    require(all(type(r["databaseId"]) is int and isinstance(r["nameWithOwner"], str)
                for r in repositories))
    linked = [r for r in repositories
              if r["nameWithOwner"] == REPOSITORY or r["databaseId"] == 1514671179]
    require(len(linked) == 1 and linked[0]["nameWithOwner"] == REPOSITORY
            and linked[0]["databaseId"] == 1514671179)

    field = project["field"]
    require(field["__typename"] == "ProjectV2SingleSelectField" and field["name"] == "Status")
    require(isinstance(field["id"], str) and field["id"].strip())
    options = field["options"]
    require(isinstance(options, list) and tuple(o["name"] for o in options) == STAGES)
    require(all(isinstance(o["id"], str) and o["id"].strip() for o in options))
    require(len({o["id"] for o in options}) == len(STAGES))

    all_views = complete(project["views"])
    require(all(isinstance(v["name"], str) and v["name"].strip() for v in all_views))
    views = [v for v in all_views if v["name"] == "P2P workflow"]
    require(len(views) == 1 and views[0]["layout"] == "BOARD_LAYOUT")
    groups = complete(views[0]["verticalGroupByFields"])
    require(len(groups) == 1 and groups[0]["id"] == field["id"])
    return project["viewerCanUpdate"] is True


def main(env):
    # Never interpolate credentials, event fields, API responses or exception messages.
    failure = "Dispatch or environment checks failed."
    try:
        check_job(env)
        failure = "Project metadata unavailable. Review access privately."
        data = read_metadata(env["P2P_PROJECT_TOKEN"])
        failure = "Required metadata failed validation."
        reported = check_metadata(data)
        failure = "Metadata matched. GitHub did not confirm update permission."
        require(reported)
    except Exception:
        print("::error::" + failure)
        return 1
    print("PASS - Job context and lane match. Viewer, private open project, repository link, "
          "six ordered statuses and board grouping verified. GitHub reports viewerCanUpdate=true.")
    print("UNVERIFIED - Actual writes, secret origin, scope and expiry, reviewer enforcement, "
          "and synchronization behavior.")
    return 0


if __name__ == "__main__":
    sys.exit(main(os.environ))
