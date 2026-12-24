#!/bin/zsh
# B2 preliminary baseline: every command of part 1. Run from the repo root: zsh docs/design/b2/run-baseline.sh
# At most 6 processes at a time, all niced. Raw runs go to balance/runs (git-ignored). Seeds are documented in baseline-report.md.
cd "$(dirname "$0")/../../.." || exit 1
J=6
# NB: when these runs were played (base d8e09b6) --opts REPLACED the default options of simulate.js, so Team Mode was given all of them (a first batch of
# skills-off Team runs used {"mode":"team"} alone, i.e. without mortgage / auction / loan, and was discarded and played again with the full options).
# Since the Lab fix 9b3f1f6 --opts is MERGED over the defaults; the full options below (same keys, same order) stay valid and give the same games and run dirs.
TEAM='{"mortOn":true,"aucOn":true,"loanOn":true,"mode":"team"}'
SKT='{"mode":"team"}'
cmds=()
HEX_BOARDS=(tycoon-hex tycoon2:hex)
# (a) skills OFF, all-builtin: simulate + report
SEED_A=24122601
for b in tycoon-hex tycoon2:hex tycoon2:square; do
  id=${b//:/-}
  mx=6; [[ $b == tycoon2:square ]] && mx=4
  cmds+=("node balance/simulate.js --board $b --games 6000 --seed $SEED_A --workers 1 --players 2-$mx --run-id b2-off-$id-solo && node balance/report.js balance/runs/b2-off-$id-solo")
  for t in 4 6 8; do
    [[ $b == tycoon2:square && $t != 4 ]] && continue
    cmds+=("node balance/simulate.js --board $b --games 4000 --seed $SEED_A --workers 1 --players $t --opts '$TEAM' --run-id b2-off-$id-team$t && node balance/report.js balance/runs/b2-off-$id-team$t")
  done
done
# (b) skills ON, random picks from the whole wired pool, --lift all
SEED_B=24122602
for b in tycoon-hex tycoon2:hex tycoon2:square; do
  id=${b//:/-}
  mx=6; [[ $b == tycoon2:square ]] && mx=4
  cmds+=("node balance/skillreport.js --board $b --games 5000 --seed $SEED_B --players 2-$mx --lift all --run-id b2-on-$id-solo-builtin")
  for t in 4 6 8; do
    [[ $b == tycoon2:square && $t != 4 ]] && continue
    cmds+=("node balance/skillreport.js --board $b --games 4000 --seed $SEED_B --players $t --opts '$SKT' --lift all --run-id b2-on-$id-team$t-builtin")
  done
done
# mixed tables: builtin + one seat of a Lab personality (Solo), builtin + 2 Team Player seats (Team Mode)
SEED_C=24122603
for b in tycoon-hex tycoon2:hex tycoon2:square; do
  id=${b//:/-}
  mx=6; [[ $b == tycoon2:square ]] && mx=4
  for p in aggressive conservative investor tactical; do
    cmds+=("node balance/skillreport.js --board $b --games 2000 --seed $SEED_C --players 2-$mx --policy builtin --alt $p --alts 1 --lift all --run-id b2-on-$id-solo-mix-$p")
  done
  for t in 4 6 8; do
    [[ $b == tycoon2:square && $t != 4 ]] && continue
    cmds+=("node balance/skillreport.js --board $b --games 2000 --seed $SEED_C --players $t --opts '$SKT' --policy builtin --alt team --alts 2 --lift all --run-id b2-on-$id-team$t-mix-team")
  done
done
[[ -n $FILTER ]] && cmds=(${(M)cmds:#*${~FILTER}*})   # optional: FILTER='*--opts*' replays only the matching commands
print -l -- "${cmds[@]}" > /tmp/b2-cmds.txt
wc -l /tmp/b2-cmds.txt
mkdir -p balance/runs/_b2logs
run1() { local start=$(date +%s); nice -n 10 zsh -c "$1" > /dev/null 2>>balance/runs/_b2logs/err.log; echo "$(( $(date +%s)-start ))s :: $1" >> balance/runs/_b2logs/times.log; }
for c in "${cmds[@]}"; do
  while (( $(jobs -r | wc -l) >= J )); do sleep 1; done
  run1 "$c" &
done
wait
