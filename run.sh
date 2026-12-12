#!/usr/bin/env bash
# Marble Shooter: one entry point for everyday development tasks.
#
#   ./run.sh                 same as ./run.sh online
#   ./run.sh setup           install dependencies (npm ci)
#   ./run.sh dev             offline game only (no server), hot reload
#   ./run.sh online          local API (embedded Postgres, data in .data/) + game in server mode
#   ./run.sh stop            stop what `online` / `dev` started in the background
#   ./run.sh status          show what is running
#   ./run.sh logs [api|web]  follow the background logs
#   ./run.sh test            type check + unit/server tests
#   ./run.sh check           everything CI runs: tsc, tests, engines, builds, smoke
#   ./run.sh build [target]  production build; target: web (default), online, yandex, crazygames, poki, telegram
#   ./run.sh preview         serve the last web build locally
#   ./run.sh admin <args>    operator CLI against the local dev database (e.g. `admin show MS-XXXXXXXX`)
#   ./run.sh reset-db        delete the local dev database (.data/pglite) after confirming
#
# Options (environment variables):
#   PORT=5173      game (vite) port
#   API_PORT=8787  API port
#   LAN=1          also serve on this machine's LAN address (to test on a phone)
#   FG=1           run `online` in the foreground; Ctrl+C stops both processes
#
# Background processes write their PIDs and logs to .run/ (git-ignored).
set -euo pipefail

cd "$(dirname "$0")"
ROOT=$(pwd)
RUN_DIR="$ROOT/.run"
PORT=${PORT:-5173}
API_PORT=${API_PORT:-8787}
LAN=${LAN:-0}
mkdir -p "$RUN_DIR"

say()  { printf '\033[1;33m▶ %s\033[0m\n' "$*"; }
fail() { printf '\033[1;31m✗ %s\033[0m\n' "$*" >&2; exit 1; }

need_deps() {
  command -v node >/dev/null || fail "Node.js 22+ is required (https://nodejs.org)."
  local major; major=$(node -p 'process.versions.node.split(".")[0]')
  [ "$major" -ge 22 ] || fail "Node.js 22+ is required, found $(node -v)."
  [ -d node_modules ] || { say "Installing dependencies (first run)…"; npm ci; }
}

# Origins the dev API accepts for state-changing requests (CSRF check):
# localhost plus, with LAN=1, this machine's IPv4 addresses.
site_origins() {
  local o="http://localhost:$PORT,http://127.0.0.1:$PORT"
  if [ "$LAN" = "1" ]; then
    for ip in $(hostname -I 2>/dev/null); do
      case $ip in *:*) ;; *) o="$o,http://$ip:$PORT" ;; esac
    done
  fi
  echo "$o"
}

port_busy() { (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null; }

alive() { [ -f "$RUN_DIR/$1.pid" ] && kill -0 "$(cat "$RUN_DIR/$1.pid")" 2>/dev/null; }

# Start a background process in its own process group so `stop` can end
# it together with its children (npx → tsx → node).
start_bg() {
  local name=$1; shift
  alive "$name" && fail "$name is already running (./run.sh stop first)."
  setsid "$@" >"$RUN_DIR/$name.log" 2>&1 < /dev/null &
  echo $! >"$RUN_DIR/$name.pid"
}

stop_one() {
  local name=$1
  if alive "$name"; then
    local pid; pid=$(cat "$RUN_DIR/$name.pid")
    kill -- "-$pid" 2>/dev/null || kill "$pid" 2>/dev/null || true
    for _ in $(seq 1 20); do kill -0 "$pid" 2>/dev/null || break; sleep 0.2; done
    say "stopped $name"
  fi
  rm -f "$RUN_DIR/$name.pid"
}

wait_http() {
  local url=$1 what=$2
  for _ in $(seq 1 60); do
    curl -fs -o /dev/null "$url" && return 0
    sleep 0.5
  done
  fail "$what did not start; see ./run.sh logs"
}

show_urls() {
  echo
  say "Game:  http://localhost:$PORT/"
  if [ "$LAN" = "1" ]; then
    for ip in $(hostname -I 2>/dev/null); do
      case $ip in *:*) ;; *) say "Phone: http://$ip:$PORT/" ;; esac
    done
  fi
}

cmd_dev() {
  need_deps
  port_busy "$PORT" && fail "Port $PORT is in use (choose another with PORT=…)."
  say "Offline game on port $PORT (Ctrl+C to stop)"
  VITE_LAN=$LAN exec npx vite --port "$PORT" --strictPort
}

cmd_online() {
  need_deps
  port_busy "$API_PORT" && fail "API port $API_PORT is in use (./run.sh stop, or API_PORT=…)."
  port_busy "$PORT" && fail "Port $PORT is in use (./run.sh stop, or PORT=…)."
  local origins; origins=$(site_origins)

  if [ "${FG:-0}" = "1" ]; then
    say "API on $API_PORT + game on $PORT in the foreground (Ctrl+C stops both)"
    trap 'kill 0' INT TERM EXIT
    PORT=$API_PORT SITE_ORIGIN=$origins npx tsx server/dev.ts &
    wait_http "http://127.0.0.1:$API_PORT/api/health" "API"
    VITE_SERVER=1 VITE_LAN=$LAN API_PORT=$API_PORT npx vite --port "$PORT" --strictPort &
    wait
    return
  fi

  say "Starting the API on port $API_PORT (database: .data/pglite)…"
  start_bg api env PORT="$API_PORT" SITE_ORIGIN="$origins" npx tsx server/dev.ts
  wait_http "http://127.0.0.1:$API_PORT/api/health" "API"

  say "Starting the game in server mode on port $PORT…"
  start_bg web env VITE_SERVER=1 VITE_LAN="$LAN" API_PORT="$API_PORT" npx vite --port "$PORT" --strictPort
  wait_http "http://127.0.0.1:$PORT/" "Game server"

  show_urls
  say "Running in the background. Logs: ./run.sh logs   Stop: ./run.sh stop"
}

cmd_stop()   { stop_one web; stop_one api; }

cmd_status() {
  for n in api web; do
    if alive "$n"; then echo "$n: running (pid $(cat "$RUN_DIR/$n.pid"))"; else echo "$n: stopped"; fi
  done
}

cmd_logs() {
  case "${1:-}" in
    api) tail -f "$RUN_DIR/api.log" ;;
    web) tail -f "$RUN_DIR/web.log" ;;
    *)   tail -f "$RUN_DIR"/*.log ;;
  esac
}

cmd_build() {
  need_deps
  case "${1:-web}" in
    web)    npm run build ;;
    online) npm run build:online ;;
    yandex|crazygames|poki|telegram) npm run "build:$1" ;;
    *) fail "Unknown target '$1' (web, online, yandex, crazygames, poki, telegram)" ;;
  esac
}

cmd_check() {
  need_deps
  say "Type check";      npx tsc --noEmit
  say "Tests";           npm test
  say "Engine replays";  npm run test:engines
  say "Build targets";   npm run test:builds
  say "Smoke run";       npm run test:smoke
  say "All checks passed."
}

cmd_reset_db() {
  alive api && fail "Stop the API first (./run.sh stop)."
  read -r -p "Delete the local dev database .data/pglite (all local accounts)? [y/N] " a
  [ "$a" = "y" ] || [ "$a" = "Y" ] || { echo "Cancelled."; return; }
  rm -rf .data/pglite && say "Local database deleted."
}

case "${1:-online}" in
  setup)    npm ci ;;
  dev)      cmd_dev ;;
  online)   cmd_online ;;
  stop)     cmd_stop ;;
  status)   cmd_status ;;
  logs)     shift; cmd_logs "${1:-}" ;;
  test)     need_deps; npx tsc --noEmit && npm test ;;
  check)    cmd_check ;;
  build)    shift; cmd_build "${1:-web}" ;;
  preview)  need_deps; API_PORT=$API_PORT npx vite preview --port "$PORT" ;;
  admin)    shift; need_deps; npx tsx server/admin.ts "$@" ;;
  reset-db) cmd_reset_db ;;
  -h|--help|help) sed -n '2,25p' "$0" | sed 's/^# \{0,1\}//' ;;
  *) fail "Unknown command '$1'. Try ./run.sh help" ;;
esac
