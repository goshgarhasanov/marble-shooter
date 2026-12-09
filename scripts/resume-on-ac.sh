#!/usr/bin/env bash
# Waits until the laptop is on AC power, then resumes the server-security
# work headlessly with Claude Code (plan: docs/HANDOFF.md). Runs only once:
# delete ~/.cache/marble-resume.done to arm it again.
set -u
PROJECT="$HOME/projects/marble-shooter"
DONE="$HOME/.cache/marble-resume.done"
LOG="$HOME/.cache/marble-resume.log"
mkdir -p "$HOME/.cache"

on_ac() {
  for d in /sys/class/power_supply/*; do
    [ "$(cat "$d/type" 2>/dev/null)" = "Mains" ] || [ "$(cat "$d/type" 2>/dev/null)" = "USB" ] || continue
    [ "$(cat "$d/online" 2>/dev/null)" = "1" ] && return 0
  done
  grep -qx Charging /sys/class/power_supply/BAT*/status 2>/dev/null
}

[ -f "$DONE" ] && exit 0
until on_ac; do sleep 30; done
# Give the network a moment after power/boot.
sleep 60
touch "$DONE"
echo "[$(date -Is)] AC detected, resuming" >> "$LOG"
cd "$PROJECT" || exit 1
"$HOME/.local/bin/claude" -p --permission-mode auto \
  "Power is back. Read docs/HANDOFF.md and continue the server security work from NEXT STEPS, step by step, until all steps are done (tests must pass, version 0.5.0, CHANGELOG, commit without AI attribution, tag). Write a short report at the end of docs/HANDOFF.md under 'RESUME REPORT'." \
  >> "$LOG" 2>&1
echo "[$(date -Is)] finished with code $?" >> "$LOG"
