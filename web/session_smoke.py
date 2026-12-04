"""Local fixture: prove routing, PONG, web restart continuity and IRC reconnect."""
import concurrent.futures
import json
import os
from pathlib import Path
import socket
import subprocess
import tempfile
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

BIN = (Path(__file__).resolve().parent / "target" / "debug")
ROOT = "http://127.0.0.1:8765"

def expect(pred, seconds=12):
    stop = time.monotonic() + seconds
    while time.monotonic() < stop:
        try:
            if pred():
                return
        except (URLError, ConnectionError, TimeoutError):
            pass
        time.sleep(.075)
    raise AssertionError(f"timed out: {pred}")

def history():
    with urlopen(ROOT + "/api/history", timeout=3) as response:
        return json.load(response)

def send(room, text):
    req = Request(ROOT + "/api/history", data=json.dumps(dict(room=room,text=text)).encode(),
                  headers={"Content-Type":"application/json", "Origin":ROOT})
    try:
        with urlopen(req, timeout=6) as response:
            return response.status
    except HTTPError as e:
        return e.code

def check(line, expected):
    got = line.readline()
    assert got == expected, (got, expected)

def register(listener):
    client, _ = listener.accept()
    client.settimeout(8)
    line = client.makefile("rb")
    check(line, b"NICK PreviewNick\r\n")
    check(line, b"USER bitchxweb 0 * :BitchX Next Web\r\n")
    client.sendall(b":fixture 001 PreviewNick :welcome\r\n")
    check(line, b"JOIN #twisted\r\n")
    check(line, b"JOIN #dev\r\n")
    client.sendall(b":PreviewNick!u@h JOIN :#twisted\r\n:PreviewNick!u@h JOIN :#dev\r\n")
    return client, line

def stop(process):
    if process and process.poll() is None:
        process.terminate()
        process.wait(timeout=6)

with tempfile.TemporaryDirectory(prefix="bx-session-") as temp, socket.socket() as listener:
    path = Path(temp) / "session.sock"
    listener.bind(("127.0.0.1", 0))
    listener.settimeout(10)
    listener.listen()
    daemon = subprocess.Popen([BIN/"sessiond", path, "--fixture", str(listener.getsockname()[1]), "PreviewNick"])
    env = dict(os.environ, BX_SESSION_SOCKET=str(path))
    web = None
    try:
        web = subprocess.Popen([BIN/"bitchx-web-preview"], env=env)
        client, line = register(listener)
        assert path.stat().st_mode & 0o777 == 0o600
        expect(lambda: history()["mode"] == "IRC FIXTURE" and history()["status"] == "Connected")
        assert send("#outside", "no") == 400
        assert send("#dev", "line\nline") == 400
        with concurrent.futures.ThreadPoolExecutor(max_workers=1) as workers:
            action = workers.submit(send, "#dev", "from preview")
            check(line, b"PRIVMSG #dev :from preview\r\n")
            assert action.result(timeout=6) == 201
        stop(web)
        web = None
        client.sendall(b"PING :after-web-exit\r\n:fixturebot!u@h PRIVMSG #DEV :seen while UI was offline\r\n")
        check(line, b"PONG :after-web-exit\r\n")
        web = subprocess.Popen([BIN/"bitchx-web-preview"], env=env)
        expect(lambda: any(x["text"] == "seen while UI was offline" and x["room"] == "#dev"
                           for x in history()["entries"]))
        assert any(x["text"] == "from preview" for x in history()["entries"])
        client.sendall(b":fixture KICK #dev PreviewNick :test\r\n")
        expect(lambda: history()["status"].endswith("unavailable"))
        assert send("#dev", "should stay local") == 503
        line.close()
        client.close()

        client, line = register(listener)
        expect(lambda: history()["status"] == "Connected")
        assert any(x["text"] == "seen while UI was offline" for x in history()["entries"])
        client.sendall(b"PING :after-reconnect\r\n")
        check(line, b"PONG :after-reconnect\r\n")
        line.close()
        client.close()
    finally:
        stop(web)
        stop(daemon)
print("Passed: IRC registration, channel routing, PING/PONG with web service stopped, replay after web restart, and reconnect.")
