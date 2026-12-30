# Step 3.4B · Single-issue Backlog rehearsal

This is a local simulation. [The template](../.github/workflows/board-sync-test.yml.disabled)
has an inactive filename, empty permissions, no checkout and no secret references.
The proposed founder job always fails if reached, even after a rename. It cannot
call the simulator or connect to GitHub. Leave all three board templates disabled.

## What is exercised

[The simulator](board_sync_test.py) passes an in-memory adapter into the existing
`board_sync.synchronize` decision logic. It uses the validator's metadata checks.
It has no live transport, command-line inputs, credential lookup or fallback.
An invented event, job dictionary, approval, clock and memory board supply all data.
The example issue number and node ID in the tests have no authority outside the fixtures.

| Requirement | Rule in the simulation |
| --- | --- |
| Context | Original `SriZan12/P2P` repository and ID, default `main`, matching revision and workflow, first attempt, debugging off. |
| Independent gates | `P2P_BOARD_SYNC_TEST_ENABLED` must equal `true`. `P2P_BOARD_SYNC_ENABLED` and `P2P_BOARD_VALIDATION_ENABLED` must be absent, empty or exactly `false`. |
| One issue | `P2P_BOARD_TEST_ISSUE_NUMBER` is a canonical positive decimal. `P2P_BOARD_TEST_ISSUE_NODE_ID` must match the approved fixture exactly. |
| One event | Founder applies `stage: backlog` on a founder-authored open issue. The only other label is `p2p:sync-test`. Pull requests are excluded. |
| Approval | One simulated founder decision bound to the issue, run ID, SHA and `P2P_BOARD_TEST_EXPIRES_AT` in UTC (`YYYY-MM-DDTHH:MM:SSZ`). Valid from approval until strictly before expiry, at most 15 minutes. |
| Destination | Expected viewer and owner, private open project #1, linked repository, exact Status options and board grouping, reported update permission. No other project membership is allowed in this fixture. |

The YAML describes a preliminary filter and a proposed `p2p-founder` approval
boundary. Only Python exercises the full policy against synthetic records. The
approval is an extra requirement. Backlog retains its ordinary `p2p-board`
routing inside the decision logic. Neither environment is accessed locally.

## Outcomes and recovery

- A new card permits one add attempt and at most one Backlog assignment.
  Recheck the current issue, gates, clock, project, card and identifiers before
  changes. A verified creation requires both operations and a final readback.
  If Status unexpectedly appears during the add, stop for review.
- An existing verified Backlog card is a no-op. A pre-existing blank, duplicate,
  archived, unrelated or differently staged card stops the run.
- A failure before changes returns a fixed rejection. After any attempted change,
  failure returns an uncertain result. Inspect the fixture before continuing.
  There is no automatic retry, deletion, cleanup or rollback. A partial blank card
  cannot be adopted by a subsequent run. The attempt history on the fixture
  prevents another add even after a timeout with no visible card. This history
  lasts only for the lifetime of the in-memory fixture.
- The adapter has no operation for issue edits, other stages, comments, board
  configuration or the local SQLite tracker.

## Offline evidence and limits

With Python 3.11+ and PyYAML already installed, use the repository's unittest
discovery under a network block. The [tests](test_board_sync_test.py) also
intercept sockets and live API helpers. The simulator returns fixed messages.

```sh
python3 -B -m unittest discover -s workflow -p 'test_*.py' -v
```

Fixtures contain extra synthetic identity and pagination fields. The current
live queries do not supply all this evidence. The tests establish no GitHub
schema, credential provenance or validity, approval enforcement, actual access,
event timing, concurrency behavior or atomicity. A reported permission is
insufficient evidence for a write. Never treat a simulation as project progress.

Keep live use on hold. Any future live design needs separate review of the data
source, authentication and replay controls, resolution of credential concerns,
read-only verification of both environments and explicit authorization for
one public-safe synthetic issue. A rename or flag change alone cannot enable it.
