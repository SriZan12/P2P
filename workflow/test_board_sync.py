"""Synthetic issue webhooks and in-memory GitHub GraphQL responses only."""

import contextlib
import io
import unittest
from pathlib import Path
from unittest.mock import patch

import yaml

import board
import board_sync as sync


STAGES = ("Backlog", "Ready", "In progress", "Verification", "Founder review", "Done")


def event(stage="Backlog", action="labeled"):
    label = {"name": "stage: " + stage.lower()}
    return {
        "action": action, "sender": {"id": 98076207},
        "repository": {"id": 1514671179, "full_name": "SriZan12/P2P", "fork": False},
        "issue": {"number": 7, "node_id": "issue-7", "labels": [label]},
        **({"label": label} if action == "labeled" else {}),
    }


def connection(nodes):
    return {"nodes": nodes, "pageInfo": {"hasNextPage": False}}


class Fixture:
    def __init__(self):
        self.writes = []
        self.calls = []
        self.labels = connection([])
        self.cards = connection([])
        self.options = [{"name": name, "id": f"opt{i}"} for i, name in enumerate(STAGES)]
        self.project = {
            "id": "board", "public": False, "closed": False, "viewerCanUpdate": True,
            "repositories": connection([{"nameWithOwner": "SriZan12/P2P"}]),
            "field": {"id": "field", "options": self.options},
        }

    def card(self, option=None):
        return {"id": "item", "isArchived": False, "project": {"id": "board"},
                "fieldValueByName": None if option is None else {"optionId": option}}

    def __call__(self, query, **args):
        self.calls.append(query)
        if query == sync.ISSUE:
            assert args == {"number": 7}
            return {"repository": {"issue": {"id": "issue-7", "labels": self.labels}}}
        if query == sync.PROJECT:
            assert args == {"issue": "issue-7"}
            return {"user": {"projectV2": self.project}, "node": {"projectItems": self.cards}}
        self.writes.append((query, args))
        if query == sync.ADD:
            assert args == {"project": "board", "issue": "issue-7"}
            self.cards["nodes"].append(self.card())
            return {"addProjectV2ItemById": {"item": {"id": "item"}}}
        if query == sync.UPDATE:
            assert args == {"project": "board", "field": "field",
                            "item": "item", "option": args["option"]}
            self.cards["nodes"][-1]["fieldValueByName"] = {"optionId": args["option"]}
            return {"updateProjectV2ItemFieldValue": {"projectV2Item": {"id": "item"}}}
        raise AssertionError("Unexpected request")

    def deliver(self, stage, action="labeled"):
        payload = event(stage, action)
        self.labels["nodes"] = payload["issue"]["labels"] + [{"name": "blocked"}]
        lane = "p2p-founder" if stage in ("In progress", "Done") else "p2p-board"
        sync.synchronize(payload, lane, self)


class BoardSync(unittest.TestCase):
    def setUp(self):
        guard = patch("http.client.HTTPSConnection", side_effect=AssertionError("Offline only"))
        guard.start()
        self.addCleanup(guard.stop)
        self.api = Fixture()

    def test_six_stages_and_repeat_delivery(self):
        for i, stage in enumerate(STAGES):
            with self.subTest(stage=stage):
                self.api.deliver(stage, "opened" if i == 0 else "labeled")
                self.assertEqual(self.api.cards["nodes"], [self.api.card(f"opt{i}")])
                self.api.deliver(stage)
                self.assertEqual(len(self.api.writes), i + 2)
        self.assertEqual([q for q, _ in self.api.writes], [sync.ADD] + [sync.UPDATE] * 6)

    def test_allowed_transitions_match_the_local_policy(self):
        self.assertEqual({(a and a.lower(), b.lower()) for a, b in sync.MOVES}, set(board.MOVES))
        for source in range(6):
            for target, stage in enumerate(STAGES):
                with self.subTest(source=source, target=target):
                    api = Fixture()
                    api.cards["nodes"] = [api.card(f"opt{source}")]
                    if source == target or (board.STAGES[source], stage.lower()) in board.MOVES:
                        api.deliver(stage)
                        self.assertEqual(api.cards["nodes"], [api.card(f"opt{target}")])
                    else:
                        with self.assertRaises(sync.Stop):
                            api.deliver(stage)
                        self.assertFalse(api.writes)

    def test_untrusted_or_unrelated_events_do_not_query_github(self):
        for key, change in [
            ("sender", {"id": 11}), ("repository", {"fork": True}),
            ("repository", {"id": 4}), ("repository", {"full_name": "other/P2P"}),
            ("issue", {"pull_request": {}}), ("issue", {"number": "7; echo injected"}),
            ("label", {"name": "blocked"}),
        ]:
            payload = event()
            payload[key].update(change)
            with self.subTest(key=key, change=change), self.assertRaises(sync.Stop):
                sync.synchronize(payload, "p2p-board", self.api)
        for payload in [event(action="closed"), event(action="unlabeled"),
                        event("Done", "opened"), event("In progress"), event("Done")]:
            with self.assertRaises(sync.Stop):
                sync.synchronize(payload, "p2p-board", self.api)
        self.assertFalse(self.api.calls)

    def test_fresh_label_required_even_after_founder_review(self):
        for names in [[], ["blocked"], ["stage: invented"], ["stage: ready"],
                      ["stage: done", "stage: backlog"], ["stage: done", "Stage: unknown"]]:
            self.api.labels["nodes"] = [{"name": name} for name in names]
            with self.subTest(names=names), self.assertRaises(sync.Stop):
                sync.synchronize(event("Done"), "p2p-founder", self.api)
        self.assertEqual(self.api.calls, [sync.ISSUE] * 6)

    def test_stage_change_during_lookup_stops_writes_and_stale_success(self):
        def race(query, **args):
            result = self.api(query, **args)
            if query == sync.PROJECT:
                self.api.labels["nodes"] = event("Done")["issue"]["labels"]
            return result

        for initial in ("opt0", "opt1"):
            self.api.cards["nodes"] = [self.api.card(initial)]
            self.api.labels["nodes"] = event("Ready")["issue"]["labels"]
            with self.subTest(initial=initial), self.assertRaises(sync.Stop):
                sync.synchronize(event("Ready"), "p2p-board", race)
            self.assertFalse(self.api.writes)

    def test_fail_closed_on_board_drift(self):
        for change in [{"public": True}, {"closed": True}, {"viewerCanUpdate": False},
                       {"repositories": connection([{"nameWithOwner": "unrelated/repo"}])},
                       {"field": None}, {"field": {"options": self.api.options[:-1]}},
                       {"field": {"options": self.api.options[::-1]}}]:
            api = Fixture()
            api.project.update(change)
            with self.subTest(key=list(change)), self.assertRaises(sync.Stop):
                api.deliver("Backlog")
            self.assertFalse(api.writes)
        self.api.options[0]["id"] = "opt1"
        with self.assertRaises(sync.Stop):
            self.api.deliver("Backlog")
        self.assertFalse(self.api.writes)

    def test_ambiguous_or_incomplete_lookup_never_adds(self):
        for cards in [[dict(self.api.card(), isArchived=True)],
                      [self.api.card(), self.api.card()], [self.api.card("other")]]:
            self.api.cards["nodes"] = cards
            with self.assertRaises(sync.Stop):
                self.api.deliver("Backlog")
        for key in ("cards", "labels"):
            api = Fixture()
            getattr(api, key)["pageInfo"]["hasNextPage"] = True
            with self.assertRaises(sync.Stop):
                api.deliver("Backlog")
            self.assertFalse(api.writes)
        self.assertFalse(self.api.writes)

    def test_leave_other_projects_untouched(self):
        other = dict(self.api.card("other"), project={"id": "another-board"}, id="other-item")
        self.api.cards["nodes"] = [other.copy()]
        self.api.deliver("Backlog")
        self.assertEqual(self.api.cards["nodes"], [other, self.api.card("opt0")])

    def test_partial_creation_can_resume_without_readding(self):
        def disconnect(query, **args):
            result = self.api(query, **args)
            if query == sync.ADD:
                raise TimeoutError
            return result

        self.api.labels["nodes"] = event()["issue"]["labels"]
        with self.assertRaises(TimeoutError):
            sync.synchronize(event(), "p2p-board", disconnect)
        self.api.deliver("Backlog")
        self.assertEqual([q for q, _ in self.api.writes], [sync.ADD, sync.UPDATE])

    def test_require_readback_even_after_mutation_success(self):
        def wrong_readback(query, **args):
            result = self.api(query, **args)
            if query == sync.UPDATE:
                self.api.cards["nodes"] = [self.api.card()]
            return result

        self.api.labels["nodes"] = event()["issue"]["labels"]
        with self.assertRaisesRegex(sync.Stop, "verification failed"):
            sync.synchronize(event(), "p2p-board", wrong_readback)

    @patch("board_sync.time.sleep")
    def test_only_transient_reads_are_retried(self, sleep):
        with patch("board_sync.post", side_effect=[TimeoutError(), (503, None),
                                                  (200, {"data": {"ok": True}})]):
            self.assertEqual(sync.graphql(sync.ISSUE), {"ok": True})
        self.assertEqual(sleep.call_count, 2)
        for operation, code, attempts in [(sync.PROJECT, 503, 3), (sync.ISSUE, 401, 1),
                                          (sync.ADD, 502, 1), (sync.UPDATE, 504, 1)]:
            with patch("board_sync.post", return_value=(code, None)) as post:
                with self.assertRaises(sync.Stop):
                    sync.graphql(operation)
                self.assertEqual(post.call_count, attempts)

    def test_public_errors_do_not_echo_payloads_or_exceptions(self):
        for response in [(200, {"data": {"partial": True}, "errors": [{"message": "PRIVATE"}]}),
                         ValueError("PRIVATE")]:
            output = io.StringIO()
            with patch("board_sync.post", side_effect=[response]), \
                    patch("board_sync.run_workflow", lambda: sync.graphql(sync.PROJECT)), \
                    contextlib.redirect_stdout(output), contextlib.redirect_stderr(output):
                self.assertEqual(sync.main(), 1)
            self.assertIn("::error::", output.getvalue())
            self.assertNotIn("PRIVATE", output.getvalue())

    def test_workflow_invariants(self):
        workflows = Path(__file__).resolve().parents[1] / ".github" / "workflows"
        candidates = [workflows / name for name in
                      ("board-sync.yml.disabled", "board-sync.yml", "board-sync.yaml")]
        templates = [path for path in candidates if path.is_file()]
        self.assertEqual(len(templates), 1)
        text = templates[0].read_text()
        workflow = yaml.safe_load(text)
        self.assertEqual(workflow["on"], {"issues": {"types": ["opened", "labeled"]}})
        self.assertEqual(workflow["permissions"], {})
        self.assertEqual(list(workflow["jobs"]), ["sync"])
        job = workflow["jobs"]["sync"]
        self.assertEqual(job["permissions"], {"contents": "read", "issues": "read"})
        for guard in ["vars.P2P_BOARD_SYNC_ENABLED == 'true'", "github.repository_id == '1514671179'",
                      "github.actor_id == '98076207'", "github.triggering_actor == 'SriZan12'",
                      "github.ref == 'refs/heads/main'", "!github.event.issue.pull_request"]:
            self.assertIn(guard, job["if"])
        for label in ("stage: in progress", "stage: done"):
            self.assertIn(label, job["environment"]["name"])
        self.assertFalse(job["concurrency"]["cancel-in-progress"])
        checkout, run = job["steps"]
        self.assertRegex(checkout["uses"], r"^actions/checkout@[0-9a-f]{40}$")
        self.assertEqual(checkout["with"]["ref"], "${{ github.sha }}")
        self.assertFalse(checkout["with"]["persist-credentials"])
        self.assertEqual(run["run"], "python3 -I -B -S workflow/board_sync.py")
        self.assertEqual(text.count("secrets."), 1)
        self.assertEqual(run["env"]["P2P_PROJECT_TOKEN"], "${{ secrets.P2P_PROJECT_TOKEN }}")
