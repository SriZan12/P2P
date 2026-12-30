# Step 3.4A · Read-only board validation

The [validation template](../.github/workflows/board-validate.yml.disabled) and
[sync template](../.github/workflows/board-sync.yml.disabled) are both disabled.
The validator has no path to the sync script. It accepts no dispatch inputs.
No setup step here enables either workflow or starts prototype development.

## What the checks establish

| Evidence | What it establishes | What remains unverified |
| --- | --- | --- |
| Offline tests | Synthetic success and failure cases exercise the Python entry point. Static checks inspect the templates. | GitHub's schema, expression evaluation, environment settings and live access. |
| A future successful run in one environment | The supplied lane matched. The credential could read the expected viewer, private open project #1 and linked repository at the time of the query. | Secret source, exact scopes, expiration, exposure history and continued access. |
| Returned board metadata | The single-select Status field has the six [expected options](board-sync.md#one-way-behavior) in order with distinct IDs. One `P2P workflow` board view groups by that field. | Visible or hidden columns, filters, card contents and other automations. |
| `viewerCanUpdate=true` | GitHub reports update permission. False, missing or ambiguous values fail validation. | Successful writes, actual issue access, transition behavior and synchronization. |

## Execution boundaries

- A future manual dispatch would require the owner's first attempt on the original
  `SriZan12/P2P` repository's default `main` branch, with matching revision and
  workflow SHA. The separate opt-in `P2P_BOARD_VALIDATION_ENABLED` must be `true`.
  The existing `P2P_BOARD_SYNC_ENABLED` must be unset or `false`.
- The first job has no permissions or environment. Each fixed matrix job uses
  `contents: read` for pinned checkout. Only the final step references the project
  secret. The script checks the supplied context and lane before reading it.
- Each lane makes at most one HTTPS POST to GitHub's GraphQL endpoint with one
  fixed metadata query. There are no mutations, issue or item queries, redirects,
  retries, artifacts or raw response logs. HTTP failures, GraphQL errors, malformed
  or oversized responses, incomplete lists and mismatches stop validation. Lists
  over 100 repositories or views require separate review.
- Public output uses fixed messages. Keep debugging off. GitHub can still record
  workflow runs, environment deployments and approval activity. A job-only rerun
  can prompt for approval before the first step rejects it. Reject such prompts.

## Review before any live use

1. Resolve any credential exposure concern privately. Check expiry and scope.
   Verify both environments are restricted to `main`, with the exact lane variable
   and environment-only secret described in the [sync plan](board-sync.md).
   Rule out repository or organization fallbacks. Inspect reviewer and bypass rules.
2. Activation would need separate approval and a reviewed change to the validation
   filename and its disabled-state tests. Keep synchronization disabled. Inspect the
   dispatched revision and both job results. A skipped, pending or failed lane
   leaves validation incomplete. Observe the founder approval wait and decision
   separately. A matching lane string cannot prove enforcement.
3. Clear the validation opt-in and cancel queued, waiting and running jobs when
   stopping. A run may retain the variables from dispatch. Restore the inactive
   filename and test expectations when retiring the check. Any live write test
   needs separate approval.

## Offline reproduction

With Python 3.11+ and PyYAML already installed, run from the repository root.

```sh
python3 -B -m unittest discover -s workflow -p 'test_*.py' -v
```

The [validator tests](test_board_validate.py) supply a synthetic job dictionary and
mock HTTPS. They need no tokens, GitHub login or network connection.
