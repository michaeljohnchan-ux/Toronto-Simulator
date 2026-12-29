#!/bin/sh
# Start the shared dev server if it is not running (idempotent).
cd "$(dirname "$0")/.." || exit 1
curl -s -o /dev/null -m 3 http://127.0.0.1:5173/ && { echo "already running"; exit 0; }
setsid nohup npx vite > "${TMPDIR:-/tmp}/tosim-vite.log" 2>&1 < /dev/null &
for i in 1 2 3 4 5 6 7 8 9 10; do sleep 1; curl -s -o /dev/null -m 2 http://127.0.0.1:5173/ && { echo started; exit 0; }; done
echo "failed to start"; exit 1
