"""Run the native client against one synthetic loopback IRC server."""
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import time


def expect(stream, token, deadline):
    while time.monotonic() < deadline:
        line = stream.readline()
        if not line:
            raise RuntimeError("client closed the IRC connection")
        if token in line:
            print(line.decode().strip(), flush=True)
            return
    raise TimeoutError(token)


def run(client, acro):
    with tempfile.TemporaryDirectory() as home, socket.socket() as server:
        server.bind(("127.0.0.1", 0))
        server.listen()
        server.settimeout(10)
        env = dict(HOME=home, PATH=os.defpath, TERM="xterm", IRCUSER="fixture",
                   IRCSERVER="127.0.0.1", IRCPORT=str(server.getsockname()[1]))
        with subprocess.Popen([client, "-d", "-q", "-n", "fixture"], cwd=home,
                              env=env, stdin=subprocess.PIPE,
                              stdout=subprocess.DEVNULL) as proc:
            try:
                conn, _ = server.accept()
                with conn, conn.makefile("rb") as stream:
                    conn.settimeout(10)
                    registration = {stream.readline().split()[0] for _ in range(2)}
                    assert registration == {b"USER", b"NICK"}, registration
                    conn.sendall(b":irc.fixture 001 fixture :Welcome" + bytes((13, 10)) + b"PING :loopback-smoke" + bytes((13, 10)))
                    expect(stream, b"PONG loopback-smoke", time.monotonic() + 10)
                    proc.stdin.write(b"/chat -ssl fixture-peer\n/dcc chat -ssl fixture-peer\n/quote PING :dcc-ssl-blocked\n")
                    proc.stdin.flush()
                    while True:
                        line = stream.readline()
                        assert line, 'Client disconnected while refusing legacy DCC SSL'
                        assert b'\x01DCC ' not in line, 'DCC SSL must not fall back to an ordinary DCC offer'
                        if b'PING :dcc-ssl-blocked' in line:
                            break
                    if acro:
                        proc.stdin.write(f"/loaddll {acro}\n/quote PING :loaded\n".encode())
                        proc.stdin.flush()
                        expect(stream, b"PING :loaded", time.monotonic() + 10)
                        conn.sendall(b":guest!user@localhost PRIVMSG #fixture :start\r\n")
                        expect(stream, b"PRIVMSG #fixture :Round", time.monotonic() + 10)
                        conn.settimeout(75)
                        expect(stream, b"PRIVMSG #fixture :30 seconds! Puzzle", time.monotonic() + 75)
            finally:
                proc.kill()


if __name__ == "__main__":
    run(Path(sys.argv[1]).resolve(), Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else None)
