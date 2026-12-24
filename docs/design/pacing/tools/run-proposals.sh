#!/bin/zsh
# Pacing study, part 3: the proposals measured on fresh seeds (24122803). Run from the repo root. At most 6 processes, niced, one thread each.
#   A = skill cadence (harness recharge in pace.js + `uses` as the cap), B = impact (candidate files), C = late-game acceleration (prototype engine patches, tools/protos.js)
#   zsh docs/design/pacing/tools/run-proposals.sh            both parts;  PART=AB or PART=C;  G=2500 games per cell for A / B (with the paired lift), GC=3000 for C
cd "$(dirname "$0")/../../../.." || exit 1
S=${SEED:-24122803}; G=${G:-2500}; GC=${GC:-3000}; PART=${PART:-ABC}
CAND=balance/config/candidates
typeset -A CELL; CELL=( hexS "--board tycoon-hex --players 4-6" sqS "--board tycoon2:square --players 4" hexT4 "--board tycoon-hex --players 4 --opts '{\"mode\":\"team\"}'" )
typeset -A AB
AB=(
 base ""
 A1 "--recharge '{\"every\":8}'"
 A2 "--recharge '{\"every\":6}' --balance $CAND/pace-uses-2.json"
 A3 "--recharge '{\"every\":10,\"lateFrom\":20,\"lateEvery\":5}' --balance $CAND/pace-uses-2.json"
 A4 "--recharge '{\"every\":1000,\"refillAt\":[15,25]}'"
 A5 "--balance $CAND/pace-uses-3.json"
 B1 "--balance $CAND/pace-impact-mod.json"
 B2 "--balance $CAND/pace-impact-bold.json"
 PKmin "--recharge '{\"every\":8,\"lateFrom\":20,\"lateEvery\":4}' --balance $CAND/pace-impact-mod.json --proto '{\"rent\":{\"from\":20,\"step\":0.1,\"cap\":3},\"leaderTax\":{\"from\":15,\"rate\":0.1,\"gap\":1.25}}'"
 PKrec "--recharge '{\"every\":8,\"lateFrom\":20,\"lateEvery\":4}' --balance $CAND/pace-pack-min.json --proto '{\"rent\":{\"from\":20,\"step\":0.1,\"cap\":3},\"leaderTax\":{\"from\":15,\"rate\":0.1,\"gap\":1.25}}'"
 PKcad "--recharge '{\"every\":8,\"lateFrom\":20,\"lateEvery\":4}' --balance $CAND/pace-pack-min.json"
 PKbold "--recharge '{\"every\":6,\"lateFrom\":18,\"lateEvery\":3}' --balance $CAND/pace-pack-bold.json --proto '{\"rent\":{\"from\":15,\"step\":0.15,\"cap\":4},\"leaderTax\":{\"from\":15,\"rate\":0.1,\"gap\":1.25},\"comeback\":{\"from\":10,\"poorMult\":1.5,\"below\":0.8}}'"
 AB "--recharge '{\"every\":8}' --balance $CAND/pace-impact-mod.json"
)
typeset -A CC
CC=(
 c0 ""
 c1 "--proto '{\"rent\":{\"from\":20,\"step\":0.1,\"cap\":3}}'"
 c2 "--proto '{\"rent\":{\"from\":15,\"step\":0.15,\"cap\":4}}'"
 c3 "--proto '{\"salary\":{\"from\":15,\"step\":-0.05,\"min\":0.3}}'"
 c4 "--proto '{\"events\":{\"every\":3,\"chance\":1}}'"
 c5 "--proto '{\"comeback\":{\"from\":10,\"poorMult\":1.5,\"below\":0.8}}'"
 c6 "--max-round 30 --proto '{\"rent\":{\"fromEnd\":8,\"flat\":2},\"tax\":{\"fromEnd\":8,\"flat\":2}}'"
 c7 "--proto '{\"rent\":{\"from\":20,\"step\":0.1,\"cap\":3},\"comeback\":{\"from\":10,\"poorMult\":1.5,\"below\":0.8},\"events\":{\"every\":3,\"chance\":1}}'"
 c8 "--proto '{\"landmark\":{\"from\":25,\"need\":5}}'"
 c10 "--proto '{\"leaderTax\":{\"from\":15,\"rate\":0.1,\"gap\":1.25}}'"
 c11 "--proto '{\"rent\":{\"from\":20,\"step\":0.1,\"cap\":3},\"leaderTax\":{\"from\":15,\"rate\":0.1,\"gap\":1.25}}'"
 c12 "--proto '{\"rent\":{\"from\":15,\"step\":0.15,\"cap\":4},\"leaderTax\":{\"from\":15,\"rate\":0.1,\"gap\":1.25},\"comeback\":{\"from\":10,\"poorMult\":1.5,\"below\":0.8}}'"
 c13 "--proto '{\"leaderTax\":{\"from\":10,\"rate\":0.2,\"gap\":1.2}}'"
 c9 "--proto '{\"rent\":{\"from\":20,\"step\":0.1,\"cap\":3},\"salary\":{\"from\":20,\"step\":-0.05,\"min\":0.3}}'"
)
cmds=()
if [[ $PART == *AB* ]]; then for v in ${(k)AB}; do for c in ${(k)CELL}; do
  cmds+=("node docs/design/pacing/tools/pace.js ${CELL[$c]} --max-round 40 --games $G --seed $S --workers 1 --lift 1 --no-eval 1 ${AB[$v]} --run-id pace-${PFX:-p}-$v-$c"); done; done; fi
if [[ $PART == *C* ]]; then for v in ${(k)CC}; do for c in ${(k)CELL}; do
  mr="--max-round 40"; [[ ${CC[$v]} == *--max-round* ]] && mr=""
  cmds+=("node docs/design/pacing/tools/pace.js ${CELL[$c]} $mr --games $GC --seed $S --workers 1 --no-eval 1 ${CC[$v]} --run-id pace-p-$v-$c"); done; done; fi
[[ -n $FILTER ]] && cmds=(${(M)cmds:#*${~FILTER}*})
mkdir -p balance/runs/_pacelogs
run1() { local st=$(date +%s); nice -n 10 zsh -c "$1" >> balance/runs/_pacelogs/out.log 2>>balance/runs/_pacelogs/err.log; echo "$(( $(date +%s)-st ))s :: $1" >> balance/runs/_pacelogs/times.log; }
for c in "${cmds[@]}"; do
  while (( $(jobs -r | wc -l) >= 6 )); do sleep 1; done
  run1 "$c" &
done
wait
