"use strict";
const rooms = [...document.querySelectorAll("[data-room]")];
const screen = document.querySelector("#screen");
const win = document.querySelector("#window");
const list = document.querySelector("#messages");
const output = document.querySelector("#output");
const state = document.querySelector("#state");
const form = document.querySelector("#composer");
const message = document.querySelector("#message");
const mode = document.querySelector("#mode");
const note = document.querySelector("#note");
const sigil = document.querySelector("#sigil");
const boot = document.querySelector("#boot");
const themes = ["classic", "powershell", "amber"];
const commands = ["/help", "/join", "/theme", "/time", "/find", "/clear", "/art", "/server", "/reconnect"];
const roomNames = rooms.map(button => button.dataset.room);
let room = roomNames[0], entries = [], ready = false, writing = false, refreshing = false;
let filter = "", hiddenThrough = 0, history = [], position = 0;
let timestamps = getLocal("bx-ts") !== "off";
const nickOf = (nick) => String(nick).replace(/[\u202A-\u202E\u2066-\u2069]/g,"");
function getLocal(k) { try { return localStorage.getItem(k); } catch { return null; } }
function setLocal(k,v) { try { localStorage.setItem(k,v); } catch {} }
function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  setLocal("bx-terminal-theme",theme);
  sigil.textContent = theme === "powershell" ? "PS BX>" : "BX>";
}
setTheme(themes.includes(getLocal("bx-terminal-theme")) ? getLocal("bx-terminal-theme") : "classic");
function jump() { screen.scrollTop = screen.scrollHeight; }
function atBottom() { return screen.scrollHeight - screen.clientHeight - screen.scrollTop < 32; }
function notify(text) {
  const li = document.createElement("li");
  li.className = "terminal-output";
  li.textContent = "*** " + text;
  output.append(li);
  while (output.children.length > 24) output.firstElementChild.remove();
  jump();
}
function timeText(entry) {
  if (!entry.time) return "";
  const date = new Date(entry.time);
  if (!Number.isFinite(date.valueOf())) return "";
  return "[" + date.toLocaleTimeString([], {hour:"2-digit",minute:"2-digit",hour12:false}) + "]";
}
function draw(force = false, preserveTop = false) {
  const stick = !preserveTop && (force || atBottom());
  win.textContent = "[" + (roomNames.indexOf(room) + 1) + ":" + room + "]";
  rooms.forEach(button => button.setAttribute("aria-pressed",String(button.dataset.room === room)));
  const rows = entries.filter(e => e.room === room).filter(e => e.id > hiddenThrough).filter(e => {
    return !filter || (e.nick + " " + e.text).toLowerCase().includes(filter);
  }).map(entry => {
    const li = document.createElement("li");
    const name = document.createElement("span"); name.className = "nickname";
    name.textContent = "<" + nickOf(entry.nick) + "> ";
    const t = timestamps && timeText(entry);
    if (t) {
      const span = document.createElement("span"); span.className = "time";
      span.textContent = t; li.append(span);
    }
    li.append(name, document.createTextNode(entry.text));
    return li;
  });
  list.replaceChildren(...rows);
  if (stick) jump();
}
function selectRoom(name) { room = name; filter = ""; hiddenThrough = 0; draw(true); }
function showHelp() {
  notify("/join #twisted|#dev    switch channel window\n    /theme classic|powershell|amber    change color palette\n    /time on|off    timestamps when the server provides them\n    /find text    filter the current channel; /find alone resets it\n    /clear    hide current scrollback in this view only\n    /art on|off    show or hide the ANSI startup screen\n    /server    show the default network and session mode\n    /reconnect    refresh the web session status\n    ↑↓ recall  ·  Tab completes a command  ·  Alt+1/2 switches windows");
}
let seq = 0;
let hydrated = false;
async function refresh(force = false) {
  if (refreshing && !force) return;
  refreshing = true;
  const token = ++seq;
  try {
    const result = await fetch("/api/history", {cache:"no-store"});
    if (!result.ok) throw Error();
    const next = await result.json();
    if (token !== seq) return;
    const changed = JSON.stringify(entries) !== JSON.stringify(next.entries);
    entries = next.entries;
    mode.textContent = next.mode;
    state.textContent = next.status;
    note.textContent = next.mode === "TWISTEDNET" ? "*** Live IRC: messages are visible to others in the channel."
      : "*** Local testing only. No live IRC traffic.";
    ready = next.mode === "LOCAL DEMO" || next.status.startsWith("Connected");
    if (changed || force) draw(false, !hydrated);
    hydrated = true;
  } catch {
    if (token !== seq) return;
    ready = false;
    state.textContent = "SESSION OFFLINE";
  } finally {
    if (token === seq) refreshing = false;
  }
}
function localCommand(text) {
  const [command, ...parts] = text.trim().split(/\s+/);
  const arg = parts.join(" ");
  switch (command.toLowerCase()) {
    case "/help": showHelp(); break;
    case "/join": {
      const name = arg.toLowerCase();
      if (roomNames.includes(name)) selectRoom(name); else notify("Available windows: " + roomNames.join(", "));
      break;
    }
    case "/theme": if (themes.includes(arg.toLowerCase())) { setTheme(arg.toLowerCase()); notify("Theme: " + arg.toLowerCase()); }
      else notify("Themes: " + themes.join(", ")); break;
    case "/time": if (arg === "on" || arg === "off") { timestamps = arg === "on"; setLocal("bx-ts",arg); draw(); }
      else notify("Usage: /time on|off"); break;
    case "/find": filter = arg.toLowerCase(); draw(); notify(arg ? "Filter: " + arg : "Filter cleared."); break;
    case "/clear": hiddenThrough = Math.max(0, ...entries.filter(e => e.room === room).map(e => e.id)); output.replaceChildren(); draw(); break;
    case "/art":
      if (arg === "off") boot.hidden = true;
      else if (!arg || arg === "on") { boot.hidden = false; screen.scrollTop = 0; screen.focus({preventScroll:true}); }
      else notify("Usage: /art on|off");
      break;
    case "/server":
      notify("TwistedNET / irc.twistednet.org:6697 / TLS. Session: " + mode.textContent + " / " + state.textContent);
      break;
    case "/reconnect": void refresh(true); break;
    default: notify("Unknown command. Type /help."); break;
  }
}
rooms.forEach(button => button.addEventListener("click", () => selectRoom(button.dataset.room)));
document.querySelector("#help").addEventListener("click",showHelp);
document.querySelector("#bottom").addEventListener("click",jump);
document.addEventListener("keydown", e => {
  if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && /^[12]$/.test(e.key)) {
    e.preventDefault(); selectRoom(roomNames[Number(e.key) - 1]); message.focus();
  }
});
message.addEventListener("keydown", e => {
  if (e.key === "ArrowUp" && position > 0) {
    e.preventDefault(); message.value = history[--position];
  } else if (e.key === "ArrowDown" && position < history.length) {
    e.preventDefault(); message.value = history[++position] ?? "";
  } else if (e.key === "Tab" && !e.shiftKey && message.value.startsWith("/") && !message.value.includes(" ")) {
    const hits = commands.filter(c => c.startsWith(message.value.toLowerCase()));
    if (hits.length === 1 && hits[0] !== message.value) { e.preventDefault(); message.value = hits[0] + " "; }
  }
});
form.addEventListener("submit", async e => {
  e.preventDefault();
  const original = message.value; const text = original.trim();
  if (!text || writing) return;
  history = [...history, text].slice(-50);
  position = history.length;
  if (text.startsWith("/")) { message.value = ""; localCommand(text); return; }
  if (!ready) { notify("Session offline. Message kept in your prompt."); return; }
  writing = true;
  const target = room;
  try {
    const result = await fetch("/api/history", {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({room:target,text})});
    if (!result.ok) notify(result.status === 504 ? "Send unconfirmed. Check scrollback before retrying." : "Send rejected. Message kept in your prompt.");
    else if (message.value === original) message.value = "";
  } catch { notify("Send unconfirmed. Check scrollback before retrying."); }
  finally { writing = false; await refresh(true); }
});
document.addEventListener("visibilitychange", () => { if (!document.hidden && !writing) void refresh(); });
setInterval(() => { if (!document.hidden && !writing) void refresh(); }, 2000);
void refresh();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
