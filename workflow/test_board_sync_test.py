"""One synthetic issue, synthetic approvals and a memory-only board."""

import ast
import contextlib
import io
import unittest
from copy import deepcopy
from dataclasses import replace
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch

import yaml

import board_sync as sync
import board_sync_test as trial
from test_board_validate import response as metadata

ROOT = Path(__file__).resolve().parents[1]
WORKFLOWS = ROOT / ".github" / "workflows"
START = datetime(2030, 1, 1, tzinfo=timezone.utc)
NODE = "I_synthetic7"
MARKER = "PRIVATE_FIXTURE_DO_NOT_ECHO"
ADD = ("add", {"project": "project", "issue": NODE})
SET = ("status", {"project": "project", "item": "mock-card", "field": "field", "option": "option0"})


def connection(*nodes):
    return {"nodes": list(nodes), "totalCount": len(nodes), "pageInfo": {"hasNextPage": False}}


def card(option="option0", item="mock-card"):
    return {"id": item, "project": {"id": "project"}, "content": {"id": NODE},
            "isArchived": False, "fieldValueByName": None if option is None else {"optionId": option}}


class Trial(unittest.TestCase):
    def setUp(self):
        for target in ("socket.socket", "http.client.HTTPSConnection", "board_sync.graphql",
                       "board_sync.post", "board_sync.run_workflow", "board_validate.read_metadata"):
            guard = patch(target, side_effect=AssertionError("offline only"))
            self.addCleanup(guard.stop)
            self.addCleanup(guard.start().assert_not_called)
        self.now = START
        self.job = {
            "GITHUB_ACTIONS": "true", "GITHUB_EVENT_NAME": "issues", "GITHUB_RUN_ATTEMPT": "1",
            "GITHUB_REPOSITORY": "SriZan12/P2P", "GITHUB_REPOSITORY_ID": "1514671179",
            "GITHUB_REF": "refs/heads/main", "GITHUB_ACTOR": "SriZan12", "GITHUB_ACTOR_ID": "98076207",
            "GITHUB_TRIGGERING_ACTOR": "SriZan12", "GITHUB_RUN_ID": "51",
            "GITHUB_WORKFLOW_REF": "SriZan12/P2P/.github/workflows/board-sync-test.yml@refs/heads/main",
            "GITHUB_SHA": "a" * 40, "GITHUB_WORKFLOW_SHA": "a" * 40, "P2P_BOARD_LANE": "p2p-founder",
            "P2P_BOARD_SYNC_TEST_ENABLED": "true", "P2P_BOARD_TEST_ISSUE_NUMBER": "7",
            "P2P_BOARD_TEST_ISSUE_NODE_ID": NODE, "P2P_BOARD_TEST_EXPIRES_AT": "2030-01-01T00:15:00Z",
        }
        self.approval = trial.Approval(98076207, "51", "a" * 40, 7, NODE, START,
                                       "2030-01-01T00:15:00Z", True)
        owner = {"login": "SriZan12", "id": 98076207}
        self.event = {
            "action": "labeled", "label": {"name": "stage: backlog"}, "sender": owner.copy(),
            "repository": {"id": 1514671179, "full_name": "SriZan12/P2P",
                           "fork": False, "default_branch": "main"},
            "issue": {"number": 7, "node_id": NODE, "state": "open", "user": owner.copy(),
                      "labels": [{"name": "stage: backlog"}, {"name": "p2p:sync-test"}]},
        }
        source = deepcopy(self.event["issue"])
        source["repository"] = deepcopy(self.event["repository"])
        source["labels"] = connection(*source["labels"])
        data = metadata()["data"]
        data["node"] = {"id": NODE, "projectItems": connection()}
        self.board = trial.MockBoard(source, data)
        self.project = data["user"]["projectV2"]
        self.node = data["node"]

    def invoke(self, result, writes=()):
        output = io.StringIO()
        with contextlib.redirect_stdout(output), contextlib.redirect_stderr(output):
            answer = trial.simulate(self.job, self.event, self.approval, self.board, lambda: self.now)
        self.assertEqual(output.getvalue(), "")
        self.assertEqual(answer, result)
        self.assertNotIn(MARKER, answer)
        self.assertEqual(self.board.writes, list(writes))

    def test_one_add_one_backlog_update_and_exact_verified_card(self):
        self.invoke(trial.CREATED, (ADD, SET))
        self.assertEqual(self.node["projectItems"], connection(card()))

    def test_repeated_delivery_is_a_verified_noop(self):
        self.invoke(trial.CREATED, (ADD, SET))
        self.invoke(trial.NOOP, (ADD, SET))

    def test_existing_blank_is_never_adopted(self):
        self.node["projectItems"] = connection(card(None))
        self.invoke(trial.REJECTED)

    def test_existing_backlog_verifies_without_writes(self):
        self.job.update(P2P_BOARD_SYNC_ENABLED="false", P2P_BOARD_VALIDATION_ENABLED="false")
        self.node["projectItems"] = connection(card(item="original"))
        self.invoke(trial.NOOP)

    def test_each_required_input_must_be_present(self):
        for key in self.job.copy():
            with self.subTest(key=key), patch.dict(self.job):
                del self.job[key]
                self.invoke(trial.REJECTED)

    def test_gates_are_exclusive_and_literal(self):
        for key in ("P2P_BOARD_SYNC_ENABLED", "P2P_BOARD_VALIDATION_ENABLED",
                    "P2P_BOARD_SYNC_TEST_ENABLED"):
            for bad in ("TRUE", "1", True, None, "false" if key.endswith("TEST_ENABLED") else "true"):
                with self.subTest(key=key, bad=bad), patch.dict(self.job, {key: bad}):
                    self.invoke(trial.REJECTED)

    def test_fork_wrong_repository_or_changed_main(self):
        for key, value in (("id", 2), ("id", 1514671179.0), ("full_name", "other/P2P"),
                           ("fork", True), ("fork", 0), ("default_branch", "dev")):
            with patch.dict(self.event["repository"], {key: value}):
                self.invoke(trial.REJECTED)

    def test_run_and_workflow_context(self):
        for key, value in {
            "GITHUB_ACTIONS": "false", "GITHUB_EVENT_NAME": "workflow_dispatch",
            "GITHUB_TRIGGERING_ACTOR": "other", "GITHUB_ACTOR_ID": "5", "GITHUB_ACTOR": "other",
            "GITHUB_REF": "refs/heads/dev", "GITHUB_REPOSITORY": "other/P2P",
            "GITHUB_REPOSITORY_ID": "7", "GITHUB_RUN_ATTEMPT": "2", "RUNNER_DEBUG": "1",
            "GITHUB_WORKFLOW_REF": "wrong.yml", "GITHUB_WORKFLOW_SHA": "b" * 40,
            "GITHUB_SHA": "b" * 40, "GITHUB_RUN_ID": "52", "P2P_BOARD_LANE": "p2p-board",
        }.items():
            with self.subTest(key=key), patch.dict(self.job, {key: value}):
                self.invoke(trial.REJECTED)

    def test_only_founder_applying_backlog_qualifies(self):
        for bad in ({"action": "opened"}, {"action": "unlabeled"}, {"label": {"name": "p2p:sync-test"}},
                    {"sender": {"login": "other", "id": 98076207}},
                    {"sender": {"login": "SriZan12", "id": 12}}):
            with patch.dict(self.event, bad):
                self.invoke(trial.REJECTED)

    def test_issue_binding_rejects_noncanonical_and_wildcard_values(self):
        for key, bad in (("NUMBER", "07"), ("NUMBER", "7 "), ("NUMBER", "*"),
                         ("NUMBER", "8"), ("NODE_ID", "*"), ("NODE_ID", "I_other")):
            with patch.dict(self.job, {"P2P_BOARD_TEST_ISSUE_" + key: bad}):
                self.invoke(trial.REJECTED)

    def test_transferred_issue_with_same_number_and_node_is_rejected(self):
        self.board.source["repository"]["id"] = 2
        self.invoke(trial.REJECTED)

    def test_no_partial_data_with_error_indicators(self):
        for payload in (self.board.source, self.board.data):
            with patch.dict(payload, errors=[{"message": MARKER}]):
                self.invoke(trial.REJECTED)

    def test_both_event_and_fresh_issue_must_match(self):
        for issue in (self.event["issue"], self.board.source):
            for key, value in (("number", 8), ("number", True), ("node_id", "I_other"),
                               ("state", "closed"), ("pull_request", {}),
                               ("user", {"login": "SriZan12", "id": 1})):
                with self.subTest(key=key), patch.dict(issue, {key: value}):
                    self.invoke(trial.REJECTED)

    def test_marker_and_only_backlog_are_required_in_both_reads(self):
        stage, marker = self.event["issue"]["labels"]
        for labels in ([stage], [marker], [stage, stage], [marker, {"name": "stage: ready"}],
                       [stage, marker, {"name": "stage: done"}], [stage, marker, {"name": "blocked"}]):
            with patch.dict(self.event["issue"], labels=labels):
                self.invoke(trial.REJECTED)
            with patch.dict(self.board.source, labels=connection(*labels)):
                self.invoke(trial.REJECTED)

    def test_missing_wrong_or_replayed_founder_approval(self):
        original = self.approval
        for changes in ({"approved": False}, {"approved": 1}, {"reviewer_id": 1}, {"number": 5},
                        {"revision": "b" * 40}, {"node": "I_other"}, {"run_id": "52"},
                        {"expires": "2030-01-01T00:14:00Z"}):
            self.approval = replace(original, **changes)
            self.invoke(trial.REJECTED)
        self.approval = None
        self.invoke(trial.REJECTED)

    def test_invalid_or_overlong_deadline(self):
        for bad in ("", "not-a-date", "2030-01-01T00:01:00", "2030-01-01T00:15:01Z",
                    "2030-01-01T00:00:00Z", "2030-02-30T00:01:00Z"):
            self.job["P2P_BOARD_TEST_EXPIRES_AT"] = bad
            self.approval = replace(self.approval, expires=bad)
            self.invoke(trial.REJECTED)

    def test_before_approval_and_at_expiry_are_denied(self):
        for self.now in (START - timedelta(seconds=1), START + timedelta(minutes=15)):
            self.invoke(trial.REJECTED)

    def test_private_open_updatable_project_one_only(self):
        for key, value in (("number", 2), ("id", ""), ("closed", True), ("public", True),
                           ("viewerCanUpdate", False), ("viewerCanUpdate", 1),
                           ("repositories", connection()), ("views", connection())):
            with patch.dict(self.project, {key: value}):
                self.invoke(trial.REJECTED)
        for key in ("user", "viewer"):
            with patch.dict(self.board.data[key], databaseId=7):
                self.invoke(trial.REJECTED)

    def test_status_metadata_and_grouping_must_match(self):
        field = self.project["field"]
        with patch.dict(field, options=field["options"][::-1]):
            self.invoke(trial.REJECTED)
        with patch.dict(field["options"][1], id="option0"):
            self.invoke(trial.REJECTED)
        with patch.dict(field, id="unrelated"):
            self.invoke(trial.REJECTED)

    def test_incomplete_or_malformed_pages_fail_closed(self):
        for page in (self.node["projectItems"], self.board.source["labels"],
                     self.project["repositories"], self.project["views"]):
            for bad in ({"pageInfo": {"hasNextPage": True}}, {"totalCount": -1}, {"nodes": [None]}):
                with patch.dict(page, bad):
                    self.invoke(trial.REJECTED)

    def test_no_moves_from_existing_stages(self):
        for option in ("option1", "option2", "option3", "option4", "option5", "unknown"):
            self.node["projectItems"] = connection(card(option))
            self.invoke(trial.REJECTED)

    def test_wrong_issue_project_duplicate_and_archived_cards(self):
        with patch.dict(self.node, id="I_other"):
            self.invoke(trial.REJECTED)
        for items in (connection(card(), card()), connection(dict(card(), isArchived=True)),
                      connection(dict(card(), content={"id": "I_other"})),
                      connection(dict(card(), project={"id": "other"})), connection(card(item=""))):
            self.node["projectItems"] = items
            self.invoke(trial.REJECTED)

    def test_real_transport_cannot_be_supplied(self):
        with patch.object(self, "board", sync.graphql):
            result = trial.simulate(self.job, self.event, self.approval, self.board, lambda: self.now)
            self.assertEqual(result, trial.REJECTED)

    def test_unexpected_queries_and_misdirected_mutations(self):
        for operation, args in (("delete", {}), (sync.ISSUE, {"number": 8}),
                                (sync.PROJECT, {"issue": "I_other"}), (sync.UPDATE, SET[1]),
                                (sync.ADD, dict(ADD[1], issue="I_other")),
                                (sync.ADD, dict(ADD[1], project="other"))):
            def hostile_caller(event, lane, api):
                api(sync.PROJECT, issue=NODE)
                api(operation, **args)
            with patch.object(sync, "synchronize", hostile_caller):
                self.invoke(trial.REJECTED)

    def test_wrong_status_item_or_field_cannot_follow_add(self):
        for key in ("option", "item", "field", "project"):
            def wrong_update(event, lane, api):
                api(sync.PROJECT, issue=NODE)
                api(sync.ADD, **ADD[1])
                api(sync.UPDATE, **{**SET[1], key: "other"})
            with patch.object(sync, "synchronize", wrong_update):
                self.invoke(trial.UNCERTAIN, (ADD,))
            self.node["projectItems"] = connection()
            self.board.writes.clear()

    def test_attempt_budget_cannot_be_bypassed_by_repeated_calls(self):
        def repeat(event, lane, api):
            api(sync.PROJECT, issue=NODE)
            api(sync.ADD, **ADD[1])
            api(sync.ADD, **ADD[1])
        with patch.object(sync, "synchronize", repeat):
            self.invoke(trial.UNCERTAIN, (ADD,))

    def test_second_status_attempt_is_refused(self):
        def repeat(event, lane, api):
            api(sync.PROJECT, issue=NODE)
            api(sync.ADD, **ADD[1])
            api(sync.UPDATE, **SET[1])
            api(sync.UPDATE, **SET[1])
        with patch.object(sync, "synchronize", repeat):
            self.invoke(trial.UNCERTAIN, (ADD, SET))

    def after_add(self, change):
        add = self.board.add

        def intercept(issue):
            item = add(issue)
            change()
            return item

        with patch.object(self.board, "add", intercept):
            self.invoke(trial.UNCERTAIN, (ADD,))

    def test_expiry_between_writes_leaves_blank_for_manual_review(self):
        self.after_add(lambda: setattr(self, "now", START + timedelta(minutes=15)))
        self.now = START
        self.invoke(trial.REJECTED, (ADD,))
        self.assertEqual(self.node["projectItems"], connection(card(None)))

    def test_label_drift_after_add_stops_assignment(self):
        self.after_add(lambda: self.board.source.update(labels=connection({"name": "stage: backlog"})))

    def test_gate_change_after_add_stops_assignment(self):
        self.after_add(lambda: self.job.update(P2P_BOARD_SYNC_ENABLED="true"))

    def test_option_id_drift_after_add_stops_assignment(self):
        self.after_add(lambda: self.project["field"]["options"][0].update(id="changed"))

    def test_wrong_creation_id_stops_assignment(self):
        with patch.object(self.board, "add", return_value="unrelated"):
            self.invoke(trial.UNCERTAIN, (ADD,))

    def test_add_timeout_is_never_retried_and_errors_are_sanitized(self):
        with patch.object(self.board, "add", side_effect=TimeoutError(MARKER)) as add:
            self.invoke(trial.UNCERTAIN, (ADD,))
            add.assert_called_once_with(NODE)
        self.invoke(trial.REJECTED, (ADD,))
        self.assertEqual(self.node["projectItems"], connection())

    def test_card_disappearance_cannot_rearm_an_approval(self):
        self.invoke(trial.CREATED, (ADD, SET))
        self.node["projectItems"] = connection()
        self.invoke(trial.REJECTED, (ADD, SET))

    def test_backlog_set_by_an_unexpected_writer_requires_review(self):
        def other_writer():
            self.node["projectItems"]["nodes"][0]["fieldValueByName"] = {"optionId": "option0"}
        self.after_add(other_writer)

    def test_change_just_before_add_is_refused(self):
        original = sync.synchronize

        def synchronize(event, lane, api):
            def race(query, **variables):
                if query == sync.ADD:
                    self.board.source["state"] = "closed"
                return api(query, **variables)
            original(event, lane, race)

        with patch.object(sync, "synchronize", synchronize):
            self.invoke(trial.REJECTED)
        self.assertEqual(self.board.source["state"], "closed")

    def test_status_timeout_is_never_retried(self):
        with patch.object(self.board, "set_status", side_effect=TimeoutError(MARKER)) as change:
            self.invoke(trial.UNCERTAIN, (ADD, SET))
            change.assert_called_once_with("option0")

    def test_success_response_without_actual_readback_fails(self):
        with patch.object(self.board, "set_status", return_value="mock-card"):
            self.invoke(trial.UNCERTAIN, (ADD, SET))

    def test_existing_card_replaced_during_noop(self):
        self.node["projectItems"] = connection(card())
        snapshot = trial._Trial.project

        def replace_card(adapter):
            result = snapshot(adapter)
            self.node["projectItems"] = connection(card(item="different"))
            return result

        with patch.object(trial._Trial, "project", replace_card):
            self.invoke(trial.REJECTED)


class Template(unittest.TestCase):
    def test_disabled_and_isolated_gates(self):
        for name in ("board-sync-test", "board-sync", "board-validate"):
            path = WORKFLOWS / (name + ".yml.disabled")
            self.assertTrue(path.is_file())
            for extension in (".yml", ".yaml"):
                self.assertFalse((WORKFLOWS / (name + extension)).exists())
            if name != "board-sync-test":
                self.assertNotIn("P2P_BOARD_SYNC_TEST_ENABLED", path.read_text())

    def test_founder_gate_without_checkout_secrets_or_live_commands(self):
        text = (WORKFLOWS / "board-sync-test.yml.disabled").read_text()
        workflow = yaml.safe_load(text)
        self.assertEqual(workflow["on"], {"issues": {"types": ["labeled"]}})
        self.assertEqual(workflow["permissions"], {})
        self.assertNotRegex(text.lower(), r"secrets\.|github\.token|uses:|project_token|issue_token")
        self.assertEqual(set(workflow["jobs"]), {"preflight", "founder"})
        guard, founder = (workflow["jobs"][name] for name in ("preflight", "founder"))
        self.assertNotIn("environment", guard)
        for required in ("P2P_BOARD_SYNC_TEST_ENABLED == 'true'", "P2P_BOARD_SYNC_ENABLED == 'false'",
                         "P2P_BOARD_VALIDATION_ENABLED == 'false'", "github.ref == 'refs/heads/main'",
                         "github.repository_id == '1514671179'", "github.actor_id == '98076207'",
                         "github.event.sender.id == 98076207", "github.event.issue.user.id == 98076207",
                         "github.run_attempt == '1'", "github.workflow_sha == github.sha",
                         "stage: backlog", "p2p:sync-test", "!github.event.issue.labels[2]"):
            self.assertIn(required, guard["if"])
        check, = guard["steps"]
        for key, variable in (("TEST_ENABLED", "P2P_BOARD_SYNC_TEST_ENABLED"),
                              ("SYNC_ENABLED", "P2P_BOARD_SYNC_ENABLED"),
                              ("VALIDATION_ENABLED", "P2P_BOARD_VALIDATION_ENABLED"),
                              ("NUMBER", "P2P_BOARD_TEST_ISSUE_NUMBER"),
                              ("NODE", "P2P_BOARD_TEST_ISSUE_NODE_ID"),
                              ("EXPIRES", "P2P_BOARD_TEST_EXPIRES_AT")):
            self.assertEqual(check["env"][key], "${{ vars." + variable + " }}")
        for required in ('"$TEST_ENABLED" == true', '"$SYNC_ENABLED" == false',
                         '"$VALIDATION_ENABLED" == false', '"$NUMBER" == "$ISSUE_NUMBER"',
                         '"$NODE" == "$ISSUE_NODE"', "now < deadline && deadline <= now + 900"):
            self.assertIn(required, check["run"])
        self.assertEqual(founder["needs"], "preflight")
        self.assertEqual(founder["environment"], "p2p-founder")
        self.assertFalse(founder["concurrency"]["cancel-in-progress"])
        step, = founder["steps"]
        self.assertTrue(step["run"].strip().endswith("exit 1"))

    def test_only_memory_operations_and_existing_decision_logic(self):
        tree = ast.parse(Path(trial.__file__).read_text())
        imports = {alias.name for n in ast.walk(tree) if isinstance(n, ast.Import) for alias in n.names}
        imports.update(n.module for n in ast.walk(tree) if isinstance(n, ast.ImportFrom))
        self.assertLessEqual(imports, {"board_sync", "board_validate", "copy", "re", "dataclasses", "datetime"})
        calls = {ast.unparse(n.func) for n in ast.walk(tree) if isinstance(n, ast.Call)}
        self.assertIn("sync.synchronize", calls)
        self.assertFalse(calls & {"sync.graphql", "sync.post", "sync.run_workflow", "sync.main",
                                  "open", "exec", "eval", "__import__"})
