#!/usr/bin/env bash
# Prints the app test link: opens the Lean Guitarist app signed in as the test buyer,
# with no email or code. Usage: bash tools/test-link.sh [preview address]
#   bash tools/test-link.sh                                            -> live app
#   bash tools/test-link.sh https://deploy-preview-37--leanguitar.netlify.app
# The key is never kept in this repo: it is read from ~/.adzup_lea112_test_link_key on
# Cliff's Mac (also in the n8n credential "LEA112 | n8n | app test link"). See docs/app-test-link.md.
set -u
KEYFILE="$HOME/.adzup_lea112_test_link_key"
if [ ! -s "$KEYFILE" ]; then echo "No key file at $KEYFILE (see docs/app-test-link.md)"; exit 0; fi
K=$(tr -d '\n\r ' < "$KEYFILE")
LINK="https://n8n.srv895579.hstgr.cloud/webhook/lea112-test-link?k=$K"
if [ "${1:-}" != "" ]; then
  TO=$(printf '%s' "$1" | sed -E 's#/+$##')
  case "$TO" in https://*) ;; *) echo "Not an app address: $1 (give the full https:// preview address)"; exit 0;; esac
  LINK="$LINK&to=$(python3 -c 'import sys,urllib.parse;print(urllib.parse.quote(sys.argv[1],safe=""))' "$TO")"
fi
echo "$LINK"
