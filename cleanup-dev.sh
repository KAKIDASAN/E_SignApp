#!/bin/bash
# Kill all stale tsx/pnpm dev processes except the newest ones
NEWEST_TSX=$(ps aux | grep "tsx.*watch" | grep -v grep | awk '{print $2}' | sort -n | tail -1)
NEWEST_PNPM=$(ps aux | grep "pnpm.*dev" | grep -v grep | awk '{print $2}' | sort -n | tail -1)
KILLED=0
ps aux | grep -E "tsx.*watch|pnpm.*dev" | grep -v grep | awk '{print $2}' | while read pid; do
  if [ "$pid" != "$NEWEST_TSX" ] && [ "$pid" != "$NEWEST_PNPM" ]; then
    kill -9 $pid 2>/dev/null && KILLED=$((KILLED+1))
  fi
done
echo "Cleanup done. Free memory: $(free -m | awk 'NR==2{print $4}')MB"
