---
name: p2p-datasets
description: Prepare or audit P2P report collections for retrieval, supervised fine-tuning and evaluation. Use for PDF intake, consent, redaction, splitting by project, workbook validation and preventing leakage.
---

# Prepare evidence for a specific use

1. Inventory each file with an opaque file ID and project ID, source record, program, cohort, edition, evidence of acceptance and permission for each use. Public availability and acceptance are separate from consent. Keep uncertain items on hold. Document cloud processing separately.
2. Preserve the original privately. Check extracted text against page images, especially scans, captions and table rows. Remove student and supervisor identifiers, signatures, credentials, metadata and personal details in screenshots from derivatives. Review redaction visually. Track derived IDs and deletion obligations.
3. Group revisions, appendices, translated versions, team submissions and derived examples under one project ID. Review exact and near duplicates before assigning Build, Development or Blind test. Assign the entire family together and report counts by program. Keep test keys, reference answers and evaluation reports out of training and retrieval. Reserve blind families until the final comparison.
4. For retrieval, chunk cleared material by heading with source, page, scope and version. For training, prepare reviewed input/evidence/target examples from cleared Build projects. Prefer behaviors such as clarifying a contradiction. Avoid memorizing student prose. For evaluation, store minimal inputs separately from expected behaviors and disqualifying errors.
5. Treat the previously reviewed IC-01 image colorization case as development only. Its limited-context examples measure evidence use. Do not count them as unseen projects or retrieval tests.

## Preflight the intake workbook

Use [the audit helper](scripts/audit_intake.py) for a UTF-8 CSV export of the P2P workbook's Intake sheet. It accepts the title rows. Use the whole inventory so cross-split conflicts are visible.

```sh
python3 .agents/skills/p2p-datasets/scripts/audit_intake.py intake.csv --purpose rag
python3 .agents/skills/p2p-datasets/scripts/audit_intake.py intake.csv --purpose training --cloud
python3 .agents/skills/p2p-datasets/scripts/audit_intake.py intake.csv --purpose evaluation --split Development
```

The helper checks every active row in the selected split for that purpose, so mixed-use inventories can produce exclusions. It prints row numbers and counts only. Inspect flagged rows individually. It cannot verify consent evidence, identify undisclosed duplicates or inspect actual redactions. Never change a permission just to pass the check.
