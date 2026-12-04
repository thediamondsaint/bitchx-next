"use strict";
const rooms = [...document.querySelectorAll("[data-room]")];
const title = document.querySelector("#room");
const list = document.querySelector("#messages");
const state = document.querySelector("#state");
const form = document.querySelector("#composer");
const message = document.querySelector("#message");
const send = form.querySelector("button");
const mode = document.querySelector("#mode");
const note = document.querySelector("#note");
let sequence = 0;
let refreshing = false;
let writing = false;
let ready = false;
let notice = "";
let room = "#twisted";
let entries = [];

function draw() {
  title.textContent = room;
  rooms.forEach(button => button.setAttribute("aria-pressed", String(button.dataset.room === room)));
  const rows = entries.filter(entry => entry.room === room).map(entry => {
    const li = document.createElement("li");
    const nick = document.createElement("strong");
    nick.textContent = entry.nick;
    li.append(nick, document.createTextNode(entry.text));
    return li;
  });
  list.replaceChildren(...rows);
}
async function refresh(force = false) {
  if (refreshing && !force) return;
  refreshing = true;
  const token = ++sequence;
  try {
    const result = await fetch("/api/history", {cache: "no-store"});
    if (!result.ok) throw Error();
    const view = await result.json();
    if (token !== sequence) return;
    const changed = JSON.stringify(view.entries) !== JSON.stringify(entries);
    entries = view.entries;
    mode.textContent = view.mode;
    note.textContent = view.mode === "TWISTEDNET" ? "Live IRC. Channel messages are visible to other people in the room."
      : "Local testing only. These are not live IRC messages.";
    ready = view.mode === "LOCAL DEMO" || view.status.startsWith("Connected");
    send.disabled = !ready || writing;
    if (changed) draw();
    const text = notice || view.status;
    if (state.textContent !== text) state.textContent = text;
  } catch {
    if (token !== sequence) return;
    ready = false;
    send.disabled = true;
    state.textContent = notice || "Session unavailable. No messages will be sent.";
  } finally {
    if (token === sequence) refreshing = false;
  }
}
rooms.forEach(button => button.addEventListener("click", () => { room = button.dataset.room; draw(); }));
form.addEventListener("submit", async event => {
  event.preventDefault();
  if (writing || !ready) return;
  const original = message.value;
  notice = "";
  writing = true;
  send.disabled = true;
  try {
    const result = await fetch("/api/history", {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({room, text: original})});
    if (!result.ok) {
      notice = result.status === 504 ? "Send not confirmed. Check scrollback before retrying."
        : "Message rejected. It is still in the composer.";
    } else if (message.value === original) {
      message.value = "";
    }
  } catch {
    notice = "Send not confirmed. Check scrollback before retrying.";
  } finally {
    writing = false;
    await refresh(true);
  }
});
document.addEventListener("visibilitychange", () => { if (!document.hidden && !writing) void refresh(); });
setInterval(() => { if (!document.hidden && !writing) void refresh(); }, 2000);
send.disabled = true;
void refresh();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
