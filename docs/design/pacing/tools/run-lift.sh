#!/bin/zsh
# Pacing study, part 2: paired lift of every skill at 40 rounds (balance/skillreport.js --lift all). Run from the repo root. At most 5 processes, niced.
cd "$(dirname "$0")/../../../.." || exit 1
S=24122802
TEAM='{"mode":"team"}'
R="node balance/skillreport.js --seed $S --max-round 40 --lift all"
cmds=(
 "$R --board tycoon-hex --games 4000 --players 4-6 --run-id pace-lift-hex-solo-L"
 "$R --board tycoon2:square --games 4000 --players 4 --run-id pace-lift-sq-solo-L"
 "$R --board tycoon-hex --games 3000 --players 4 --opts '$TEAM' --run-id pace-lift-hex-team4-L"
 "$R --board tycoon-hex --games 3000 --players 6 --opts '$TEAM' --run-id pace-lift-hex-team6-L"
 "$R --board tycoon2:square --games 3000 --players 4 --opts '$TEAM' --run-id pace-lift-sq-team4-L"
)
[[ -n $FILTER ]] && cmds=(${(M)cmds:#*${~FILTER}*})
mkdir -p balance/runs/_pacelogs
run1() { local st=$(date +%s); nice -n 10 zsh -c "$1" >> balance/runs/_pacelogs/out.log 2>>balance/runs/_pacelogs/err.log; echo "$(( $(date +%s)-st ))s :: $1" >> balance/runs/_pacelogs/times.log; }
for c in "${cmds[@]}"; do
  while (( $(jobs -r | wc -l) >= 5 )); do sleep 1; done
  run1 "$c" &
done
wait
