#!/bin/zsh
# B2 pairs / trios on a reduced pool of 6 skills (15 pairs, 480 character + pair trios). zsh docs/design/b2/run-combos.sh
cd "$(dirname "$0")/../../.." || exit 1
POOL=mailo,thoikhong,kimdan,dinhthan,thienco,sucdia
T='{"mortOn":true,"aucOn":true,"loanOn":true,"mode":"team"}'
S=24122604
cmds=(
"node balance/skillreport.js --board tycoon-hex --games 24000 --seed $S --players 2-6 --skills $POOL --lift 0 --run-id b2-combo-hex-solo"
"node balance/skillreport.js --board tycoon2:square --games 24000 --seed $S --players 2-4 --skills $POOL --lift 0 --run-id b2-combo-sq-solo"
"node balance/skillreport.js --board tycoon-hex --games 12000 --seed $S --players 4 --opts '$T' --skills $POOL --lift 0 --run-id b2-combo-hex-team4"
"node balance/skillreport.js --board tycoon2:square --games 12000 --seed $S --players 4 --opts '$T' --skills $POOL --lift 0 --run-id b2-combo-sq-team4"
)
mkdir -p balance/runs/_b2logs
for c in "${cmds[@]}"; do ( s=$(date +%s); nice -n 10 zsh -c "$c" >/dev/null 2>>balance/runs/_b2logs/err3.log; echo "$(( $(date +%s)-s ))s :: $c" >> balance/runs/_b2logs/times3.log ) & done
wait
