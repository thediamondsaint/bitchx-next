"""Against the running local preview: python3 web/smoke.py."""
from urllib.request import Request, urlopen
from urllib.error import HTTPError
import json

root = "http://127.0.0.1:8765"
def request(path, *, payload=None, headers=None, status=200):
    body = json.dumps(payload).encode() if payload is not None else None
    try:
        result = urlopen(Request(root + path, data=body, headers=headers or {}), timeout=5)
    except HTTPError as exc:
        result = exc
    with result:
        assert result.status == status, (path, result.status, status)
        return result.read(), result.headers

html, security = request("/")
assert b"BitchX Next" in html and "frame-ancestors 'none'" in security["Content-Security-Policy"]
for asset in ("/style.css", "/app.js", "/manifest.webmanifest", "/icon.svg", "/sw.js", "/legacy-art-license.txt"):
    request(asset)
request("/", headers={"Host":"different.example"}, status=403)
before, headers = request("/api/history")
assert headers["Cache-Control"] == "no-store"
post = {"room":"#dev","text":"smoke test"}
request("/api/history", payload=post, headers={"Origin":"https://different.example","Content-Type":"application/json"}, status=403)
safe = {"Origin":root,"Content-Type":"application/json"}
request("/api/history", payload={"room":"#outside","text":"no"}, headers=safe, status=400)
request("/api/history", payload=post, headers=safe, status=201)
after = json.loads(request("/api/history")[0])["entries"]
assert {k:after[-1][k] for k in ("room","nick","text")} == {"room":"#dev","nick":"you","text":"smoke test"}
assert after[-1]["id"] > 0 and after[-1]["time"] > 0
assert len(after) <= min(len(json.loads(before)["entries"]) + 1, 128)
print("Preview route, manifest/assets, same-origin writes and scrollback passed.")
