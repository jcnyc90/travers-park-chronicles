#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:$PATH"
url="http://127.0.0.1:8796"
if ! curl -fsS "$url/status" 2>/dev/null | grep -q '"health"'; then
  mkdir -p .studio
  launchctl submit -l local.traverspark.director -o "$PWD/.studio/server.log" -e "$PWD/.studio/server.err" -- /usr/bin/env "PATH=$PATH" "$(command -v node)" "$PWD/tools/director/server.mjs"
  for n in {1..40}; do
    if curl -fsS "$url/status" 2>/dev/null | grep -q '"health"'; then break; fi
    sleep 0.25
  done
fi
curl -fsS "$url/status" | grep -q '"health"'
open "$url/studio.html"
