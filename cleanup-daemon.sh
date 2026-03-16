#!/bin/bash
# Background daemon: kills stale tsx/pnpm dev processes every 20 seconds
# Keeps only the newest tsx watch and pnpm dev process alive
while true; do
  NEWEST_TSX=$(ps aux | grep "tsx.*watch" | grep -v grep | awk '{print $2}' | sort -n | tail -1)
  NEWEST_PNPM=$(ps aux | grep "pnpm.*dev" | grep -v grep | awk '{print $2}' | sort -n | tail -1)
  COUNT=0
  while IFS= read -r pid; do
    if [ -n "$pid" ] && [ "$pid" != "$NEWEST_TSX" ] && [ "$pid" != "$NEWEST_PNPM" ]; then
      kill -9 "$pid" 2>/dev/null && COUNT=$((COUNT+1))
    fi
  done < <(ps aux | grep -E "tsx.*watch|pnpm.*dev" | grep -v grep | awk '{print $2}')
  if [ "$COUNT" -gt 0 ]; then
    echo "[$(date -u +%H:%M:%S)] Killed $COUNT stale processes. Free: $(free -m | awk 'NR==2{print $4}')MB"
  fi
  sleep 20
done
