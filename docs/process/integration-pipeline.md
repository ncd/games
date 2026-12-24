# Integration pipeline (agents -> review -> approval -> merge)

Owner decision 2026-12-23: work is produced by parallel agents in isolated git worktrees, cross-reviewed by independent agents, approved by **Fable 5.2 acting for the owner**, and merged (locally, into `feat/balance-lab`) by the approver/integrator. Development never waits for this: new tasks start while earlier ones are being reviewed. Nothing is ever pushed or deployed by this pipeline.

## Roles
- **Developer agent**: works only in its own worktree (`../games-wt-<name>`, branch `wip/<name>`), leaves changes uncommitted, reports (what changed, tests run, PROVISIONAL choices, what was not verified).
- **Reviewer agent**: independent, read-only, never the author. Runs the relevant tests and small repro scripts, reports ranked findings (blocker / should-fix / nit, file:line, failing scenario, confirmed or plausible) and a verdict per unit (approve / approve with fixes / reject). Output: `/tmp/reviews/<unit>.md` plus the final message.
- **Approver / integrator (Fable 5.2)**: reads the author report and the review, spot-checks claims, decides APPROVE / APPROVE WITH CONDITIONS / REJECT, and on approval applies and commits the unit. Only one integrator works on the repo at a time (one git index).
- **Main session**: dispatches work, keeps development going, relays blockers; owns nothing that needs a human except push / deploy / history rewrite / deleting data.

## Flow per unit (a milestone, a fix group or a batch of skills)
1. Developer finishes in its worktree. Base it on the latest merged state; if it depends on an unmerged unit, base it on a snapshot of that unit (throw-away `wip/*-base` commit, never merged).
2. Cross-review (parallel to new development). A unit with a blocker or should-fix goes back to a developer agent; the fix is a new patch in the same worktree.
3. Approval request to Fable with: milestone name + acceptance criteria and where they are written; scope (worktree/branch/diff, what is merged or not); evidence (commands run, real test output, raw data in the repo, not /tmp); self-assessment per criterion (PASS / PARTIAL / FAIL with numbers); limits, unmeasured parts and owner waivers (quoted); open items and which block; the status line to write in `docs/design/team-skills.md`.
4. On APPROVE: integrate (below). On APPROVE WITH CONDITIONS: integrate if the conditions are about follow-ups, else wait; record each condition as a queued task; the milestone is marked done only when its conditions are confirmed. On REJECT: back to step 2 with the reasons.
5. Integrate: `git apply --check` the developer diff on the current branch, apply it (new untracked files copied), stage exact files; for files that also carry other uncommitted changes build the target blob from `HEAD` with context-checked hunks (`git apply` with context) and `git update-index --cacheinfo`; **never `--unidiff-zero`** (it misplaces hunks). Check `git diff --cached` contains only this unit. Run `node tycoon2/build.js` (must be idempotent) and the risk-based tests of the unit (its own test, golden, legal, and the suites of the code it touches; no repeated full regression). Commit with a Conventional Commit (imperative, body explains why, no AI trailers). Do not amend or rewrite earlier commits; fixes are new commits.
6. After the commit is verified, remove the unit's worktree and `wip/*` branch only if every changed file is byte-identical in `HEAD` (check with `cmp`) and no snapshot is still needed by a later unit. Keep stashes and `backup-*` branches.
7. Update the roadmap status line, the memory notes and the queue; start the next unit.

## Merge order and conflicts
Merge in dependency order (a unit based on a snapshot goes after the units in the snapshot). Several skill batches touch `SKILLS_WIRED`, `botSkillPick` and docs: resolve doc conflicts by keeping both sides (renumber duplicate section numbers); engine hunks must be re-tested after each merge.

## Standing constraints
No push, no deploy, no force operations, no history rewrite, no new dependency, no CI / infra changes without the owner. Hard bot is never tuned to flatter a benchmark. When a skill's params or effect change, update `tycoon-skills/texts.js`, the rules hub, the picker and run `tycoon-skills/test/texts.js` (see docs/design/team-skills.md §8). The owner's decisions are binding (docs/design/team-skills.md D-table, skills-engine-integration.md §8/§9).

## Queue and status
Kept by the main session in the conversation and in the memory note `integration-pipeline`; the approver reads `git log` and `docs/design/team-skills.md` for the truth.
