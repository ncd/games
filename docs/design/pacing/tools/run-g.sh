#!/bin/zsh
# P0 part 4: guards G1-G9 for the length candidates (cadence V1 + hoathach + Landmark / group thresholds), same seed as the scale runs (24122902) so pace-s-base is the baseline. 2,500 games with lift.
cd "$(dirname "$0")/../../../.." || exit 1
S=${SEED:-24122902}; G=${G:-2500}; CAND=balance/config/candidates
V1R='{"every":8,"lateFrom":20,"lateEvery":4,"classes":[{"ids":["dinhthan","phongan","phongtoa","diavong"],"every":10,"lateEvery":5}]}'
B="--max-round 40 --games $G --seed $S --workers 1 --lift 1 --no-eval 1 --recharge '$V1R' --balance $CAND/pace-hoathach-12.json"
cmds=(
 "node docs/design/pacing/tools/pace.js --board tycoon-hex --players 4-6 $B --proto '{\"lever\":{\"landmarkAdd\":1,\"groupAdd\":1}}' --run-id pace-g-LG1-hexS"
 "node docs/design/pacing/tools/pace.js --board tycoon2:square --players 4 $B --proto '{\"lever\":{\"landmarkAdd\":2,\"groupAdd\":1}}' --run-id pace-g-LG2-sqS"
 "node docs/design/pacing/tools/pace.js --board tycoon-hex --players 4 --opts '{\"mode\":\"team\"}' $B --proto '{\"lever\":{\"landmarkAdd\":1,\"groupAdd\":1}}' --run-id pace-g-LG1-hexT4"
)
mkdir -p balance/runs/_pacelogs
for c in "${cmds[@]}"; do nice -n 10 zsh -c "$c" >> balance/runs/_pacelogs/out.log 2>>balance/runs/_pacelogs/err.log & done
wait
