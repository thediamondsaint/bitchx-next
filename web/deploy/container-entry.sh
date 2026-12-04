#!/bin/sh
set -eu
umask 077
: "${BX_CONTAINER_KEY:?private gateway secret required}"
if [ "${BX_LIVE:-false}" != true ]; then
    exec bitchx-web-preview
fi
: "${BX_IRC_NICK:?choose a nickname before enabling live mode}"
work="$(mktemp -d)"
export BX_SESSION_SOCKET="$work/session.sock"
sessiond "$BX_SESSION_SOCKET" --twistednet "$BX_IRC_NICK" &
irc_pid=$!
trap 'kill "$irc_pid" 2>/dev/null || true; rm -f "$BX_SESSION_SOCKET"; rmdir "$work" 2>/dev/null || true' EXIT
bitchx-web-preview &
web_pid=$!
trap 'kill "$web_pid" "$irc_pid" 2>/dev/null || true' TERM INT
wait "$web_pid"
