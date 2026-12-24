#!/bin/zsh
# P0 part 2: LENGTH LEVERS (owner: median game should end around round 33-35). Patched engine copies live in /tmp/pacing-proto (tools/protos.js), nothing in the repo changes.
#   zsh docs/design/pacing/tools/run-length.sh      SEED=24122903 G=2500; cells hex Solo 4-6, square Solo 4, hex Team 4; skills ON (random picks); 40-round limit unless the lever is the limit
cd "$(dirname "$0")/../../../.." || exit 1
S=${SEED:-24122903}; G=${G:-2500}; CAND=balance/config/candidates
typeset -A CELL; CELL=( hexS "--board tycoon-hex --players 4-6" sqS "--board tycoon2:square --players 4" hexT4 "--board tycoon-hex --players 4" )
typeset -A OPT; OPT=( hexS '{}' sqS '{}' hexT4 '{"mode":"team"}' )
HO="--balance $CAND/pace-hoathach-12.json"
V1R='{"every":8,"lateFrom":20,"lateEvery":4,"classes":[{"ids":["dinhthan","phongan","phongtoa","diavong"],"every":10,"lateEvery":5}]}'
typeset -A LV
LV=(
 l00 ""
 l01 "--no-skills 1"
 l02 "--recharge '$V1R' $HO"
 l10 "--proto '{\"lever\":{\"landmarkAdd\":1}}'"
 l11 "--proto '{\"lever\":{\"landmarkAdd\":2}}'"
 l12 "--proto '{\"lever\":{\"groupAdd\":1}}'"
 l13 "--proto '{\"lever\":{\"landmarkAdd\":1,\"groupAdd\":1}}'"
 l20 "--proto '{\"lever\":{\"salaryMult\":0.67}}'"
 l21 "--proto '{\"lever\":{\"salaryMult\":1.5}}'"
 l30 "--proto '{\"lever\":{\"cashMult\":1.5}}'"
 l31 "--proto '{\"lever\":{\"cashMult\":0.75}}'"
 l40 "--proto '{\"lever\":{\"taxRate\":0.05}}'"
 l41 "--proto '{\"lever\":{\"taxRate\":0.2}}'"
 l50 "--proto '{\"rent\":{\"from\":0,\"flat\":0.8}}'"
 l51 "--proto '{\"rent\":{\"from\":0,\"flat\":1.25}}'"
 l60 "--loan-off 1"
 l61 "--mort-off 1"
 l70 "--max-round 60"
 l80 "--proto '{\"lever\":{\"landmarkAdd\":1},\"rent\":{\"from\":0,\"flat\":0.9}}'"
 l81 "--proto '{\"lever\":{\"landmarkAdd\":1,\"cashMult\":1.25}}'"
 l82 "--proto '{\"lever\":{\"landmarkAdd\":2},\"rent\":{\"from\":0,\"flat\":0.8}}'"
 m1 "--proto '{\"lever\":{\"landmarkAdd\":1,\"groupAdd\":1,\"cashMult\":0.85}}'"
 m2 "--proto '{\"lever\":{\"landmarkAdd\":2,\"groupAdd\":1}}'"
 m3 "--proto '{\"lever\":{\"landmarkAdd\":1,\"cashMult\":0.75}}'"
 m5 "--recharge '$V1R' $HO --proto '{\"lever\":{\"landmarkAdd\":1,\"groupAdd\":1}}'"
 m6 "--recharge '$V1R' $HO --proto '{\"lever\":{\"landmarkAdd\":2,\"groupAdd\":1}}'"
 m7 "--no-skills 1 --proto '{\"lever\":{\"landmarkAdd\":1,\"groupAdd\":1}}'"
 m8 "--no-skills 1 --proto '{\"lever\":{\"landmarkAdd\":2,\"groupAdd\":1}}'"
)
cmds=()
for v in ${(k)LV}; do for c in ${(k)CELL}; do
  o=${OPT[$c]}; x="${LV[$v]}"
  [[ $x == *--loan-off* ]] && { o=${o/\{\}/\{\"loanOn\":false\}}; [[ $o == *team* ]] && o='{"mode":"team","loanOn":false}'; x=""; }
  [[ $x == *--mort-off* ]] && { o=${o/\{\}/\{\"mortOn\":false\}}; [[ $o == *team* ]] && o='{"mode":"team","mortOn":false}'; x=""; }
  mr="--max-round 40"; [[ $x == *--max-round* ]] && mr=""
  cmds+=("node docs/design/pacing/tools/pace.js ${CELL[$c]} --opts '$o' $mr --games $G --seed $S --workers 1 --no-eval 1 $x --run-id pace-len-$v-$c"); done; done
[[ -n $FILTER ]] && cmds=(${(M)cmds:#*${~FILTER}*})
mkdir -p balance/runs/_pacelogs
run1() { local st=$(date +%s); nice -n 10 zsh -c "$1" >> balance/runs/_pacelogs/out.log 2>>balance/runs/_pacelogs/err.log; echo "$(( $(date +%s)-st ))s :: $1" >> balance/runs/_pacelogs/times.log; }
for c in "${cmds[@]}"; do while (( $(jobs -r | wc -l) >= 6 )); do sleep 1; done; run1 "$c" & done
wait
