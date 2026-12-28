"""Local P2P board. Record decisions without invoking agents or modifying GitHub."""

import argparse
import datetime as dt
import json
import re
import sqlite3
from pathlib import Path

DATABASE = Path(__file__).parent / "local" / "board.sqlite3"
STAGES = ("backlog", "ready", "in progress", "verification", "founder review", "done")
ACTIVE = STAGES[2:5]
# Each entry names the evidence required for that transition.
MOVES = {
    (None, "backlog"): ("title",),
    ("backlog", "ready"): ("scope", "positive", "negative", "regression"),
    ("ready", "in progress"): ("authorization", "owner"),
    ("in progress", "verification"): ("revision", "artifacts"),
    ("verification", "founder review"): ("checks", "review", "rollback"),
    ("verification", "in progress"): ("repair",),
    ("founder review", "in progress"): ("repair",),
    ("founder review", "done"): ("acceptance", "integration", "lesson"),
    **{(stage, "backlog"): ("reason",) for stage in ("ready", *ACTIVE)},
}


def initialize(db):
    db.execute("""CREATE TABLE IF NOT EXISTS events (
        id INTEGER PRIMARY KEY, task TEXT NOT NULL, stage TEXT NOT NULL,
        recorded TEXT NOT NULL, evidence TEXT NOT NULL
    )""")


def current(db):
    rows = db.execute("""SELECT task, stage, evidence FROM events ORDER BY id""")
    tasks = {}
    for task, stage, data in rows:
        state = tasks.setdefault(task, {"repairs": 0})
        if stage == "backlog":
            state["repairs"] = 0
        evidence = json.loads(data)
        if "repair" in evidence:
            state["repairs"] += 1
        if "title" in evidence:
            state["title"] = evidence["title"]
        state["stage"] = stage
    return tasks


def move(db, task, target, evidence):
    if not re.fullmatch(r"P2P-[1-9][0-9]*", task):
        raise ValueError("Use an ID such as P2P-1")
    with db:
        db.execute("BEGIN IMMEDIATE")
        tasks = current(db)
        state = tasks.get(task, {})
        previous = state.get("stage")
        fields = MOVES.get((previous, target))
        if fields is None:
            raise ValueError(f"Invalid transition from {previous} to {target}")
        if set(fields) != set(evidence) or not all(
                isinstance(v, str) and v.strip() for v in evidence.values()):
            raise ValueError("Required evidence fields: " + ", ".join(fields))
        if target in ACTIVE and any(k != task and v["stage"] in ACTIVE
                                    for k, v in tasks.items()):
            raise ValueError("Finish or replan the active task first")
        if "repair" in fields and state["repairs"] >= 2:
            raise ValueError("Two repair attempts used. Diagnose and return to backlog.")
        if "owner" in fields and evidence["owner"] not in (
                "p2p_development", "p2p_ml", "p2p_data"):
            raise ValueError("Choose p2p_development, p2p_ml or p2p_data")
        db.execute("INSERT INTO events(task,stage,recorded,evidence) VALUES(?,?,?,?)",
                   (task, target, dt.datetime.now(dt.timezone.utc).isoformat(),
                    json.dumps(evidence, ensure_ascii=False)))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("list")
    sub.add_parser("history").add_argument("task")
    record = sub.add_parser("move", help="Record a transition with key=value evidence")
    record.add_argument("task")
    record.add_argument("stage", choices=STAGES)
    record.add_argument("fields", nargs="*")
    args = parser.parse_args()
    if args.command != "move" and not DATABASE.exists():
        print("Empty board. No work started.")
        return
    DATABASE.parent.mkdir(mode=0o700, exist_ok=True)
    db = sqlite3.connect(DATABASE)
    try:
        initialize(db)
        if args.command == "move":
            details = dict(pair.split("=", 1) for pair in args.fields)
            if len(details) != len(args.fields):
                raise ValueError("Duplicate evidence key")
            move(db, args.task, args.stage, details)
        if args.command == "history":
            rows = db.execute("SELECT recorded,stage,evidence FROM events WHERE task=? ORDER BY id",
                              (args.task,))
            for row in rows:
                print(*row)
        else:
            for task, state in current(db).items():
                print(task, state["stage"], state["title"], sep=" | ")
    except ValueError as error:
        parser.error(str(error))
    finally:
        db.close()


if __name__ == "__main__":
    main()
