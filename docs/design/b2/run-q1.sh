#!/bin/zsh
# Q1 precondition: paired skills-OFF comparison of banker-rate-25 (B) against the defaults (A), per table kind, Solo, fresh seed 24122810.
#   zsh docs/design/b2/run-q1.sh [phase]   (phase 1 = all-strategic tables, the decisive ones; phase 2 = mixed and builtin tables, context)
# At most 4 single-thread processes at a time, all niced.
cd "$(dirname "$0")/../../.." || exit 1
J=4; SEED=24122810; G=4000
CAND=balance/config/candidates/banker-rate-25.json   # moved to candidates/applied/ when Q1 was merged; a replay needs the engine before that commit (default 0.05)
Q=docs/design/b2/q1-run.js
mkdir -p balance/runs/_q1logs
phase=${1:-1}
kinds=(all-strategic); [[ $phase == 2 ]] && kinds=(mixed all-builtin)
cmds=()
for k in $kinds; do
  for cell in "tycoon-hex:2-6:hex" "tycoon2:square:2-4:sq"; do
    board=${cell%%:2-*}; r=${cell#$board:}; players=${r%%:*}; tag=${r#*:}
    cmds+=("node $Q --policy $k --board $board --games $G --seed $SEED --players $players --run-id q1-$k-$tag-A")
    cmds+=("node $Q --policy $k --board $board --games $G --seed $SEED --players $players --balance $CAND --run-id q1-$k-$tag-B")
  done
done
for c in $cmds; do
  while (( $(jobs -r | wc -l) >= J )); do sleep 2; done
  { start=$(date +%s); nice -n 10 zsh -c "$c" >/dev/null 2>>balance/runs/_q1logs/err.log; echo "$(( $(date +%s)-start ))s :: $c" >> balance/runs/_q1logs/times.log; } &
done
wait
for k in $kinds; do for tag in hex sq; do
  nice -n 10 node balance/compare.js --a balance/runs/q1-$k-$tag-A --b balance/runs/q1-$k-$tag-B --compare-id q1-cmp-$k-$tag > balance/runs/_q1logs/cmp-$k-$tag.txt 2>>balance/runs/_q1logs/err.log
done; done
