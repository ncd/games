#!/bin/zsh
# Balance campaign launcher (macOS). Usage: scripts/balance-campaign.sh <pilot|full|stage2|continue|resume|tune|finalize|status|analyze|dry-run> [options]
# Everything after the command goes to balance/campaign.js (see `node balance/campaign.js --help`). Results: balance/runs/campaign-<id>/.
#   scripts/balance-campaign.sh pilot                 2000 games per board, reports the speed and the projected time of the full run
#   scripts/balance-campaign.sh full --id camp1       the real campaign (stage 1 + sanity + paired stage)
#   scripts/balance-campaign.sh continue --id camp1   next stage 2 wave (also: resume after Ctrl-C); exit code 5 = paused after a wave, normal
#   scripts/balance-campaign.sh tune --id camp1 --add-skill hex-solo:thoikhong   adjust between waves;  finalize --id camp1  = report now and close
# Env: BC_NICE (default 10; lower priority so the machine stays usable), BC_NO_CAFFEINATE=1 (let the Mac sleep).
cd "$(dirname "$0")/.." || exit 1
cmd=${1:-help}
[[ $# -gt 0 ]] && shift
if ! command -v node >/dev/null; then echo "node not found (use mise: mise use node)"; exit 1; fi
NICE=${BC_NICE:-10}
case $cmd in
  dry-run) kind=${1:-full}; [[ $# -gt 0 ]] && shift; exec nice -n $NICE node balance/campaign.js $kind --dry-run "$@" ;;
  pilot|full|resume|continue|stage2)
    run=(nice -n $NICE node balance/campaign.js $cmd --nice $NICE "$@")
    if [[ -z $BC_NO_CAFFEINATE ]] && command -v caffeinate >/dev/null; then exec caffeinate -i "${run[@]}"; else exec "${run[@]}"; fi ;;
  status|analyze|tune|finalize) exec node balance/campaign.js $cmd "$@" ;;
  *) sed -n '2,9p' "$0"; exit 1 ;;
esac
