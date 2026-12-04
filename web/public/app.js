"use strict";
const rooms = [...document.querySelectorAll("[data-room]")];
const title = document.querySelector("#room");
const list = document.querySelector("#messages");
const state = document.querySelector("#state");
const form = document.querySelector("#composer");
const message = document.querySelector("#message");
const send = form.querySelector("button");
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
async function refresh() {
  try {
    const result = await fetch("/api/history", {cache: "no-store"});
    if (!result.ok) throw Error();
    entries = await result.json();
    draw();
    state.textContent = "Local session available";
  } catch {
    state.textContent = "Local server unavailable. No messages will be sent.";
  }
}
rooms.forEach(button => button.addEventListener("click", () => { room = button.dataset.room; draw(); }));
form.addEventListener("submit", async event => {
  event.preventDefault();
  const original = message.value;
  send.disabled = true;
  try {
    const result = await fetch("/api/history", {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({room, text: original})});
    if (!result.ok) throw Error();
    if (message.value === original) message.value = "";
    await refresh();
  } catch {
    state.textContent = "Message not saved. It is still in the composer.";
  } finally {
    send.disabled = false;
  }
});
document.addEventListener("visibilitychange", () => { if (!document.hidden && !send.disabled) void refresh(); });
void refresh();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
