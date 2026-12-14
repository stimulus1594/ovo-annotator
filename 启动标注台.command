#!/bin/zsh
set -eu
cd -- "${0:A:h}"
export PATH="$PATH:/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin"
url='http://127.0.0.1:8765'
if ! curl --silent --fail --max-time 2 "$url/api/config" | grep -q 'gpt-6.3-astra'; then
  python3 -m annotator &
  server=$!
  trap 'kill "$server" 2>/dev/null || true' EXIT
  for attempt in {1..60}; do
    kill -0 "$server" 2>/dev/null || exit 1
    if curl --silent --fail --max-time 1 "$url/api/config" | grep -q 'gpt-6.3-astra'; then
      open "$url"
      wait "$server"
      exit
    fi
    sleep 0.1
  done
  print "服务启动超时，请检查 8765 端口。"
  exit 1
fi
open "$url"
