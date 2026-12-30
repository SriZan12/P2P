"""Synthetic board metadata only. The transport and job environment are fixtures."""

import contextlib
import io
import json
import unittest
from pathlib import Path
from unittest.mock import patch

import yaml

import board_validate as validator

WORKFLOWS = Path(__file__).resolve().parents[1] / ".github" / "workflows"
LANES = ("p2p-board", "p2p-founder")
COLUMNS = ("Backlog", "Ready", "In progress", "Verification", "Founder review", "Done")
MARKER = "SYNTHETIC_DO_NOT_LOG"


def job(lane):
    return {
        "GITHUB_ACTIONS": "true", "GITHUB_EVENT_NAME": "workflow_dispatch",
        "GITHUB_REPOSITORY": "SriZan12/P2P", "GITHUB_REPOSITORY_ID": "1514671179",
        "GITHUB_REF": "refs/heads/main", "GITHUB_ACTOR_ID": "98076207",
        "GITHUB_WORKFLOW_REF": "SriZan12/P2P/.github/workflows/board-validate.yml@refs/heads/main",
        "GITHUB_SHA": "a" * 40, "GITHUB_WORKFLOW_SHA": "a" * 40,
        "GITHUB_ACTOR": "SriZan12", "GITHUB_TRIGGERING_ACTOR": "SriZan12",
        "GITHUB_RUN_ATTEMPT": "1", "P2P_BOARD_VALIDATION_ENABLED": "true",
        "P2P_BOARD_SYNC_ENABLED": "", "EXPECTED_LANE": lane,
        "P2P_BOARD_LANE": lane, "P2P_PROJECT_TOKEN": MARKER,
    }


def page(*nodes):
    return {"totalCount": len(nodes), "pageInfo": {"hasNextPage": False}, "nodes": list(nodes)}


def response():
    owner = {"login": "SriZan12", "databaseId": 98076207}
    project = {
        "id": "project", "number": 1, "public": False, "closed": False, "viewerCanUpdate": True,
        "repositories": page({"databaseId": 1514671179, "nameWithOwner": "SriZan12/P2P"}),
        "field": {"__typename": "ProjectV2SingleSelectField", "id": "field", "name": "Status",
                  "options": [{"id": f"option{i}", "name": name} for i, name in enumerate(COLUMNS)]},
        "views": page({"name": "P2P workflow", "layout": "BOARD_LAYOUT",
                       "verticalGroupByFields": page({"id": "field"})}),
    }
    return {"data": {"viewer": owner, "user": {**owner, "projectV2": project}}}


class Validation(unittest.TestCase):
    def setUp(self):
        self.job = job("p2p-board")
        self.payload = response()
        self.project = self.payload["data"]["user"]["projectV2"]
        mock = patch("http.client.HTTPSConnection", autospec=True)
        self.addCleanup(mock.stop)
        self.https = mock.start()
        self.connection = self.https.return_value
        self.result = self.connection.getresponse.return_value
        self.result.status = 200
        self.result.getheader.return_value = None

    def invoke(self, expected=1, body=None):
        self.result.read.return_value = json.dumps(self.payload).encode() if body is None else body
        output = io.StringIO()
        with contextlib.redirect_stdout(output), contextlib.redirect_stderr(output):
            code = validator.main(self.job)
        text = output.getvalue()
        self.assertNotIn(MARKER, text)
        self.assertNotIn("Traceback", text)
        self.assertEqual(code, expected)
        if expected:
            self.assertIn("::error::", text)
            self.assertNotIn("PASS", text)
        return text

    def test_each_lane_sends_one_fixed_query_and_limits_claims(self):
        for lane in LANES:
            with self.subTest(lane=lane):
                self.https.reset_mock()
                self.job = job(lane)
                text = self.invoke(expected=0)
                self.assertIn("PASS", text)
                self.assertIn("viewerCanUpdate", text)
                self.assertIn("UNVERIFIED", text)
                self.https.assert_called_once_with("api.github.com", timeout=15)
                self.connection.request.assert_called_once()
                method, path, body, headers = self.connection.request.call_args.args
                self.assertEqual((method, path), ("POST", "/graphql"))
                self.assertEqual(json.loads(body), {"query": validator.QUERY})
                self.assertNotIn(MARKER.encode(), body)
                self.assertEqual(headers["Authorization"], "Bearer " + MARKER)
                self.connection.close.assert_called_once()

    def test_missing_job_inputs_stop_before_transport(self):
        for key in job("p2p-board"):
            with self.subTest(key=key):
                self.job = job("p2p-board")
                del self.job[key]
                self.invoke()
        self.https.assert_not_called()

    def test_reject_wrong_context_or_opt_in_before_transport(self):
        for key, value in [
            ("GITHUB_ACTIONS", "false"), ("GITHUB_EVENT_NAME", "pull_request"),
            ("GITHUB_REPOSITORY", "other/P2P"), ("GITHUB_REPOSITORY_ID", "1"),
            ("GITHUB_REF", "refs/heads/other"), ("GITHUB_ACTOR", "other"),
            ("GITHUB_ACTOR_ID", "1"), ("GITHUB_TRIGGERING_ACTOR", "other"),
            ("GITHUB_WORKFLOW_SHA", "b" * 40), ("GITHUB_RUN_ATTEMPT", "2"),
            ("GITHUB_WORKFLOW_REF", "other.yml"), ("RUNNER_DEBUG", "1"),
            ("P2P_BOARD_VALIDATION_ENABLED", "false"), ("P2P_BOARD_VALIDATION_ENABLED", ""),
            ("P2P_BOARD_SYNC_ENABLED", "true"), ("P2P_BOARD_SYNC_ENABLED", "unknown"),
            ("P2P_BOARD_LANE", "p2p-founder"), ("P2P_BOARD_LANE", ""),
            ("P2P_PROJECT_TOKEN", ""), ("P2P_PROJECT_TOKEN", MARKER + "\r\n"),
        ]:
            with self.subTest(key=key):
                self.job = {**job("p2p-board"), key: value}
                self.invoke()
        self.job = job("untrusted")
        self.invoke()
        self.https.assert_not_called()

    def test_no_redirect_or_retry_and_no_error_body_output(self):
        for status in (301, 307, 401, 403, 404, 429, 500, 503):
            with self.subTest(status=status):
                self.https.reset_mock()
                self.result.status = status
                self.invoke(body=MARKER.encode())
                self.connection.request.assert_called_once()
                self.connection.close.assert_called_once()
                self.result.read.assert_not_called()

    def test_transport_errors_are_sanitized(self):
        for error in (TimeoutError(MARKER), OSError(MARKER), ValueError(MARKER)):
            self.result.read.side_effect = error
            self.invoke()
        self.assertEqual(self.connection.close.call_count, 3)

    def test_reject_partial_malformed_oversized_and_duplicate_json(self):
        partial = {**response(), "errors": [{"message": MARKER}]}
        good = json.dumps(response()).encode()
        for body in (json.dumps(partial).encode(), b'{"data":null}', b'{}', b'[]',
                     b'\xff', MARKER.encode(), b'{"data":null,' + good[1:],
                     b'{"extra":NaN,' + good[1:], good + b' ' * validator.MAX_BYTES):
            self.invoke(body=body)
        self.result.read.assert_called_with(validator.MAX_BYTES + 1)

    def test_declared_length_must_match_even_with_valid_json(self):
        body = json.dumps(response()).encode()
        self.result.getheader.return_value = str(len(body) + 1)
        self.invoke(body=body)
        self.result.getheader.return_value = str(len(body))
        self.invoke(expected=0, body=body)
        self.result.getheader.assert_called_with("Content-Length")

    def test_reject_wrong_viewer_owner_project_and_visibility(self):
        for who in ("viewer", "user"):
            for field, value in (("login", MARKER), ("databaseId", 1)):
                payload = response()
                payload["data"][who][field] = value
                self.invoke(body=json.dumps(payload).encode())
        for name, value in (("id", ""), ("number", 2), ("number", True), ("closed", True),
                            ("public", True), ("public", 0), ("public", None)):
            with self.subTest(name=name):
                self.project[name] = value
                self.invoke()
                self.project[name] = response()["data"]["user"]["projectV2"][name]

    def test_false_or_uncertain_permission_is_not_success(self):
        for value in (False, None, "true", 1):
            self.project["viewerCanUpdate"] = value
            self.assertIn("did not confirm update permission", self.invoke())
        del self.project["viewerCanUpdate"]
        self.invoke()

    def test_exact_repository_and_complete_lists(self):
        link = self.project["repositories"]["nodes"][0]
        grouping = self.project["views"]["nodes"][0]["verticalGroupByFields"]
        for connection in (self.project["repositories"], self.project["views"], grouping):
            connection["pageInfo"]["hasNextPage"] = True
            self.invoke()
            connection["pageInfo"]["hasNextPage"] = False
            connection["totalCount"] += 1
            self.invoke()
            connection["totalCount"] -= 1
        for links in (page(), page(link, link), page(None), page(dict(link, databaseId=1)),
                      page(dict(link, nameWithOwner=MARKER))):
            self.project["repositories"] = links
            self.invoke()

    def test_exact_six_statuses_and_distinct_option_ids(self):
        field = self.project["field"]
        options = field["options"]
        for invalid in (options[:-1], options[::-1], options + [options[-1]],
                        options[:-1] + [options[0]], options[:-1] + [{"name": MARKER, "id": "x"}],
                        options[:-1] + [{"name": "Done", "id": "option0"}],
                        options[:-1] + [{"name": "Done", "id": ""}]):
            self.project["field"] = dict(field, options=invalid)
            self.invoke()
        for invalid in (None, dict(field, __typename="ProjectV2Field"),
                        dict(field, id=""), dict(field, name=MARKER)):
            self.project["field"] = invalid
            self.invoke()

    def test_board_must_group_by_the_same_status_field(self):
        board = self.project["views"]["nodes"][0]
        for views in (page(), page(board, board), page(board, {"name": None}),
                      page(dict(board, name=MARKER)),
                      page(dict(board, layout="TABLE_LAYOUT")),
                      page(dict(board, verticalGroupByFields=page())),
                      page(dict(board, verticalGroupByFields=page({"id": "other"}))),
                      page(dict(board, verticalGroupByFields=page({"id": "field"}, {"id": "extra"})))):
            self.project["views"] = views
            self.invoke()

    def test_public_output_omits_private_metadata_on_success(self):
        self.job["P2P_BOARD_SYNC_ENABLED"] = "false"
        self.project["views"] = page({"name": MARKER, "layout": "TABLE_LAYOUT"},
                                     self.project["views"]["nodes"][0])
        self.invoke(expected=0)


class WorkflowContract(unittest.TestCase):
    def test_fixed_read_document_and_isolated_script(self):
        query = validator.QUERY
        self.assertTrue(query.strip().startswith("query BoardValidation {"))
        self.assertEqual(query.count("query "), 1)
        self.assertNotRegex(query.lower(), r"mutation|subscription|\$|items|body|title")
        for fragment in ('user(login: "SriZan12")', "projectV2(number: 1)", "viewerCanUpdate",
                         "repositories(first: 100)", 'field(name: "Status")',
                         "options { id name }", "verticalGroupByFields(first: 2)"):
            self.assertIn(fragment, query)
        source = Path(validator.__file__).read_text()
        self.assertNotRegex(source, r"board_sync|subprocess|exec\(|eval\(")
        self.assertEqual(source.count(".request("), 1)

    def test_manual_only_and_guard_before_environments(self):
        text = (WORKFLOWS / "board-validate.yml.disabled").read_text()
        workflow = yaml.safe_load(text)
        self.assertEqual(workflow["on"], {"workflow_dispatch": {}})
        self.assertEqual(workflow["permissions"], {})
        self.assertEqual(set(workflow["jobs"]), {"authorize", "validate"})
        guard = workflow["jobs"]["authorize"]
        self.assertNotIn("environment", guard)
        self.assertNotIn("permissions", guard)
        step, = guard["steps"]
        self.assertEqual(step["run"], 'test "$ALLOWED" = true')
        for required in ("github.event_name == 'workflow_dispatch'", "github.run_attempt == '1'",
                         "vars.P2P_BOARD_VALIDATION_ENABLED == 'true'",
                         "vars.P2P_BOARD_SYNC_ENABLED == '' || vars.P2P_BOARD_SYNC_ENABLED == 'false'",
                         "github.repository == 'SriZan12/P2P'", "github.repository_id == '1514671179'",
                         "github.ref == 'refs/heads/main'", "github.event.repository.default_branch == 'main'",
                         "toJSON(github.event.repository.fork) == 'false'", "github.actor_id == '98076207'",
                         "github.event.sender.id == 98076207", "github.actor == 'SriZan12'",
                         "github.triggering_actor == 'SriZan12'",
                         "github.workflow_sha == github.sha", "!runner.debug"):
            self.assertIn(required, step["env"]["ALLOWED"])
        validate = workflow["jobs"]["validate"]
        self.assertEqual(validate["needs"], "authorize")
        self.assertNotIn("if", validate)
        self.assertEqual(validate["strategy"], {"fail-fast": False, "matrix": {"lane": list(LANES)}})
        self.assertEqual(validate["environment"], "${{ matrix.lane }}")
        self.assertEqual(validate["permissions"], {"contents": "read"})
        preflight, checkout, run = validate["steps"]
        self.assertEqual(preflight["env"], {"EXPECTED_LANE": "${{ matrix.lane }}",
                                            "P2P_BOARD_LANE": "${{ vars.P2P_BOARD_LANE }}"})
        self.assertEqual(preflight["run"].splitlines(), [
            'test "$GITHUB_RUN_ATTEMPT" = 1', 'test -z "${RUNNER_DEBUG:-}"',
            'test "$P2P_BOARD_LANE" = "$EXPECTED_LANE"'])
        self.assertRegex(checkout["uses"], r"^actions/checkout@[a-f0-9]{40}$")
        self.assertEqual(checkout["with"]["ref"], "${{ github.sha }}")
        self.assertFalse(checkout["with"]["persist-credentials"])
        self.assertEqual(checkout["with"]["sparse-checkout"], "workflow/board_validate.py")
        self.assertEqual(run["run"], "python3 -I -B -S workflow/board_validate.py")
        self.assertEqual(run["env"]["EXPECTED_LANE"], "${{ matrix.lane }}")
        self.assertEqual(text.count("secrets."), 1)
        self.assertEqual(run["env"]["P2P_PROJECT_TOKEN"], "${{ secrets.P2P_PROJECT_TOKEN }}")
        for key in ("P2P_BOARD_LANE", "P2P_BOARD_VALIDATION_ENABLED", "P2P_BOARD_SYNC_ENABLED"):
            self.assertEqual(run["env"][key], "${{ vars." + key + " }}")

    def test_both_workflows_remain_inert_and_independent(self):
        for name in ("board-validate", "board-sync"):
            self.assertTrue((WORKFLOWS / (name + ".yml.disabled")).is_file())
            for suffix in (".yml", ".yaml"):
                self.assertFalse((WORKFLOWS / (name + suffix)).exists())
        sync = yaml.safe_load((WORKFLOWS / "board-sync.yml.disabled").read_text())
        self.assertIn("vars.P2P_BOARD_SYNC_ENABLED == 'true'", sync["jobs"]["sync"]["if"])
        self.assertNotIn("P2P_BOARD_VALIDATION_ENABLED", str(sync))
