import {validNick,validChannel,fold,clean,parse,outbound} from "./irc.mjs";
const rooms = [...document.querySelectorAll("[data-room]")];
const nav = document.querySelector("nav");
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
const commands = ["/help", "/join", "/theme", "/time", "/find", "/clear", "/art", "/server", "/reconnect", "/connect", "/disconnect", "/nick", "/part", "/names", "/msg", "/install"];
const roomNames = rooms.map(button => button.dataset.room);
let room = roomNames[0], entries = [], ready = false;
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
    const name = document.createElement("span"); name.className = entry.nick ? "nickname" : "terminal-output";
    name.textContent = entry.nick ? "<" + nickOf(entry.nick) + "> " : "*** ";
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
const nickInput = document.querySelector("#nick");
const connectButton = document.querySelector("#connect");
const sessionButton = document.querySelector("#session");
const installButton = document.querySelector("#install");
const chosen = getLocal("bx-client-nick");
nickInput.value = validNick(chosen) ? chosen : "BX" + String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6,"0");
let ws, active=false, retry, deadline, suspend, delay=1000, currentNick="", id=0, installPrompt;
let terminalError = "", wanted = new Set(["#twisted"]), joined=new Set();
const switcher = roomName => { selectRoom(roomName); if(validChannel(roomName)) wantJoin(roomName); };
function windowFor(name) {
  const existing = roomNames.find(r => fold(r)===fold(name));
  if (existing) return existing;
  if(roomNames.length>=16)return null;
  roomNames.push(name);
  const button=document.createElement("button"); button.type="button"; button.dataset.room=name;
  button.textContent="["+roomNames.length+":"+name+"]"; button.setAttribute("aria-pressed","false");
  button.addEventListener("click",()=>switcher(name)); rooms.push(button);
  nav.insertBefore(button,sessionButton);
  return name;
}
function add(target,nick,text) {
  if(!target)return;
  entries=[...entries,{room:target,nick:clean(nick),text:clean(text),id:++id,time:Date.now()}].slice(-700);
  if(target===room) draw();
}
function connection(value) {
  state.textContent=value;
  connectButton.textContent=sessionButton.textContent=active?"[disconnect]":"[connect]";
  nickInput.disabled=active;
}
function transmit(line) {
  if (ws?.readyState!==1 || ws.bufferedAmount>4096 || !outbound(line)) return false;
  try { ws.send(line); return true; } catch {return false;}
}
function wantJoin(name) {
  if(!validChannel(name))return;
  if(!wanted.has(name) && wanted.size>=8) {notify("Leave a channel before joining another (limit 8).");return;}
  const fresh=!wanted.has(name);
  wanted.add(name);
  if(ready && !joined.has(fold(name)) && (fresh || !pending.has(fold(name)))) {
    if(transmit("JOIN "+name))pending.add(fold(name));
  }
}
let pending=new Set();
function onIRC(line) {
  const m=parse(line); if(!m)return;
  const [a,b,c]=m.params;
  const own=fold(m.nick)===fold(currentNick);
  const existing = a && roomNames.find(r=>fold(r)===fold(a));
  switch(m.command) {
    case "PING": if(a)transmit("PONG :"+a); return;
    case "001":
      currentNick=a||currentNick; ready=true; delay=1000;
      setLocal("bx-client-nick",currentNick);
      clearTimeout(deadline); connection("ONLINE · "+currentNick);
      note.textContent="*** Live IRC. Messages go to TwistedNET.";
      for(const name of wanted)wantJoin(name);
      return;
    case "432": case "433": case "436": case "465":
      if(!ready) {
        terminalError="IRC "+m.command+": "+clean(m.params.at(-1)||"Try another nickname.");
        active=false; notify(terminalError); ws?.close();
      } else notify("IRC "+m.command+": "+clean(m.params.at(-1)||"Nickname rejected."));
      return;
    case "NICK":
      if(own && validNick(a)) { currentNick=nickInput.value=a; setLocal("bx-client-nick",a);connection("ONLINE · "+a); }
      return;
    case "JOIN":
      if(existing && own){joined.add(fold(a));pending.delete(fold(a));}
      if(existing && own)add(existing,"","Joined "+existing);
      return;
    case "PART": case "KICK":
      if(a && ((m.command==="PART"&&own)||(m.command==="KICK"&&b&&fold(b)===fold(currentNick)))) {
        joined.delete(fold(a));pending.delete(fold(a));
        if(existing)wanted.delete(existing);
        add(existing,"","Left "+a);
      }
      return;
    case "PRIVMSG":
      if(typeof b==="string" && a) {
        if(existing && validChannel(a))add(existing,m.nick,b);
        else if(fold(a)===fold(currentNick) && validNick(m.nick)) add(windowFor(m.nick),m.nick,b);
      }
      return;
    case "NOTICE":
      if(b) add(existing||room,"",m.nick+": "+b);
      return;
    case "332": if(c && validChannel(b))add(roomNames.find(r=>fold(r)===fold(b)),"","Topic: "+c); return;
    case "353": if(m.params[3] && validChannel(c))add(roomNames.find(r=>fold(r)===fold(c)),"","Names: "+m.params[3]); return;
    case "403": case "405": case "471": case "473": case "474": case "475": case "476":
      if(b)pending.delete(fold(b));
      // Prevent a failed join from consuming a reconnect slot forever.
      if(b) for(const name of wanted)if(fold(name)===fold(b))wanted.delete(name);
      notify("IRC "+m.command+": "+clean(m.params.slice(1).join(" "))); return;
    case "404": case "401": case "ERROR":
      notify(clean(m.params.join(" "))); return;
  }
}
function openSession() {
  clearTimeout(retry);
  if(!active || document.hidden || ws) return;
  if(!navigator.onLine){connection("OFFLINE");return;}
  currentNick=nickInput.value.trim();
  if(!validNick(currentNick)) {active=false; connection("OFFLINE");notify("Choose a valid IRC nickname first.");return;}
  terminalError="";
  connection("CONNECTING…");
  const next=new WebSocket(new URL("/api/ws",location.href).href.replace(/^http/,"ws"));
  ws=next;
  deadline=setTimeout(()=>{ if(ws===next && !ready) next.close(); },18000);
  next.onmessage=e=>{
    if(ws!==next || typeof e.data!=="string" || e.data.length>12000) return;
    try {
      const value=JSON.parse(e.data);
      if(value.ready===true) {
        transmit("NICK "+currentNick); transmit("USER bitchx 0 * :BitchX Next");
      } else onIRC(value.line);
    } catch {}
  };
  next.onclose=e=>{
    if(ws!==next)return;
    ws=undefined; ready=false; pending.clear();joined.clear(); clearTimeout(deadline);
    connection(active && !document.hidden?"RECONNECTING…":"OFFLINE");
    if(terminalError)note.textContent="*** "+terminalError;
    else note.textContent="*** "+(e.reason||"Disconnected. If this persists, reload the app and check your sign-in.");
    if(active && !document.hidden && navigator.onLine) {
      retry=setTimeout(openSession,delay); delay=Math.min(delay*2,30000);
    }
  };
}
function disconnect(manual=true) {
  if(manual)active=false;
  clearTimeout(retry); clearTimeout(deadline); clearTimeout(suspend);
  if(ready)transmit("QUIT :BitchX Next closed");
  const old=ws; ws=undefined; old?.close();
  ready=false; pending.clear(); joined.clear(); connection(manual?"OFFLINE":"PAUSED");
  note.textContent=manual?"*** Disconnected. No background session is running.":"*** Session paused while the app is out of view.";
}
function start(nick) {
  if(nick && active)disconnect();
  if(nick)nickInput.value=nick;
  delay=1000; active=true;openSession();
}
function toggle() { if(active)disconnect();else start(); }
connectButton.addEventListener("click",toggle); sessionButton.addEventListener("click",toggle);
nickInput.addEventListener("keydown", e=>{if(e.key==="Enter"){e.preventDefault();start();}});
function install() {
  if(navigator.standalone || matchMedia("(display-mode: standalone)").matches) return notify("Already installed and running as an app.");
  if(installPrompt){void installPrompt.prompt();installPrompt=null;return;}
  notify("iPhone: open this page in Safari, tap Share → Add to Home Screen, turn on Open as Web App, and tap Add. On other browsers, open the browser menu and choose Install app.");
}
window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();installPrompt=e;});
installButton.addEventListener("click",install);
function showHelp() {
  notify("/connect [nick] · /disconnect · /reconnect · /server\n    /join #channel · /part [#channel] · /names · /nick newname\n    /msg nick text · /find [text] · /clear · /art on|off\n    /theme classic|powershell|amber · /time on|off · /install\n    ↑↓ recall · Tab completes commands · Alt+1–9 switches windows");
}
function sendChat(target,text) {
  if(!ready || (validChannel(target) && !joined.has(fold(target)))) {notify("Connect and join before sending. Nothing was sent.");return false;}
  if(!transmit("PRIVMSG "+target+" :"+text)) {notify("Not sent: check your connection or shorten the message.");return false;}
  add(windowFor(target),currentNick,text);
  return true;
}
function localCommand(text) {
  const [name,...pieces]=text.trim().split(/\s+/), arg=pieces.join(" ");
  switch(name.toLowerCase()) {
    case "/help": showHelp(); break;
    case "/connect": start(arg);break;
    case "/disconnect": disconnect();break;
    case "/reconnect": disconnect();start();break;
    case "/server": notify("TwistedNET · irc.twistednet.org:6697 (TLS) · "+state.textContent); break;
    case "/nick":
      if(!validNick(arg)) {notify("Usage: /nick newname");return false;}
      if(ready)transmit("NICK "+arg);
      else if(!active)nickInput.value=arg;
      else notify("Wait for connection or use /disconnect first.");
      break;
    case "/join": {
      const channel=validChannel(arg) && windowFor(arg.toLowerCase());
      if(!channel) {notify("Use /join #channel (limit 16 windows).");break;}
      switcher(channel); break;
    }
    case "/part": {
      const target=roomNames.find(r=>fold(r)===fold(arg||room));
      if(!target || !validChannel(target)) {notify("Select a channel or use /part #channel.");break;}
      wanted.delete(target);
      if(ready && joined.has(fold(target)))transmit("PART "+target);
      else if(ready && pending.has(fold(target)))transmit("PART "+target);
      else notify("Removed "+target+" from reconnect.");
      break;
    }
    case "/names": if(!ready || !validChannel(room) || !transmit("NAMES "+room))notify("Connect and select a channel first."); break;
    case "/msg": {
      const match=/^\/msg\s+(\S+)\s+(.+)$/i.exec(text);
      if(!match || !validNick(match[1])) {notify("Usage: /msg nick text");return false;}
      const target=windowFor(match[1]);
      if(!target) {notify("The window limit was reached.");return false;}
      return sendChat(target,match[2]);
    }
    case "/theme": if(themes.includes(arg.toLowerCase())) {setTheme(arg.toLowerCase());notify("Theme: "+arg.toLowerCase());}
      else notify("Themes: "+themes.join(", "));break;
    case "/time": if(arg==="on"||arg==="off") {timestamps=arg==="on";setLocal("bx-ts",arg);draw();}
      else notify("Usage: /time on|off");break;
    case "/find": filter=arg.toLowerCase();draw();notify(arg?"Filter: "+arg:"Filter cleared.");break;
    case "/clear": hiddenThrough=id;output.replaceChildren();draw();break;
    case "/art":
      if(arg==="off")boot.hidden=true;
      else if(!arg||arg==="on"){boot.hidden=false;screen.scrollTop=0;screen.focus({preventScroll:true});}
      else notify("Usage: /art on|off"); break;
    case "/install": install();break;
    default: notify("Unknown command. Type /help.");return false;
  }
  return true;
}
rooms.forEach(button=>button.addEventListener("click",()=>switcher(button.dataset.room)));
document.querySelector("#help").addEventListener("click",showHelp);
document.querySelector("#bottom").addEventListener("click",jump);
document.addEventListener("keydown",e=>{
  const target=roomNames[Number(e.key)-1];
  if(e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && /^[1-9]$/.test(e.key) && target){e.preventDefault();switcher(target);message.focus();}
});
message.addEventListener("keydown",e=>{
  if(e.key==="ArrowUp" && position>0){e.preventDefault();message.value=history[--position];}
  else if(e.key==="ArrowDown" && position<history.length){e.preventDefault();message.value=history[++position]??"";}
  else if(e.key==="Tab" && !e.shiftKey && message.value.startsWith("/") && !message.value.includes(" ")){
    const hits=commands.filter(c=>c.startsWith(message.value.toLowerCase()));if(hits.length===1 && hits[0]!==message.value){e.preventDefault();message.value=hits[0]+" ";}
  }
});
form.addEventListener("submit",e=>{
  e.preventDefault();
  const text=message.value.trim();if(!text)return;
  if (!(text.startsWith("/")?localCommand(text):sendChat(room,text)))return;
  history=[...history,text].slice(-50);position=history.length;message.value="";
});
document.addEventListener("visibilitychange",()=>{
  clearTimeout(suspend);
  if(document.hidden){clearTimeout(retry);if(active)suspend=setTimeout(()=>disconnect(false),1500);}
  else if(active)openSession();
});
window.addEventListener("pagehide",()=>disconnect(false));
window.addEventListener("pageshow",()=>{if(active)openSession();});
window.addEventListener("offline",()=>{if(active)disconnect(false);});
window.addEventListener("online",()=>{if(active)openSession();});
function fit() {
  if(window.visualViewport?.scale===1)document.documentElement.style.setProperty("--viewport",Math.round(window.visualViewport.height)+"px");
  if(document.activeElement===message)jump();
}
window.visualViewport?.addEventListener("resize",fit);fit();
if("serviceWorker" in navigator)navigator.serviceWorker.register("/sw.js").catch(()=>{});
