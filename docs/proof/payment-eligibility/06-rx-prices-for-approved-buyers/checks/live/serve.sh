#!/usr/bin/env bash
# serve.sh start <apps/web dir> <log>   starts `next start` on :3000 and waits until it answers
# serve.sh stop                          stops it and confirms ports 3000-3002 are free
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
pidfile=$here/next.pid
case "$1" in
  start)
    cd "$2"
    nohup bunx next start --port 3000 > "$3" 2>&1 &
    echo $! > "$pidfile"
    for _ in $(seq 120); do
      if curl -s -o /dev/null -w '%{http_code}' http://localhost:3000/llms.txt | grep -q 200; then
        echo "serving $2 (BUILD_ID $(cat .next/BUILD_ID))"
        exit 0
      fi
      timeout 0.5 tail -f /dev/null 2>/dev/null || true
    done
    echo "server did not start"; exit 1;;
  stop)
    if [ -f "$pidfile" ]; then
      pkill -TERM -P "$(cat "$pidfile")" 2>/dev/null || true
      kill -TERM "$(cat "$pidfile")" 2>/dev/null || true
      rm -f "$pidfile"
    fi
    for _ in $(seq 40); do
      if ! ss -ltn | grep -qE ':(3000|3001|3002)\s'; then echo "ports 3000-3002 free"; exit 0; fi
      timeout 0.5 tail -f /dev/null 2>/dev/null || true
    done
    ss -ltnp | grep -E ':(3000|3001|3002)\s' || true
    echo "ports still busy"; exit 1;;
esac
