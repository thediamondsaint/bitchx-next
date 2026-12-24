#!/bin/bash
# Run in the project root on 64-bit Cygwin.
set -euo pipefail
export PATH=/usr/bin
CFLAGS="-O2 -std=gnu17" ./autogen.sh --with-ssl --with-default-server=127.0.0.1
make -j2 BitchX
make check
python3 tests/irc-smoke.py source/BitchX.exe
python3 tests/tls-smoke.py source/BitchX.exe
python3 tests/sasl-smoke.py source/BitchX.exe

dest=dist/windows-x64
mkdir -p "$dest/bin" "$dest/lib/bx" "$dest/share/terminfo"
cp source/BitchX.exe "$dest/bin/"
# cygcheck includes transitive dependencies. Leave Windows system DLLs to Windows.
cygcheck source/BitchX.exe > "$dest/dependencies.txt"
while IFS= read -r dependency; do
    file=$(cygpath -u "$dependency")
    case "$file" in
        /usr/bin/*.dll|/bin/*.dll) cp "$file" "$dest/bin/" ;;
    esac
done < <(sed -n 's/^[[:space:]]*\([A-Za-z]:.*\.[dD][lL][lL]\)[[:space:]]*$/\1/p' "$dest/dependencies.txt")
test -f "$dest/bin/cygwin1.dll"
cp -RL /usr/share/terminfo/. "$dest/share/terminfo/"
cp -R script "$dest/lib/bx/"
cp BitchX.{help,ircnames,quit,reasons} "$dest/lib/bx/"
cp /etc/pki/tls/certs/ca-bundle.crt "$dest/ca-bundle.crt"
cp COPYRIGHT "$dest/"
cp contrib/windows/BitchX.cmd "$dest/"
printf '%s\n' "Revision: ${GITHUB_SHA:-local}" > "$dest/build.txt"
gcc --version >> "$dest/build.txt"
cygcheck -cd >> "$dest/build.txt"
(cd "$dest" && sha256sum bin/BitchX.exe > SHA256SUMS)
