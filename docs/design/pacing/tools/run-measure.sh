#!/bin/zsh
# Pacing study, part 1: activation / impact / tempo runs (pace.js). Run from the repo root: zsh docs/design/pacing/tools/run-measure.sh
# At most 6 processes, all niced, one thread each. Raw runs go to balance/runs (git-ignored); docs/design/pacing/tools/aggregate.js turns them into tables.
cd "$(dirname "$0")/../../../.." || exit 1
S=24122801; G=${G:-3000}
TEAM='{"mode":"team"}'
P="node docs/design/pacing/tools/pace.js --games $G --seed $S --workers 1"
cmds=(
 # all-builtin, long (40 rounds)
 "$P --board tycoon-hex --players 4-6 --max-round 40 --run-id pace-hex-solo-L"
 "$P --board tycoon2:square --players 4 --max-round 40 --run-id pace-sq-solo-L"
 "$P --board tycoon-hex --players 4 --opts '$TEAM' --max-round 40 --run-id pace-hex-team4-L"
 "$P --board tycoon-hex --players 6 --opts '$TEAM' --max-round 40 --run-id pace-hex-team6-L"
 "$P --board tycoon2:square --players 4 --opts '$TEAM' --max-round 40 --run-id pace-sq-team4-L"
 # mid (30 rounds)
 "$P --board tycoon-hex --players 4-6 --max-round 30 --run-id pace-hex-solo-M"
 "$P --board tycoon2:square --players 4 --max-round 30 --run-id pace-sq-solo-M"
 "$P --board tycoon-hex --players 4 --opts '$TEAM' --max-round 30 --run-id pace-hex-team4-M"
 # short (15) and the old default 25, hex Solo only
 "$P --board tycoon-hex --players 4-6 --max-round 15 --run-id pace-hex-solo-S"
 "$P --board tycoon-hex --players 4-6 --max-round 25 --run-id pace-hex-solo-25"
 # skills OFF, long (tempo reference)
 "$P --board tycoon-hex --players 4-6 --max-round 40 --no-skills 1 --run-id pace-hex-solo-L-off"
 "$P --board tycoon2:square --players 4 --max-round 40 --no-skills 1 --run-id pace-sq-solo-L-off"
 # mixed tables (builtin + one personality / two Team Player seats), long
 "$P --board tycoon-hex --players 4-6 --max-round 40 --policy builtin:aggressive --run-id pace-hex-solo-L-mixaggr"
 "$P --board tycoon-hex --players 4-6 --max-round 40 --policy builtin:tactical --run-id pace-hex-solo-L-mixtact"
 "$P --board tycoon2:square --players 4 --max-round 40 --policy builtin:aggressive --run-id pace-sq-solo-L-mixaggr"
 "$P --board tycoon-hex --players 6 --opts '$TEAM' --max-round 40 --policy builtin:team:2 --run-id pace-hex-team6-L-mixteam"
 "$P --board tycoon-hex --players 4 --opts '$TEAM' --max-round 40 --policy builtin:team:2 --run-id pace-hex-team4-L-mixteam"
)
[[ -n $FILTER ]] && cmds=(${(M)cmds:#*${~FILTER}*})
mkdir -p balance/runs/_pacelogs
run1() { local st=$(date +%s); nice -n 10 zsh -c "$1" >> balance/runs/_pacelogs/out.log 2>>balance/runs/_pacelogs/err.log; echo "$(( $(date +%s)-st ))s :: $1" >> balance/runs/_pacelogs/times.log; }
for c in "${cmds[@]}"; do
  [[ $c == \#* ]] && continue
  while (( $(jobs -r | wc -l) >= 6 )); do sleep 1; done
  run1 "$c" &
done
wait
