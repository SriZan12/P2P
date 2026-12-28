"""Check a P2P Intake CSV without reading reports or printing personal fields."""

import argparse
import csv
import sys
from pathlib import Path

USES = {"rag": "RAG use", "training": "Training use", "evaluation": "Evaluation use"}
EVAL_SPLITS = ("Development", "Blind test")
SPLITS = ("Build", *EVAL_SPLITS)
REQUIRED = {"File ID", "Project ID", "Program", "PII review", "Split",
            "Cloud processing", *USES.values()}


def audit(stream, purpose, selection, cloud):
    rows = csv.reader(stream, strict=True)
    for row in rows:
        header = [v.strip() for v in row]
        if REQUIRED.issubset(header):
            break
    else:
        raise ValueError("missing Intake column names")
    if any(header.count(field) != 1 for field in REQUIRED):
        raise ValueError("ambiguous Intake column names")
    fields = {k: header.index(k) for k in REQUIRED}
    projects, files = {}, {}
    errors = selected = holds = 0

    for row in rows:
        if not any(cell.strip() for cell in row):
            continue
        line = rows.line_num
        record = {k: row[i].strip() if i < len(row) else "" for k, i in fields.items()}
        split = record["Split"]
        issues = []
        file_id = record["File ID"].casefold()
        if not file_id:
            issues.append("missing file ID")
        elif file_id in files:
            issues.append(f"duplicate file ID from row {files[file_id]}")
        else:
            files[file_id] = line
        if split in ("Hold", "Exclude"):
            holds += 1
        elif split not in SPLITS:
            issues.append("unknown or missing split")
        else:
            project = record["Project ID"].casefold()
            if not project:
                issues.append("missing project ID")
            else:
                previous, first = projects.setdefault(project, (split, line))
                if previous != split:
                    issues.append(f"project crosses splits with row {first}")
            if split == selection:
                selected += 1
                if record["Program"] not in ("BCA", "BSc CSIT"):
                    issues.append("unrecognized program")
                if record["PII review"] != "Cleared":
                    issues.append("PII review incomplete")
                if record[USES[purpose]] != "Allowed":
                    issues.append(f"{purpose} use not cleared")
                if cloud and record["Cloud processing"] != "Allowed":
                    issues.append("cloud processing not cleared")
        if issues:
            errors += 1
            print(f"CSV line {line}: " + ", ".join(issues))
    print(f"{selection}: {selected} selected, {holds} held/excluded, {errors} flagged rows")
    if not selected:
        print("No rows to assess for this selection.")
    return int(bool(errors) or not selected)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", type=Path)
    parser.add_argument("--purpose", required=True, choices=USES)
    parser.add_argument("--split", choices=SPLITS)
    parser.add_argument("--cloud", action="store_true", help="also require cloud permission")
    args = parser.parse_args()
    allowed = EVAL_SPLITS if args.purpose == "evaluation" else ("Build",)
    split = args.split or allowed[0]
    if split not in allowed:
        parser.error("incompatible purpose and split")
    try:
        with args.csv.open(encoding="utf-8-sig", newline="") as stream:
            return audit(stream, args.purpose, split, args.cloud)
    except (OSError, ValueError, csv.Error) as exc:
        print(f"Cannot audit Intake CSV ({type(exc).__name__}). Check headers and encoding.",
              file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
