# GitHub board synchronization · review draft

The [template](../.github/workflows/board-sync.yml.disabled) has an inactive extension. It also requires an explicit opt-in. This change does not start the prototype. The existing CI can discover the [offline tests](test_board_sync.py) without a secret.

## One-way behavior

The source is a public issue in `SriZan12/P2P`. Only the owner’s `issues.opened` with Backlog and `issues.labeled` with a stage label qualify. The destination is the linked, private, open user project #1. Its single-select Status must have these exact options in order.

| Sole stage label | Status | Environment |
| --- | --- | --- |
| `stage: backlog` | Backlog | p2p-board |
| `stage: ready` | Ready | p2p-board |
| `stage: in progress` | In progress | p2p-founder |
| `stage: verification` | Verification | p2p-board |
| `stage: founder review` | Founder review | p2p-board |
| `stage: done` | Done | p2p-founder |

- Begin with Backlog. Replace the old stage in one edit or remove it before applying the new label. Keep exactly one stage. `blocked` is independent. Missing, stale, conflicting or unknown stages cannot move a card.
- Follow the [operating guide](README.md#2-track-a-task). Advance one step, return unfinished work to Backlog, or send Verification or Founder review back to In progress for repair. Done is terminal. Closing an issue, merging a PR or passing CI never grants approval.
- Only the project membership and Status of the triggering issue can change. There is no issue write, reverse sync, automatic backfill, timer, pull request, comment, dispatch or removal trigger. Removing a label alone leaves the card in place. Private drafts and the local SQLite tracker stay independent.

## Trust boundary and future prerequisites

No setup below has been applied. Activation, credential handling and a controlled live test require separate authorization.

1. Verify the repository and owner IDs against the template. Review and protect changes to main, workflows and `workflow/board_sync.py`. Only trusted owner events and owner reruns on main qualify. A bot with a different identity will be skipped. Anyone can open a public issue with the template’s default label, so outside submissions need deliberate owner labeling.
2. Before enabling, configure **both** named GitHub Actions environments for the main branch only. Set each environment's `P2P_BOARD_LANE` variable to its exact environment name. Require the founder as reviewer for `p2p-founder` and disallow bypass where available. For a sole reviewer who triggers their own runs, GitHub must allow self-review. A missing environment can be auto-created without protections. The script checks the lane, but cannot verify reviewer settings.
3. Use the environment secret name `P2P_PROJECT_TOKEN` in both environments. Never define this name or the lane variable at repository or organization level, where they could act as fallbacks. The proposed classic `project` scope is broad across accessible projects. The fixed target and reviewer gate depend on trusted code. They do not constrain the token itself. The existing token expires **30 days after issuance**. Plan rotation in both environments before expiration and recheck coverage through day 60. Never put a value in code, a command line, an issue, logs or chat.
4. The default workflow permissions are empty. Only this job receives `contents: read` for the pinned checkout and `issues: read` for current issue labels. Only the Python step receives the project secret. It uses the GitHub GraphQL endpoint with fixed queries and variables. The personal credential can read membership and Status IDs across the issue’s visible projects. The script filters by project ID and updates only project #1. No repository write scope is requested.
5. Review other writers before activation. GitHub Projects built-in workflows such as setting Done on issue closure or assigning a default status on addition can bypass review or race this mirror. Resolve conflicts before enabling. GitHub environment checks may create deployment records. This job does not publish an application.
6. For a later approved rollout, review the exact diff, remove the `.disabled` suffix on main and opt in with repository variable `P2P_BOARD_SYNC_ENABLED=true` only when ready. Verify the protections and read access, then use an explicitly approved synthetic issue to confirm addition, moves, approval waits, duplicate handling and readback.

## Founder decisions and privacy

Before approving In progress, confirm authorization and owner or repair evidence. Before approving Done, verify founder acceptance, integration and a recorded lesson. The operator must verify evidence, the single-active-task rule and repair budget. An account identity alone cannot distinguish a human from Codex using that account.

Issue titles, bodies, labels, run metadata, logs and approval surfaces can be public. Use public-safe work only. A private destination does not make a source issue private. The script neither executes nor displays issue text, project titles, raw API errors or credentials. Keep runner debugging off. There are no uploaded artifacts.

## Failure handling and rollback

- Runs serialize per issue. GitHub can replace pending runs. The script checks the current issue and its node ID before writes, verifies the card after changes and stops on unexpected state. A matching card is a no-op. Existing archived or duplicate cards and incomplete pages (over 100 labels, linked repositories or project memberships) require manual review.
- Transient reads get at most three attempts. Mutations are never automatically retried. GitHub writes and label changes are not atomic. A timeout, race or delayed read can leave a partial change. Inspect the actual state privately, then rerun the matching trusted event or reapply the sole correct label. Restore any skipped intermediate stage first. No card is deleted on failure.
- To stop future sync, clear the opt-in, cancel pending and active runs and retire the workflow or restore its inactive suffix. Remove environment secrets when retiring it. Reconcile prior changes manually. A rollback does not undo board history.

## Offline checks

Run `python3 -B -m unittest discover -s workflow -p 'test_*.py' -v` from the repository root with Python 3.11+ and PyYAML. Fixtures model GitHub responses and check the template structure. They cannot establish live GraphQL compatibility, token scope, actual runner conditions, environment review enforcement or delivery timing.
