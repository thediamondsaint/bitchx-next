#!/bin/sh
# Both paths exit during option parsing, before connecting to any server.
set -eu
client=$1
version=$("$client" -v)
case "$version" in
  *"BitchX version BitchX-"*) ;;
  *) echo "Unexpected version output: $version" >&2; exit 1 ;;
esac
if message=$("$client" -c 2>&1); then
  echo "Expected missing channel to fail" >&2
  exit 1
fi
case "$message" in
  *"Missing parameter after -c"*) ;;
  *) echo "Unexpected channel diagnostic: $message" >&2; exit 1 ;;
esac
