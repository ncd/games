#!/bin/zsh
# B2 candidate measurement on hold-out seeds (never used by the baseline): zsh docs/design/b2/run-candidates.sh [phase]
# phase 1 = baselines on the hold-out seeds, phase 2 = candidates against them (balance:compare, and balance:skillreport for the two skill candidates).
# At most 6 single-thread processes at a time, all niced.
cd "$(dirname "$0")/../../.." || exit 1
J=6
HO_OFF=24122690   # skills off (character candidates)
HO_ON=24122691    # skills on (skill candidates)
CH=(banker-rate-35 banker-rate-15 banker-rate-25 phoenix-mult-15 avenger-back-70 wizard-chance-70 police-chance-30 lawyer-fine-450)
SK=(mailo-toll-6 sucdia-max-6)
TEAM='{"mortOn":true,"aucOn":true,"loanOn":true,"mode":"team"}'  # full options: needed when these runs were played (--opts replaced the defaults); since the Lab fix 9b3f1f6 --opts is merged over them and this stays valid
# cell name : board : players : extra opts : games
CELLS=("hexsolo:tycoon-hex:2-6::6000" "sqsolo:tycoon2:square:2-4::6000" "hext4:tycoon-hex:4:team:4000" "hext6:tycoon-hex:6:team:4000" "sqt4:tycoon2:square:4:team:4000")
mkdir -p balance/runs/_b2logs
run1() { local start=$(date +%s); nice -n 10 zsh -c "$1" > /dev/null 2>>balance/runs/_b2logs/err2.log; echo "$(( $(date +%s)-start ))s :: $1" >> balance/runs/_b2logs/times2.log; }
pool() { for c in "$@"; do while (( $(jobs -r | wc -l) >= J )); do sleep 1; done; run1 "$c" & done; wait; }
parse() { IFS=: read -r name board players mode games <<< "$1"; }   # board may contain ':' -> handled below
cmds=()
phase=${1:-1}
cellargs() { # sets name board players opts games from the CELLS entry
  local e=$1; name=${e%%:*}; local r=${e#*:}
  if [[ $r == tycoon2:square:* ]]; then board=tycoon2:square; r=${r#tycoon2:square:}; else board=tycoon-hex; r=${r#tycoon-hex:}; fi
  players=${r%%:*}; r=${r#*:}; local tm=${r%%:*}; games=${r#*:}
  opts=''; [[ $tm == team ]] && opts=$TEAM
}
if [[ $phase == 1 ]]; then
  for e in $CELLS; do cellargs $e
    o=(); [[ -n $opts ]] && o=(--opts "'$opts'")
    cmds+=("node balance/simulate.js --board $board --games $games --seed $HO_OFF --players $players $o --workers 1 --run-id b2-ho-off-$name")
    so='{"mortOn":true,"aucOn":true,"loanOn":true,"skills":true}'; [[ -n $opts ]] && so='{"mortOn":true,"aucOn":true,"loanOn":true,"mode":"team","skills":true}'
    cmds+=("node balance/simulate.js --board $board --games $games --seed $HO_ON --players $players --opts '$so' --workers 1 --run-id b2-ho-on-$name")
    sr=(); [[ -n $opts ]] && sr=(--opts "'$opts'")
    cmds+=("node balance/skillreport.js --board $board --games $((games*5/6)) --seed $HO_ON --players $players $sr --lift all --run-id b2-ho-skills-$name-base")
  done
else
  for e in $CELLS; do cellargs $e
    for cand in $CH; do
      cmds+=("node balance/compare.js --a balance/runs/b2-ho-off-$name --b-balance balance/config/candidates/$cand.json --workers 1 --compare-id b2-cmp-$cand-$name")
    done
    for cand in $SK; do
      cmds+=("node balance/compare.js --a balance/runs/b2-ho-on-$name --b-balance balance/config/candidates/$cand.json --workers 1 --compare-id b2-cmp-$cand-$name")
      sr=(); [[ -n $opts ]] && sr=(--opts "'$opts'")
      cmds+=("node balance/skillreport.js --board $board --games $((games*5/6)) --seed $HO_ON --players $players $sr --lift all --balance balance/config/candidates/$cand.json --run-id b2-ho-skills-$name-$cand")
    done
  done
fi
[[ -n $FILTER ]] && cmds=(${(M)cmds:#*${~FILTER}*})   # optional: replay only the matching commands
print -l -- "${cmds[@]}" > /tmp/b2-cmds-$phase.txt; wc -l /tmp/b2-cmds-$phase.txt
pool "${cmds[@]}"
