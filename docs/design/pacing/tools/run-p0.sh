#!/bin/zsh
# P0 (decisions.md §3): the DECIDED cadence in the harness. Run from the repo root: zsh docs/design/pacing/tools/run-p0.sh   (SEED=24122901 G=2500)
# Variants: base | HO hoathach 12% only | U84 uniform 8/4 + hoathach | V1 decided v1: 8/4, control class 10/5 + hoathach | TC63 V1 + thienco 6/3 | TK63 V1 + Đổi Vận on the recharge kind 6/3
# Cells: hex Solo 4-6, square Solo 4, hex Team 4, square Team 4, hex Team 6. At most 6 processes, nice, one thread each.
cd "$(dirname "$0")/../../../.." || exit 1
S=${SEED:-24122901}; G=${G:-2500}; CAND=balance/config/candidates
CTL='"classes":[{"ids":["dinhthan","phongan","phongtoa","diavong"],"every":10,"lateEvery":5}]'
typeset -A CELL; CELL=( hexS "--board tycoon-hex --players 4-6" sqS "--board tycoon2:square --players 4" hexT4 "--board tycoon-hex --players 4 --opts '{\"mode\":\"team\"}'" sqT4 "--board tycoon2:square --players 4 --opts '{\"mode\":\"team\"}'" hexT6 "--board tycoon-hex --players 6 --opts '{\"mode\":\"team\"}'" )
typeset -A V
V=(
 base ""
 HO "--balance $CAND/pace-hoathach-12.json"
 U84 "--recharge '{\"every\":8,\"lateFrom\":20,\"lateEvery\":4}' --balance $CAND/pace-hoathach-12.json"
 V1 "--recharge '{\"every\":8,\"lateFrom\":20,\"lateEvery\":4,$CTL}' --balance $CAND/pace-hoathach-12.json"
 TC63 "--recharge '{\"every\":8,\"lateFrom\":20,\"lateEvery\":4,\"classes\":[{\"ids\":[\"dinhthan\",\"phongan\",\"phongtoa\",\"diavong\"],\"every\":10,\"lateEvery\":5},{\"ids\":[\"thienco\"],\"every\":6,\"lateEvery\":3}]}' --balance $CAND/pace-hoathach-12.json"
 W7 "--recharge '{\"every\":7,\"lateFrom\":20,\"lateEvery\":3,\"classes\":[{\"ids\":[\"dinhthan\",\"phongan\",\"phongtoa\",\"diavong\"],\"every\":9,\"lateEvery\":4}]}' --balance $CAND/pace-hoathach-12.json"
 TK63 "--recharge '{\"every\":8,\"lateFrom\":20,\"lateEvery\":4,$CTL,\"lap\":{\"ids\":[\"thoikhong\"],\"every\":6,\"lateFrom\":20,\"lateEvery\":3}}' --balance $CAND/pace-hoathach-12.json"
)
cmds=()
for v in ${(k)V}; do for c in ${(k)CELL}; do
  cmds+=("node docs/design/pacing/tools/pace.js ${CELL[$c]} --max-round 40 --games $G --seed $S --workers 1 --lift 1 --no-eval 1 ${V[$v]} --run-id pace-r-$v-$c"); done; done
[[ -n $FILTER ]] && cmds=(${(M)cmds:#*${~FILTER}*})
mkdir -p balance/runs/_pacelogs
run1() { local st=$(date +%s); nice -n 10 zsh -c "$1" >> balance/runs/_pacelogs/out.log 2>>balance/runs/_pacelogs/err.log; echo "$(( $(date +%s)-st ))s :: $1" >> balance/runs/_pacelogs/times.log; }
for c in "${cmds[@]}"; do while (( $(jobs -r | wc -l) >= 6 )); do sleep 1; done; run1 "$c" & done
wait
