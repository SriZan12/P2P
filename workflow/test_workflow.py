"""Synthetic workflow checks. No live model, network or student files."""

import csv
import json
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import board

SKILLS = Path(__file__).resolve().parents[1] / ".agents/skills"


class Handoffs(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        board.initialize(self.db)
        self.step("backlog", title="Synthetic case")
        self.step("ready", scope="sample", positive="include", negative="ask", regression="retain")

    def step(self, stage, **evidence):
        board.move(self.db, "P2P-1", stage, evidence)

    def start(self):
        self.step("in progress", owner="p2p_development", authorization="fixture")

    def test_no_implicit_start_or_skipping_verification(self):
        with self.assertRaises(ValueError):
            self.step("in progress", owner="p2p_development")
        self.start()
        with self.assertRaises(ValueError):
            self.step("founder review", checks="ok", review="ok", rollback="undo")

    def test_single_active_outcome(self):
        self.start()
        board.move(self.db, "P2P-2", "backlog", dict(title="Second"))
        board.move(self.db, "P2P-2", "ready", dict(scope="a", positive="b", negative="c", regression="d"))
        with self.assertRaisesRegex(ValueError, "active task"):
            board.move(self.db, "P2P-2", "in progress", dict(owner="p2p_ml", authorization="fixture"))

    def test_no_automatic_acceptance(self):
        self.start()
        self.step("verification", revision="fixture", artifacts="two samples")
        self.step("founder review", checks="pass", review="fixture review", rollback="restore")
        with self.assertRaises(ValueError):
            self.step("done", acceptance="", integration="fixture", lesson="preserve example")
        self.assertEqual(board.current(self.db)["P2P-1"]["stage"], "founder review")
        self.step("done", acceptance="fixture", integration="fixture", lesson="preserve example")
        self.assertEqual(board.current(self.db)["P2P-1"]["stage"], "done")

    def test_repair_budget(self):
        self.start()
        for n in range(2):
            self.step("verification", revision=str(n), artifacts="sample")
            self.step("in progress", repair="defect")
        self.step("verification", revision="final", artifacts="sample")
        with self.assertRaisesRegex(ValueError, "Two repair"):
            self.step("in progress", repair="defect")
        self.step("backlog", reason="diagnosis required")
        self.assertEqual(board.current(self.db)["P2P-1"]["stage"], "backlog")


class Skills(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.file = Path(tmp.name) / "sample.csv"

    def invoke(self, script, *args, expected=0):
        result = subprocess.run([sys.executable, "-B", SKILLS / script, *args],
                                text=True, capture_output=True, timeout=10)
        self.assertEqual(result.returncode, expected, result.stdout + result.stderr)
        return result.stdout

    def test_intake_permissions_and_leakage(self):
        command = ("p2p-datasets/scripts/audit_intake.py", self.file, "--purpose", "training")
        with self.file.open("w", newline="") as stream:
            writer = csv.writer(stream)
            writer.writerow(["File ID", "Project ID", "Program", "PII review", "Split",
                             "Cloud processing", "RAG use", "Training use", "Evaluation use"])
            writer.writerow(["A", "shared-example", "BCA", "Cleared", "Build",
                             "Pending", "Allowed", "Allowed", "Allowed"])
        self.invoke(*command)
        self.assertIn("cloud processing", self.invoke(*command, "--cloud", expected=1))
        with self.file.open("a", newline="") as stream:
            csv.writer(stream).writerow(["B", "shared-example", "BCA", "Cleared", "Blind test",
                                        "Pending", "Denied", "Denied", "Allowed"])
        output = self.invoke(*command, expected=1)
        self.assertIn("crosses splits", output)
        self.assertNotIn("shared-example", output)

    def test_scoring(self):
        command = ("p2p-eval/scripts/score.py", self.file)
        first = "program,case_id,metric,item_id,outcome\nBCA,A,precision,1,pass\n"
        self.file.write_text(first)
        self.assertIn("unmeasured", self.invoke(*command))
        self.file.write_text(first + "BCA,A,precision,2,blocker\n")
        self.assertIn("1/2 (50.0%)", self.invoke(*command, expected=1))
        self.file.write_text(first + "BCA,A,precision,1,pass\n")
        self.invoke(*command, expected=2)

    def test_notebook_helper(self):
        path = self.file.with_suffix(".ipynb")
        self.invoke("jupyter-notebook/scripts/new_notebook.py", "--title", "Synthetic", "--out", path)
        doc = json.loads(path.read_text())
        self.assertTrue(doc["cells"])
        self.assertFalse(any(c.get("outputs") for c in doc["cells"]))

    def test_ci_helper_offline(self):
        self.assertIn("--repo", self.invoke("gh-fix-ci/scripts/inspect_pr_checks.py", "--help"))


if __name__ == "__main__":
    unittest.main()
