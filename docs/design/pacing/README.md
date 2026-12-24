# Pacing study: index

Owner question: too few skill uses in a game of up to 40 rounds, some skills too weak, how to make the late game faster. Study, decisions and harness of 2026-12-24.

**STATUS: all numbers were measured on engine `5501455`** (before P1 / P1b merged the recharge cadence, before ENG-1..ENG-3 and the V5a bot change; the cadence was emulated by `tools/pace.js --recharge`). They are **superseded by the P6 re-measurement**. The decisions (`decisions.md`) stand; the numbers are history. Not re-runnable bit for bit on the current engine: P1 / P1b (the engine now has `per: 'recharge'` natively; the emulation would double count), FB1, P5, and the ENG-3/4/5 skills change every lift, activation and length number.

## Files

| File | What it is |
|---|---|
| `analysis.md` | Baseline measurement: activations per game, skill impact (paired lift), tempo. |
| `proposals.md` | Options (cadence, impact, late game, package) with measured effects. |
| `decisions.md` | Approver decisions: Round 1 (cadence, values, guards), Round 2 (length, guards G5/G6/G9/G10, plan), Round 3 (tietlo: no clamp, G10 (c) restated by damage class c1/c2/c3). Cited by `balance/HISTORY.md`, `docs/design/team-skills.md`, `docs/design/skills-engine-integration.md` (§9.12, P1b note), `docs/design/b2/decisions.md`. |
| `p0-report.md` | P0: decided cadence in the harness, guards, length levers, thienco, late scaling. |
| `p0b-report.md` | P0b: win target "Chuẩn" against "Cao", G10, X73. |
| `data/*.md`, `data/*.csv` | Generated tables (see `tools/make-data.sh`). `data/p0b-tables.md` is regenerated with `tools/p0b-tables.js` (G10 (c) by damage class, Round 3). |
| `data/p0b-raw/` | Per game and per hit CSV, `lifts.json`, run manifest of the 16 P0b runs (6.5 MB, kept in full; under the 20 MB limit). The full `pace.jsonl` (about 300 MB) is NOT kept; it is git-ignored under `balance/runs/`. |
| `tools/` | Harness. `pace.js` (runner), `aggregate.js`, `liftsummary.js`, `compare.js`, `impact-table.js`, `length-table.js`, `p0-*.js`, `p0b-tables.js` (tables), `protos.js` (patched engine copies), `run-*.sh` (run recipes), `make-data.sh`. |
| `balance/config/candidates/pace-*.json` | Lab candidates used by the runs (hoathach 12%, uses 2/3, impact, pack). |

## How to re-run

All scripts use repo-relative paths (`ROOT` = repo root, scripts `cd` to it); run from anywhere.

- Runs: `zsh docs/design/pacing/tools/run-p0b.sh` (also `run-measure.sh`, `run-lift.sh`, `run-proposals.sh`, `run-p0.sh`, `run-length.sh`, `run-scale.sh`, `run-g.sh`). Output goes to `balance/runs/<run-id>/pace.jsonl` (git-ignored). `G=`, `PAR=`, `FILTER=` as documented in each script.
- Tables: `node docs/design/pacing/tools/p0b-tables.js [--csv docs/design/pacing/data/p0b-raw] > docs/design/pacing/data/p0b-tables.md`. This reads `balance/runs/pace-b-*/pace.jsonl`, so it needs the runs above (the raw CSVs alone are not enough). Without the runs it prints "runs missing".
- Patched engine copies (`protos.js`, option `--proto`): built at run time from the CURRENT `tycoon-hex/engine.js`, `tycoon2/engine.js`, `tycoon-skills/skills.js` into `$TMPDIR/pacing-proto/<hash>/` (hash of the spec + engine size). Nothing to prepare by hand; delete that directory to force a rebuild. The patch anchors are string matches: if an engine edit moves an anchor, `protos.js` throws "anchor found N times" and has to be updated. On the current engine the `lever` proto and `--recharge` still run (smoke-tested, 20 games), but the results are not comparable with the reports.
- The recipes (seeds, flags) are in the commands of `p0b-report.md` section 0 and in the head of each `run-*.sh`.

## Status of the open items

- G10 (c): restated in Round 3 (c1 tauhoa `rentMult <= 1.2`, at most 2% of the hits over 15% and max <= 20%; c2 tietlo `cutRate <= 0.5`, share reported not gated; c3 none yet, engine clamp mandatory with the first such skill). The Lab candidate check that refuses `rentMult > 1.2` / `cutRate > 0.5` without a clamp is to be added in P6.
- Owner question O5 (cap Chặn Lương at 15% of assets): open, default keep.
- P6: re-measure everything on the merged engine, then replace the numbers in these reports.
