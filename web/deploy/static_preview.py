"""Produce the no-network phone demo for a protected Vercel preview."""
from pathlib import Path
import json
import shutil
import sys

web = Path(__file__).resolve().parents[1]
target = Path(sys.argv[1])
target.mkdir(parents=True, exist_ok=True)
for asset in ("index.html", "style.css", "app.js", "sw.js", "manifest.webmanifest", "icon.svg", "legacy-art-license.txt"):
    shutil.copyfile(web/"public"/asset, target/asset)
app = target/"app.js"
fixture = r"""
const DEMO_KEY = "bitchx-next-preview-demo-v2";
const fixtureEntries = [
  {room:"#twisted",nick:"preview",id:Date.now()*1000,time:Date.now(),text:"Welcome to the BitchX terminal preview. Type /help to see what works."},
  {room:"#dev",nick:"preview",id:Date.now()*1000,time:Date.now(),text:"Try your first line here. It stays in this browser."}
];
let localDemoEntries = null;
function demoEntries() {
  if (localDemoEntries) return localDemoEntries;
  try {
    const saved = JSON.parse(localStorage.getItem(DEMO_KEY));
    if (Array.isArray(saved)) return saved;
  } catch {}
  return [...fixtureEntries];
}
async function demoFetch(path, options = {}) {
  if (path !== "/api/history") return {ok:false, status:404};
  if (options.method !== "POST") return {
    ok:true, json:async () => ({entries:demoEntries(), status:"Device-only demo", mode:"LOCAL DEMO"})
  };
  const {room,text} = JSON.parse(options.body);
  if (!["#twisted","#dev"].includes(room) || typeof text !== "string" || !text.trim() || text.length > 400) {
    return {ok:false,status:400};
  }
  localDemoEntries = [...demoEntries(), {room,nick:"you",text:text.trim(),id:Math.max(Date.now()*1000, (demoEntries().at(-1)?.id ?? 0)+1),time:Date.now()}].slice(-128);
  try { localStorage.setItem(DEMO_KEY, JSON.stringify(localDemoEntries)); } catch {}
  return {ok:true,status:201};
}
"""
app.write_text(app.read_text().replace('"use strict";', '"use strict";\n' + fixture, 1)
               .replace('fetch("/api/history"', 'demoFetch("/api/history"')
               .replace("Local testing only. No live IRC traffic.",
                        "Device-only demo. Test messages are saved in this browser, not sent to IRC."))
html=target/"index.html"
html.write_text(html.read_text().replace("Waiting for the session.",
                  "Device-only demo. This site has no live IRC backend."))
(target/"vercel.json").write_text(json.dumps({"framework":None,"headers":[
    {"source":"/(.*)","headers":[
        {"key":"X-Content-Type-Options","value":"nosniff"},
        {"key":"Referrer-Policy","value":"no-referrer"},
        {"key":"Content-Security-Policy","value":"default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"}]},
    {"source":"/manifest.webmanifest","headers":[{"key":"Content-Type","value":"application/manifest+json"}]},
    {"source":"/sw.js","headers":[{"key":"Cache-Control","value":"no-cache"}]}
]},indent=2))
