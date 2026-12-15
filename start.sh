#!/usr/bin/env bash
# 同时启动前后端。依赖和 backend/.env 需提前准备。
set -u

cd "$(dirname "$0")" || exit 1

command -v npm >/dev/null 2>&1 || {
  echo "未找到 npm，请先安装 Node.js。" >&2
  exit 1
}
[ -d backend/node_modules ] || { echo "请先运行 npm --prefix backend install" >&2; exit 1; }
[ -d frontend/node_modules ] || { echo "请先运行 npm --prefix frontend install" >&2; exit 1; }
[ -f backend/.env ] || { echo "请按 README 配置 backend/.env" >&2; exit 1; }

backend_pid=""
frontend_pid=""

stop_service() {
  local pid="$1"
  local signal="${2:-TERM}"
  local child
  [ -n "$pid" ] || return 0
  for child in $(pgrep -P "$pid" 2>/dev/null); do
    stop_service "$child" "$signal"
  done
  kill "-$signal" "$pid" 2>/dev/null || true
}

cleanup() {
  trap - EXIT INT TERM
  echo "正在停止前后端服务..."
  stop_service "$backend_pid"
  stop_service "$frontend_pid"
  stop_service "$backend_pid" KILL
  stop_service "$frontend_pid" KILL
  wait 2>/dev/null || true
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# 直接跟踪两个 npm 进程；退出时递归停止子进程。
npm run backend:dev &
backend_pid=$!
npm run frontend:dev &
frontend_pid=$!

echo "前端：http://localhost:5173"
echo "后端：http://127.0.0.1:3000/api"
echo "按 Ctrl+C 停止全部服务。"

status=0
while kill -0 "$backend_pid" 2>/dev/null && kill -0 "$frontend_pid" 2>/dev/null; do
  sleep 1
done

if ! kill -0 "$backend_pid" 2>/dev/null; then
  wait "$backend_pid" 2>/dev/null
  status=$?
fi

if ! kill -0 "$frontend_pid" 2>/dev/null; then
  front_status=0
  wait "$frontend_pid" 2>/dev/null || front_status=$?
  [ "$status" -eq 0 ] && status=$front_status
fi

cleanup
exit "$status"
