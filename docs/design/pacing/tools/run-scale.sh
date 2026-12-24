#!/bin/zsh
# P0 part 3: late-game skill scaling prototype + the richest-victim metric. SEED=24122902 G=2500, cells hex Solo, square Solo, hex Team 4, with the paired lift.
cd "$(dirname "$0")/../../../.." || exit 1
S=${SEED:-24122902}; G=${G:-2500}; CAND=balance/config/candidates
typeset -A CELL; CELL=( hexS "--board tycoon-hex --players 4-6" sqS "--board tycoon2:square --players 4" hexT4 "--board tycoon-hex --players 4 --opts '{\"mode\":\"team\"}'" )
V1R='{"every":8,"lateFrom":20,"lateEvery":4,"classes":[{"ids":["dinhthan","phongan","phongtoa","diavong"],"every":10,"lateEvery":5}]}'
typeset -A V
V=(
 base ""
 V1 "--recharge '$V1R' --balance $CAND/pace-hoathach-12.json"
 SC1 "--recharge '$V1R' --balance $CAND/pace-hoathach-12.json --proto '{\"skillScale\":{\"from\":20,\"step\":5,\"x\":0.1,\"cap\":1.5}}'"
 SC2 "--recharge '$V1R' --balance $CAND/pace-hoathach-12.json --proto '{\"skillScale\":{\"from\":20,\"step\":5,\"x\":0.2,\"cap\":2}}'"
 SC3 "--recharge '$V1R' --balance $CAND/pace-hoathach-12.json --proto '{\"skillScale\":{\"from\":20,\"step\":5,\"x\":0.1,\"cap\":1.3}}'"
)
cmds=()
for v in ${(k)V}; do for c in ${(k)CELL}; do
  cmds+=("node docs/design/pacing/tools/pace.js ${CELL[$c]} --max-round 40 --games $G --seed $S --workers 1 --lift 1 --no-eval 1 ${V[$v]} --run-id pace-s-$v-$c"); done; done
[[ -n $FILTER ]] && cmds=(${(M)cmds:#*${~FILTER}*})
mkdir -p balance/runs/_pacelogs
run1() { local st=$(date +%s); nice -n 10 zsh -c "$1" >> balance/runs/_pacelogs/out.log 2>>balance/runs/_pacelogs/err.log; echo "$(( $(date +%s)-st ))s :: $1" >> balance/runs/_pacelogs/times.log; }
for c in "${cmds[@]}"; do while (( $(jobs -r | wc -l) >= 6 )); do sleep 1; done; run1 "$c" & done
wait
