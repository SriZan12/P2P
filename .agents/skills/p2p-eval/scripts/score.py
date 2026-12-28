"""Count already graded P2P items. Exit 1 on blockers, 2 on invalid input."""

import argparse
import csv
import sys
from collections import Counter, defaultdict
from pathlib import Path

METRICS = ("retrieval", "precision", "coverage", "clarification", "citation",
           "citation_coverage", "diagram", "docx", "pdf")
PROGRAMS = ("BCA", "BSc CSIT")
FIELDS = ("program", "case_id", "metric", "item_id", "outcome")


def score(stream):
    reader = csv.reader(stream, strict=True)
    if tuple(next(reader, ())) != FIELDS:
        raise ValueError("expected headers " + ",".join(FIELDS))
    results = defaultdict(Counter)
    seen = set()
    cases = {}
    for fields in reader:
        if not fields:
            continue
        line = reader.line_num
        if len(fields) != len(FIELDS) or not all(v.strip() for v in fields):
            raise ValueError(f"missing or extra field on line {line}")
        program, case, metric, item, outcome = (v.strip() for v in fields)
        if program not in PROGRAMS or metric not in METRICS:
            raise ValueError(f"unknown program or metric on line {line}")
        if outcome not in ("pass", "fail", "blocker"):
            raise ValueError(f"unknown outcome on line {line}")
        if cases.setdefault(case, program) != program:
            raise ValueError(f"inconsistent case program on line {line}")
        key = (case, metric, item)
        if key in seen:
            raise ValueError(f"duplicate graded item on line {line}")
        seen.add(key)
        results[program, metric][outcome] += 1
    if not seen:
        raise ValueError("no graded items")
    return results


def summarize(results):
    blockers = 0
    for program in PROGRAMS:
        print(program)
        for metric in METRICS:
            counts = results.get((program, metric))
            if not counts:
                print(f"  {metric}: unmeasured")
                continue
            passed = counts["pass"]
            total = sum(counts.values())
            blockers += counts["blocker"]
            print(f"  {metric}: {passed}/{total} ({passed/total:.1%}), "
                  f"blockers={counts['blocker']}")
    print(f"Flagged blockers: {blockers}")
    return int(blockers > 0)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", type=Path)
    args = parser.parse_args()
    try:
        with args.csv.open(encoding="utf-8-sig", newline="") as stream:
            return summarize(score(stream))
    except (OSError, UnicodeError, csv.Error):
        print("Cannot read grades. Check CSV and encoding.", file=sys.stderr)
    except ValueError as exc:
        print(str(exc), file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main())
