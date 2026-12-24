#!/bin/zsh
# P0b (decisions.md R2.6 step 1): the win target "Chuẩn" (today) against "Cao" (hex 7 Landmarks / 3 groups, square 6 / 4) on the P1 cadence, plus X73 (reference only).
# Run from anywhere:  zsh docs/design/pacing/tools/run-p0b.sh      (G=2500; FILTER='glob' runs only the commands that match, e.g. FILTER='*V1C-hexS*')
# Variants: V1S = P1 cadence (default 8/4, control class 10/5, hoathach 12%), target Chuẩn.  V1C = same, target Cao (patched engine copy in /tmp/pacing-proto, `lever` landmarkAdd 1 + groupAdd 1).
#           X73S / X73C = default 7/3, control class 10/5 (+ hoathach), target Chuẩn / Cao.
# Seeds: hex Solo 24122911 and 24122912 (pooled 5,000 games); every other cell 24122913. Every variant of a cell uses the seed of its V1S baseline, so games are paired at table setup.
cd "$(dirname "$0")/../../../.." || exit 1
G=${G:-2500}; CAND=balance/config/candidates
CTL='"classes":[{"ids":["dinhthan","phongan","phongtoa","diavong"],"every":10,"lateEvery":5}]'
R84="--recharge '{\"every\":8,\"lateFrom\":20,\"lateEvery\":4,$CTL}' --balance $CAND/pace-hoathach-12.json"
R73="--recharge '{\"every\":7,\"lateFrom\":20,\"lateEvery\":3,$CTL}' --balance $CAND/pace-hoathach-12.json"
CAO="--proto '{\"lever\":{\"landmarkAdd\":1,\"groupAdd\":1}}'"
typeset -A CELL; CELL=( hexS "--board tycoon-hex --players 4-6" sqS "--board tycoon2:square --players 4" hexT4 "--board tycoon-hex --players 4 --opts '{\"mode\":\"team\"}'" sqT4 "--board tycoon2:square --players 4 --opts '{\"mode\":\"team\"}'" hexT6 "--board tycoon-hex --players 6 --opts '{\"mode\":\"team\"}'" )
typeset -A V; V=( V1S "$R84" V1C "$R84 $CAO" X73S "$R73" X73C "$R73 $CAO" )
jobs_=()  # "variant cell seed suffix"
for v in V1S V1C; do jobs_+=("$v hexS 24122911 -a" "$v hexS 24122912 -b" "$v sqS 24122913 " "$v hexT4 24122913 " "$v hexT6 24122913 " "$v sqT4 24122913 "); done
for v in X73S X73C; do jobs_+=("$v sqS 24122913 " "$v sqT4 24122913 "); done
cmds=()
for j in "${jobs_[@]}"; do set -- ${=j}; v=$1; c=$2; s=$3; sf=$4
  cmds+=("node docs/design/pacing/tools/pace.js ${CELL[$c]} --max-round 40 --games $G --seed $s --workers 1 --lift 1 --no-eval 1 ${V[$v]} --run-id pace-b-$v-$c$sf"); done
[[ -n $FILTER ]] && cmds=(${(M)cmds:#*${~FILTER}*})
mkdir -p balance/runs/_pacelogs
run1() { local st=$(date +%s); nice -n 10 zsh -c "$1" >> balance/runs/_pacelogs/p0b-out.log 2>>balance/runs/_pacelogs/p0b-err.log; echo "$(( $(date +%s)-st ))s :: $1" >> balance/runs/_pacelogs/p0b-times.log; }
for c in "${cmds[@]}"; do while (( $(jobs -r | wc -l) >= ${PAR:-6} )); do sleep 1; done; run1 "$c" & done
wait
