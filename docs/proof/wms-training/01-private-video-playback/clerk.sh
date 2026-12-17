#!/usr/bin/env bash
set -euo pipefail

check_redirect() {
  curl -sS --max-time 8 -o /dev/null -w '%{response_code} %{redirect_url}\n' \
    -H "Accept: $2" -H "Sec-Fetch-Dest: $3" -H 'Range: bytes=0-255' "http://localhost:3299$1" |
    python3 -c '
import sys
from urllib.parse import urlparse

code, _, url = sys.stdin.read().strip().partition(" ")
target = urlparse(url).path
print(sys.argv[1], code, target)
assert code in ("302", "307", "308") and target in ("/v1/client/handshake", "/sign-in")
' "$1"
}

check_redirect /training text/html document
check_redirect /training/media/01-manual-order.mp4 '*/*' video
check_redirect /training/media/01-manual-order.vtt '*/*' track
