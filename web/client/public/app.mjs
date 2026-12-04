import {imageLinks} from "./images.mjs";
import {plainFrames,saslAgent} from "./sasl.mjs";
import {validNick,validChannel,fold,clean,parse,outbound,IRC_SEND_BYTES,IRC_RECEIVE_BYTES,utf8Size} from "./irc.mjs";
const rooms = [...document.querySelectorAll("[data-room]")];
const nav = document.querySelector("nav");
const statusRoom = "status";
const joinForm = document.querySelector("#join-form");
const joinControl = document.querySelector("#join-control");
const joinField = document.querySelector("#join-name");
const tray=document.querySelector(".chrome-tray");
const info = document.querySelector("#channel-info"), topic = document.querySelector("#topic");
const membersButton = document.querySelector("#members"), rosterPanel = document.querySelector("#roster");
const rosterList = document.querySelector("#roster-list");
const joined = new Map(), pending = new Map();
const desired = new Set(["#twisted"]);
let nextFocus = "#twisted";
let showMembers = false;

const screen = document.querySelector("#screen");
const win = document.querySelector("#window");
const list = document.querySelector("#messages");
const imageToggle=document.querySelector("#image-toggle");
const imagePreference="bx-inline-images";
let autoImages=getLocal(imagePreference)!=="off";
const rowViews=new Map();
const output = document.querySelector("#output");
const state = document.querySelector("#state");
const form = document.querySelector("#composer");
const message = document.querySelector("#message");
const meter=document.querySelector("#draft-meter");
const MAX_DRAFT_UNITS=2048, MAX_LINES=400, MAX_SCROLLBACK_BYTES=384*1024, MAX_FRAME_BYTES=IRC_RECEIVE_BYTES*6+64;
let scrollbackBytes=0, updateScheduled=false, rosterSignature=null;
function scheduleDraw(){
  if(updateScheduled)return;
  updateScheduled=true;
  requestAnimationFrame(()=>{updateScheduled=false;draw();});
}
function wireDraft(text){
  if(!text.startsWith("/")){
    const destination=joined.get(room)?.label;
    return destination?"PRIVMSG "+destination+" :"+text:null;
  }
  const direct=/^\/(msg|notice)\s+(\S+)\s+(.*)$/i.exec(text);
  if(direct)return (direct[1].toLowerCase()==="msg"?"PRIVMSG":"NOTICE")+" "+direct[2]+" :"+direct[3];
  const action=/^\/me\s+(.*)$/i.exec(text), target=joined.get(room)?.label;
  if(action && target)return "PRIVMSG "+target+" :\x01ACTION "+action[1]+"\x01";
  return null;
}
function inspectDraft(){
  const text=message.value.trim(), line=wireDraft(text);
  const size=line && text?utf8Size(line):0, tooLong=size>IRC_SEND_BYTES;
  const label=size?size+"/"+IRC_SEND_BYTES+" B":"";
  if(meter.textContent!==label)meter.textContent=label;
  meter.hidden=!size;
  meter.dataset.over=String(tooLong);
  message.setAttribute("aria-invalid",String(tooLong));
  return {size,tooLong};
}
const mode = document.querySelector("#mode");
const note = document.querySelector("#note");
const sigil = document.querySelector("#sigil");
const boot = document.querySelector("#boot");
const themes = ["classic", "powershell", "amber"];
const commands = ["/help", "/join", "/theme", "/time", "/find", "/clear", "/art", "/server", "/reconnect", "/connect", "/disconnect", "/nick", "/part", "/names", "/msg", "/install", "/whois", "/list", "/me", "/topic", "/mode", "/away", "/notice", "/invite", "/kick", "/images"];
const roomNames = rooms.map(button => button.dataset.room);
let room = roomNames[0], entries = [], ready = false;
let filter = "", history = [], position = 0;
const hiddenThrough = new Map();
let privateUnread=0;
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
  li.textContent = "*** " + String(text).slice(0,1400);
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
function setAutoImages(enabled) {
  autoImages=enabled;
  setLocal(imagePreference,enabled?"on":"off");
  renderImageToggle();
  draw();
  notify(enabled ? "Auto-render channel images on. Private-message images stay tap-to-view. Image hosts may see your IP address." : "Auto-render images off. Use [view image] to load one.");
}
function renderImageToggle() {
  imageToggle.textContent=autoImages?"[img on]":"[img off]";
  imageToggle.setAttribute("aria-pressed",String(autoImages));
}
imageToggle.addEventListener("click",()=>setAutoImages(!autoImages));
function renderPreview(view,auto) {
  const open=view.choice===true || (auto && view.choice!==false && !view.failed);
  if(!open && view.img){
    view.img.removeAttribute("src");
    view.img.remove();
    view.img=null;
    view.preview.hidden=true;
  }
  view.button.setAttribute("aria-expanded",String(open && !view.failed));
  view.button.textContent=view.failed?"[retry image]":open?"[hide image]":"[view image]";
  if(!open || view.img || view.failed)return;
  const img=document.createElement("img");
  view.img=img;
  img.referrerPolicy="no-referrer";img.decoding="async";img.loading=view.choice===true?"eager":"lazy";
  img.alt="Linked image from "+view.link.host;
  img.addEventListener("error",()=>{
    if(view.img!==img)return;
    img.remove();view.img=null;view.preview.hidden=true;view.failed=true;view.choice=null;
    view.button.textContent="[retry image]";
    view.button.setAttribute("aria-expanded","false");
    view.status.textContent="Could not load the linked image.";
  });
  img.addEventListener("load",()=>{
    if(view.img!==img)return;
    view.status.textContent="";
    if(atBottom() || view.follow) {
      // Follow a preview opened from the current tail without jumping older scrollback.
      if(view.container.isConnected && screen.scrollHeight-screen.clientHeight-screen.scrollTop < 300)jump();
    }
  });
  view.follow=atBottom();
  view.preview.hidden=false;
  view.preview.append(img);
  img.src=view.link.url;
}
function previewControl(link) {
  const container=document.createElement("div");container.className="image-preview";
  const button=document.createElement("button");button.type="button";button.setAttribute("aria-expanded","false");
  button.textContent="[view image]";button.title="Image hosted by "+link.host+"; the host may see your IP address.";
  const host=document.createElement("span");host.className="image-host";host.textContent=link.host;
  const status=document.createElement("span");status.className="image-status";status.setAttribute("role","status");
  const preview=document.createElement("div");preview.className="image-frame";preview.hidden=true;
  const view={container,button,link,choice:null,img:null,failed:false,status,preview};
  button.addEventListener("click",()=>{
    view.choice=!view.img || view.failed;view.failed=false;status.textContent="";
    renderPreview(view,false);
  });
  container.append(button,host,status,preview);
  return view;
}
function messageView(entry) {
  if(rowViews.has(entry.id))return rowViews.get(entry.id);
  const li=document.createElement("li"), stamp=document.createElement("span"), name=document.createElement("span");
  stamp.className="time";stamp.textContent=timeText(entry);
  name.className=entry.nick?"nickname":"terminal-output";
  const n=nickOf(entry.nick);
  name.textContent=entry.style==="action"?"* "+n+" ":entry.nick?"<"+n+"> ":"*** ";
  if(entry.nick)name.classList.add("nick-"+([...n.toLowerCase()].reduce((sum,c)=>sum+c.codePointAt(0),0)%6));
  li.append(stamp,name,document.createTextNode(entry.text));
  const media=entry.nick?imageLinks(entry.text).map(previewControl):[];
  for(const view of media)li.append(view.container);
  const view={li,stamp,media};rowViews.set(entry.id,view);return view;
}
function draw(force = false, preserveTop = false) {
  const stick = !preserveTop && (force || atBottom());
  const channel = joined.get(room);
  win.textContent = room===statusRoom ? "[status]" : "[" + room + "]";
  rooms.forEach(button => {
    const selected=button.dataset.room===room;
    button.setAttribute("aria-pressed",String(selected));
    if(button.dataset.room===statusRoom)button.textContent=privateUnread?"[status +"+privateUnread+"]":"[status]";
    const state=joined.get(button.dataset.room);
    if(state) {
      const label="["+state.label+(state.unread?" +"+state.unread:"")+"]";
      if(button.textContent!==label)button.textContent=label;
    }
  });
  boot.hidden=room!==statusRoom || !artEnabled;
  info.hidden=!channel;
  topic.textContent=channel?.topic || "No topic set";
  membersButton.textContent="[users "+(channel?.members.size??0)+"]";
  membersButton.setAttribute("aria-expanded",String(!!channel && showMembers));
  rosterPanel.hidden=!channel || !showMembers;
  if(!rosterPanel.hidden) {
    const names=[...channel.members.values()].sort((a,b)=>a.localeCompare(b)), signature=names.join("\0");
    if(signature!==rosterSignature){
      rosterSignature=signature;
      rosterList.replaceChildren(...names.map(n=>{const li=document.createElement("li");li.textContent=n;return li;}));
    }
  }
  inspectDraft();
  message.placeholder=channel ? "Message "+channel.label : "Type /help or /join";
  const rows = entries.filter(e=>e.room===room && e.id>(hiddenThrough.get(room)||0) &&
    (!filter || (e.nick+" "+e.text).toLowerCase().includes(filter))).map(messageView);
  const autoRows=new Set(autoImages && channel && !document.hidden ? rows.filter(v=>v.media.length).slice(-12) : []);
  const current=new Set(rows.map(v=>v.li));
  for(const node of [...list.children])if(!current.has(node))node.remove();
  for(const row of rowViews.values()){
    if(!current.has(row.li))for(const media of row.media)renderPreview(media,false);
  }
  let next=list.firstElementChild;
  for(const view of rows){
    view.stamp.hidden=!timestamps || !view.stamp.textContent;
    if(view.li!==next)list.insertBefore(view.li,next);
    next=view.li.nextElementSibling;
    for(const media of view.media)renderPreview(media,autoRows.has(view));
  }
  const oldest=entries[0]?.id;
  for(const key of rowViews.keys())if(key<oldest)rowViews.delete(key);
  if (stick) jump();
}
let artEnabled=true;
function selectRoom(name) {
  if(name!==statusRoom&&!joined.has(name))return;
  room=name;filter="";showMembers=false;
  if(name===statusRoom)privateUnread=0;
  if(joined.has(name))joined.get(name).unread=0;
  draw(true,name===statusRoom && !entries.some(e=>e.room===statusRoom));
}
const nickInput = document.querySelector("#nick");
const connectButton = document.querySelector("#connect");
const sessionButton = document.querySelector("#session");
const installButton = document.querySelector("#install");
const accountField=document.querySelector("#irc-account"), passwordField=document.querySelector("#irc-password");
let credentials=null, auth=null;
const chosen = getLocal("bx-client-nick");
nickInput.value = validNick(chosen) ? chosen : "BX" + String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6,"0");
let ws, active=false, retry, deadline, suspend, delay=1000, currentNick="", id=0, installPrompt;
let terminalError = "";
let listCount=0, reconnectAttempts=0;
function markJoined(label,focus) {
  const key=fold(label);
  let channel=joined.get(key);
  if(!channel) {
    const button=document.createElement("button");button.type="button";button.dataset.room=key;
    button.addEventListener("click",()=>selectRoom(key));
    rooms.push(button);roomNames.push(key);nav.append(button);
    channel={label,key,button,unread:0,topic:"",members:new Map([[fold(currentNick),currentNick]]),snapshot:null};
    joined.set(key,channel);
  }
  if(focus){selectRoom(key);channel.button.scrollIntoView({block:"nearest",inline:"nearest"});}
  else draw();
  return channel;
}
function clearPending(key) {
  const request=pending.get(key);
  if(request)clearTimeout(request.timer);
  pending.delete(key);
  return request;
}
function removeChannel(key) {
  const item=joined.get(key);
  if(!item)return;
  item.button.remove(); joined.delete(key); rooms.splice(rooms.indexOf(item.button),1);roomNames.splice(roomNames.indexOf(key),1);
  if(room===key)selectRoom(statusRoom); else draw();
}
function resetChannels() {
  for(const key of pending.keys())clearPending(key);
  if(room!==statusRoom) nextFocus=room;
  for(const key of joined.keys())removeChannel(key);
}
function add(target,nick,text,style) {
  if(target!==statusRoom&&!joined.has(target))return;
  const safeText=clean(text).slice(0,IRC_RECEIVE_BYTES), safeNick=clean(nick).slice(0,128);
  const bytes=utf8Size(safeText)+utf8Size(safeNick)+48;
  entries.push({room:target,nick:safeNick,text:safeText,id:++id,time:Date.now(),style,bytes});
  scrollbackBytes+=bytes;
  while(entries.length>MAX_LINES || scrollbackBytes>MAX_SCROLLBACK_BYTES)scrollbackBytes-=entries.shift().bytes;
  if(target!==room && nick && joined.has(target)) {
    const channel=joined.get(target);channel.unread=Math.min(99,channel.unread+1);
  }
  scheduleDraw();
}
function connection(value) {
  state.textContent=value;
  state.dataset.live=String(ready);
  connectButton.textContent=sessionButton.textContent=active?"[disconnect]":"[connect]";
  nickInput.disabled=accountField.disabled=passwordField.disabled=active;
  joinControl.disabled=!ready;
  if(!ready)toggleJoin(false);
}
function authFailed(reason) {
  terminalError=reason;active=false;credentials=null;auth=null;notify(reason);ws?.close();
}
function toggleJoin(open) {
  joinForm.hidden=!open;
  joinControl.setAttribute("aria-expanded",String(open));
  if(open){joinField.focus({preventScroll:true});tray.scrollTop=tray.scrollHeight;}
}
function transmit(line) {
  if (ws?.readyState!==1 || ws.bufferedAmount>4096 || !outbound(line)) return false;
  try { ws.send(line); return true; } catch {return false;}
}
function wantJoin(name, focus=true, channelKey="") {
  if(!validChannel(name)) {notify("Usage: /join #channel [key]");return false;}
  if(!ready){notify("Connect first. No channel was opened.");return false;}
  const key=fold(name);
  if(joined.has(key)){if(focus)selectRoom(key);return true;}
  if(pending.has(key)){if(focus)pending.get(key).focus=true;return true;}
  if(joined.size+pending.size>=8){notify("Leave a channel before joining another (limit 8).");return false;}
  if(!transmit("JOIN "+name+(channelKey?" "+channelKey:""))){notify("Could not send the join request.");return false;}
  const item={focus,keyed:!!channelKey,timer:setTimeout(()=>{
    if(!pending.has(key))return;
    clearPending(key); notify("No join confirmation for "+name+" yet. No tab was opened.");
  },12000)};
  pending.set(key,item);
  if(focus)notify("Joining "+name+"…");
  return true;
}
const memberStores=channel=>channel.snapshot?[channel.members,channel.snapshot]:[channel.members];
function onIRC(line) {
  const m=parse(line); if(!m)return;
  const [a,b,c]=m.params;
  if(auth?.on(m))return;
  if(m.command==="001" && auth && !auth.acceptsWelcome()) {authFailed("The server did not confirm IRC account sign-in.");return;}
  const own=fold(m.nick)===fold(currentNick);
  const key=a?fold(a):"", channel=joined.get(key);
  switch(m.command) {
    case "PING": if(a)transmit("PONG :"+a); return;
    case "001":
      currentNick=nickInput.value=a||currentNick;ready=true;delay=1000;reconnectAttempts=0;
      setLocal("bx-client-nick",currentNick);
      clearTimeout(deadline);connection("ONLINE · "+currentNick);
      note.textContent="*** Live IRC. Use [+ join] or /join #channel.";
      add(statusRoom,"","Connected to TwistedNET as "+currentNick);
      for(const name of desired)wantJoin(name,name===nextFocus);
      return;
    case "432": case "433": case "436": case "465":
      if(!ready) {
        terminalError="IRC "+m.command+": "+clean(m.params.at(-1)||"Try another nickname.");
        credentials=null;auth=null;
        active=false;notify(terminalError);ws?.close();
      } else notify("IRC "+m.command+": "+clean(m.params.at(-1)||"Nickname rejected."));
      return;
    case "NICK":
      if(!validNick(a))return;
      for(const view of joined.values())for(const members of memberStores(view)){
        const was=members.get(fold(m.nick));
        if(was){ members.delete(fold(m.nick));members.set(fold(a),was.slice(0,was.length-m.nick.length)+a); }
      }
      if(own){currentNick=nickInput.value=a;setLocal("bx-client-nick",a);connection("ONLINE · "+a);}
      draw();return;
    case "JOIN":
      if(!validChannel(a))return;
      if(own && ready) {
        const request=clearPending(key);
        if(!request?.keyed && a.length)desired.add(key);
        const view=markJoined(a,!!request?.focus);
        add(view.key,"","Joined "+view.label);
      } else if(channel && validNick(m.nick)) {
        memberStores(channel).forEach(members=>{if(members.size<1000 || members.has(fold(m.nick)))members.set(fold(m.nick),m.nick);});scheduleDraw();
      }
      return;
    case "PART": case "KICK": {
      if(!channel)return;
      const kicked=m.command==="KICK";
      const who=kicked?b:m.nick;
      if(who && fold(who)===fold(currentNick)){
        clearPending(key);desired.delete(key);removeChannel(key);
        add(statusRoom,"",(kicked?"Kicked from ":"Left ")+a+(kicked && c?": "+c:""));
      } else if(who){
        memberStores(channel).forEach(members=>members.delete(fold(who)));draw();
      }
      return;
    }
    case "QUIT":
      for(const view of joined.values())memberStores(view).forEach(members=>members.delete(fold(m.nick)));
      draw();return;
    case "PRIVMSG":
      if(typeof b==="string" && a) {
        const action=/^ACTION (.*)$/.exec(b), body=action?action[1]:b;
        if(channel)add(key,m.nick,body,action?"action":undefined);
        else if(key===fold(currentNick) && validNick(m.nick)){
          if(room!==statusRoom)privateUnread=Math.min(99,privateUnread+1);
          add(statusRoom,m.nick,"[PM] "+body);
          if(room!==statusRoom)notify("Private message from "+m.nick+". Check [status].");
        }
      }
      return;
    case "NOTICE": if(b) add(channel?key:statusRoom,"",m.nick+": "+b);return;
    case "TOPIC": if(channel){channel.topic=clean(b||"");add(key,"","Topic: "+(b||"(cleared)"));}return;
    case "331": case "332": {
      const view=b && joined.get(fold(b));
      if(view){view.topic=clean(c||"");draw();}
      return;
    }
    case "353": {
      const view=c&&joined.get(fold(c)); if(!view||!m.params[3])return;
      if(!view.snapshot)view.snapshot=new Map();
      for(const token of m.params[3].split(" ")){
        const n=token.replace(/^[~&@%+]+/,"").split("!")[0];
        if(validNick(n)&&view.snapshot.size<1000)view.snapshot.set(fold(n),token.split("!")[0]);
      }
      return;
    }
    case "366": {
      const view=b&&joined.get(fold(b));
      if(view?.snapshot){view.members=view.snapshot;view.snapshot=null;draw();}
      return;
    }
    case "MODE": if(channel)add(key,"","Mode "+m.params.slice(1).join(" ")+" by "+m.nick);return;
    case "INVITE": add(statusRoom,"",m.nick+" invited you to "+(b||"a channel"));return;
    case "321": listCount=0;return;
    case "322": if(++listCount<=80)add(statusRoom,"",[`${b||""} [${c||0}]`,m.params[3]||""].join(" "));return;
    case "323": add(statusRoom,"",listCount>80?"Channel list: first 80 of "+listCount:"End of channel list");return;
    case "403": case "405": case "407": case "437": case "471": case "473": case "474": case "475": case "476": case "477": case "489": case "520":
      if(b && validChannel(b)){
        const denied=fold(b);clearPending(denied);if(!joined.has(denied))desired.delete(denied);
      }
      notify("IRC "+m.command+": "+clean(m.params.slice(1).join(" ")));return;
    case "404": case "401": case "ERROR":
      notify(clean(m.params.join(" ")));return;
    default:
      if(/^3(?:0[156]|1[12789]|2[49]|30|38|67|68|78|79)$/.test(m.command))add(statusRoom,"",m.params.slice(1).join(" "));
      else if(/^[45]\d\d$/.test(m.command))notify("IRC "+m.command+": "+clean(m.params.slice(1).join(" ")));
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
  auth=null;
  const next=new WebSocket(new URL("/api/ws",location.href).href.replace(/^http/,"ws"));
  ws=next;
  deadline=setTimeout(()=>{ if(ws===next && !ready) next.close(); },18000);
  next.onmessage=e=>{
    if(ws!==next || typeof e.data!=="string" || e.data.length>MAX_FRAME_BYTES || utf8Size(e.data)>MAX_FRAME_BYTES) return;
    try {
      const value=JSON.parse(e.data);
      if(value.ready===true) {
        if(credentials){
          auth=saslAgent(credentials.account,credentials.password,transmit,authFailed);
          auth.start();
        }
        if(active){transmit("NICK "+currentNick);transmit("USER bitchx 0 * :BitchX Next");}
      } else if(typeof value.line==="string" && utf8Size(value.line)<=IRC_RECEIVE_BYTES)onIRC(value.line);
    } catch {}
  };
  next.onclose=e=>{
    if(ws!==next)return;
    ws=undefined; ready=false; auth=null; resetChannels(); clearTimeout(deadline);
    connection(active && !document.hidden?"RECONNECTING…":"OFFLINE");
    if(terminalError){artEnabled=true;selectRoom(statusRoom);note.textContent="*** "+terminalError;}
    else note.textContent="*** "+(e.reason||"Disconnected. If this persists, reload the app and check your sign-in.");
    if(active && !document.hidden && navigator.onLine && ++reconnectAttempts<=6) {
      retry=setTimeout(openSession,delay); delay=Math.min(delay*2,30000);
    } else if(active && reconnectAttempts>6) {active=false;credentials=null;connection("OFFLINE");notify("Reconnect paused. Tap Connect to try again.");}
  };
}
function disconnect(manual=true) {
  if(manual){active=false;credentials=null;}
  auth=null;
  clearTimeout(retry); clearTimeout(deadline); clearTimeout(suspend);
  if(ready)transmit("QUIT :BitchX Next closed");
  const old=ws; ws=undefined; old?.close();
  ready=false; resetChannels(); connection(manual?"OFFLINE":"PAUSED");
  note.textContent=manual?"*** Disconnected. No background session is running.":"*** Session paused while the app is out of view.";
}
function start(nick) {
  if(nick && active)disconnect();
  if(nick)nickInput.value=nick;
  if(!active) {
    const account=accountField.value.trim(),password=passwordField.value;
    if(account || password){
      if(!plainFrames(account,password)){notify("Enter both a valid IRC account and password, or leave both blank.");return;}
      credentials={account,password};passwordField.value="";
    } else credentials=null;
  }
  delay=1000; reconnectAttempts=0; active=true;openSession();
}
function toggle() { if(active)disconnect();else start(); }
connectButton.addEventListener("click",toggle); sessionButton.addEventListener("click",toggle);
for(const field of [nickInput,accountField,passwordField])field.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();start();}});
function install() {
  if(navigator.standalone || matchMedia("(display-mode: standalone)").matches) return notify("Already installed and running as an app.");
  if(installPrompt){void installPrompt.prompt();installPrompt=null;return;}
  notify("iPhone: open this page in Safari, tap Share → Add to Home Screen, turn on Open as Web App, and tap Add. On other browsers, open the browser menu and choose Install app.");
}
window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();installPrompt=e;});
installButton.addEventListener("click",install);
function showHelp() {
  notify("/connect [nick] · /disconnect · /reconnect · /server\n    /join #channel [key] · /part [#channel] · /names · /list\n    /msg nick text · /me action · /notice target text · /whois nick\n    /nick newname · /topic [text] · /mode [flags] · /away [message]\n    /invite nick · /kick nick [reason] · /find [text] · /clear\n    /art on|off · /theme classic|powershell|amber · /time on|off · /images on|off · /install");
}
function sendChat(target,text, type="PRIVMSG", action=false) {
  if(!ready || (validChannel(target)&&!joined.has(fold(target)))) {notify("Connect and join before sending. Nothing was sent.");return false;}
  const line=type+" "+target+" :"+(action?"\x01ACTION "+text+"\x01":text), size=utf8Size(line);
  if(size>IRC_SEND_BYTES){notify("Draft kept: "+(size-IRC_SEND_BYTES)+" bytes over the IRC limit. Shorten it and try again.");return false;}
  if(!transmit(line)) {notify("Not sent. The draft is still in the input.");return false;}
  if(validChannel(target))add(fold(target),currentNick,(type==="NOTICE"?"[notice] ":"")+text, action?"action":undefined);
  else if(!isService(target))add(statusRoom,currentNick,"[to "+target+"] "+text);
  else notify("Sent to "+target+".");
  return true;
}
const isService=n=>/^(?:nickserv|chanserv|memoserv|operserv|hostserv|botserv|saslserv|authserv|accountserv|services)$/i.test(n);
function localCommand(text) {
  const match=/^(\S+)(?:\s+(.*))?$/.exec(text); if(!match)return false;
  const command=match[1].toLowerCase(), arg=match[2]||"", args=arg.split(/\s+/), first=args[0];
  const here=joined.get(room)?.label;
  const relay=(line)=>{if(!ready||!transmit(line)){notify("Not sent. Check the connection or see /help for syntax.");return false;}return true;};
  switch(command) {
    case "/help": showHelp(); break;
    case "/connect": start(arg);break;
    case "/disconnect": disconnect();break;
    case "/reconnect": if(active){disconnect(false);openSession();}else start();break;
    case "/server": notify("TwistedNET · irc.twistednet.org:6697 (TLS) · "+state.textContent);break;
    case "/nick":
      if(!validNick(arg)){notify("Usage: /nick newname");return false;}
      if(ready)return relay("NICK "+arg);
      if(!active)nickInput.value=arg;else notify("Wait for connection or disconnect first.");
      break;
    case "/join": return wantJoin(first,true,args[1]||"");
    case "/part": {
      const target=first||here;
      if(!target || !joined.has(fold(target))) {notify("Choose a channel you joined first.");return false;}
      return relay("PART "+target);
    }
    case "/names": if(!here){notify("Join a channel to see who is there.");return false;}showMembers=true;draw();return relay("NAMES "+here);
    case "/list": if(relay("LIST")){listCount=0;selectRoom(statusRoom);return true;}return false;
    case "/whois": if(!validNick(first))return false;if(relay("WHOIS "+first)){selectRoom(statusRoom);return true;}return false;
    case "/msg": case "/notice": {
      const body=arg.slice(first.length).trimStart();
      if(!body || !(validNick(first)||(command==="/notice"&&validChannel(first)))){notify("Usage: "+command+" target text");return false;}
      return sendChat(first,body,command==="/msg"?"PRIVMSG":"NOTICE");
    }
    case "/me": if(here && arg)return sendChat(here,arg,"PRIVMSG",true);notify("/me needs a joined channel and an action.");return false;
    case "/topic": if(here)return relay("TOPIC "+here+(arg?" :"+arg:""));notify("Join a channel first.");return false;
    case "/mode": if(here)return relay("MODE "+here+(arg?" "+arg:""));notify("Join a channel first.");return false;
    case "/away": return relay("AWAY"+(arg?" :"+arg:""));
    case "/invite": if(here && validNick(first))return relay("INVITE "+first+" "+here);notify("Join a channel first, then /invite nick.");return false;
    case "/kick": if(here && validNick(first))return relay("KICK "+here+" "+first+(args.length>1?" :"+arg.slice(first.length).trimStart():""));notify("Usage in a joined channel: /kick nick [reason]");return false;
    case "/theme": if(themes.includes(arg.toLowerCase())){setTheme(arg.toLowerCase());notify("Theme: "+arg.toLowerCase());}else notify("Themes: "+themes.join(", "));break;
    case "/time": if(arg==="on"||arg==="off"){timestamps=arg==="on";setLocal("bx-ts",arg);draw();}else notify("Usage: /time on|off");break;
    case "/find": filter=arg.toLowerCase();draw();notify(arg?"Filter: "+arg:"Filter cleared.");break;
    case "/clear": hiddenThrough.set(room,id);output.replaceChildren();draw();break;
    case "/art":
      if(arg==="off"){artEnabled=false;draw();}
      else if(!arg||arg==="on"){artEnabled=true;selectRoom(statusRoom);screen.scrollTop=0;screen.focus({preventScroll:true});}
      else notify("Usage: /art on|off");break;
    case "/images":
      if(arg==="on"||arg==="off")setAutoImages(arg==="on");else notify("Auto-render images is "+(autoImages?"on":"off")+". Use /images on|off.");
      break;
    case "/install": install();break;
    default: notify("Unknown command. Type /help.");return false;
  }
  return true;
}
rooms[0].addEventListener("click",()=>selectRoom(statusRoom));
membersButton.addEventListener("click",()=>{showMembers=!showMembers;draw();});
joinControl.addEventListener("click",()=>toggleJoin(joinForm.hidden));
joinForm.addEventListener("submit",e=>{e.preventDefault();if(wantJoin(joinField.value.trim())){joinField.value="";toggleJoin(false);}});
document.querySelector("#join-dev").addEventListener("click",()=>{if(wantJoin("#dev"))toggleJoin(false);});
document.querySelector("#help").addEventListener("click",showHelp);
document.querySelector("#bottom").addEventListener("click",jump);
document.addEventListener("keydown",e=>{
  const target=roomNames[Number(e.key)-1];
  if(e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && /^[1-9]$/.test(e.key) && target){e.preventDefault();selectRoom(target);message.focus();}
});
function fitComposer() {
  inspectDraft();
  const keepBottom=atBottom();
  message.style.height="auto";
  message.style.height=message.scrollHeight+"px";
  if(keepBottom)jump();
}
message.addEventListener("input",()=>{
  if(/[\r\n]/.test(message.value) || message.value.length>MAX_DRAFT_UNITS){
    const cursor=message.selectionStart;
    const prefix=message.value.slice(0,cursor).replace(/[\r\n]+/g," ");
    const normalized=message.value.replace(/[\r\n]+/g," ");
    message.value=normalized.slice(0,MAX_DRAFT_UNITS).replace(/[\ud800-\udbff]$/,"");
    if(normalized.length>MAX_DRAFT_UNITS)notify("The draft reached its editing limit.");
    message.setSelectionRange(prefix.length,prefix.length);
  }
  fitComposer();
});
message.addEventListener("beforeinput",e=>{
  if(!e.isComposing && e.cancelable && ["insertLineBreak","insertParagraph"].includes(e.inputType)){
    e.preventDefault();
    form.requestSubmit();
  }
});
message.addEventListener("keydown",e=>{
  if(e.isComposing || e.keyCode===229)return;
  if(e.key==="Enter"){e.preventDefault();if(!e.repeat)form.requestSubmit();return;}
  if(e.key==="ArrowUp" && position>0){e.preventDefault();message.value=history[--position];fitComposer();}
  else if(e.key==="ArrowDown" && position<history.length){e.preventDefault();message.value=history[++position]??"";fitComposer();}
  else if(e.key==="Tab" && !e.shiftKey && message.value.startsWith("/") && !message.value.includes(" ")){
    const hits=commands.filter(c=>c.startsWith(message.value.toLowerCase()));if(hits.length===1 && hits[0]!==message.value){e.preventDefault();message.value=hits[0]+" ";fitComposer();}
  }
});
form.addEventListener("submit",e=>{
  e.preventDefault();
  const text=message.value.trim();if(!text)return;
  if(text.length>MAX_DRAFT_UNITS){notify("Draft kept: shorten the text before sending.");return;}
  if(!text.startsWith("/") && !joined.has(room)) {
    notify("No joined channel selected. Use /join #channel or /msg nick text. Draft kept.");
    return;
  }
  if(!(text.startsWith("/")?localCommand(text):sendChat(joined.get(room).label,text)))return;
  if(!/^\/(?:msg|notice|mode)\s+/i.test(text) && !/^\/join\s+\S+\s+/i.test(text))history=[...history,text].slice(-50);
  position=history.length;message.value="";fitComposer();
});
document.addEventListener("visibilitychange",()=>{
  clearTimeout(suspend);
  if(document.hidden){clearTimeout(retry);if(active)suspend=setTimeout(()=>disconnect(false),1500);}
  else {draw();if(active)openSession();}
});
window.addEventListener("pagehide",()=>disconnect(true));
window.addEventListener("pageshow",()=>{if(active)openSession();});
window.addEventListener("offline",()=>{if(active)disconnect(false);});
window.addEventListener("online",()=>{if(active)openSession();});
let viewFrame=0;
function fit(){
  const vv=window.visualViewport;
  if(vv && vv.scale!==1)return; // Preserve user pinch-zoom.
  const h=Math.max(1,Math.floor(vv?.height??window.innerHeight)),w=Math.max(1,Math.floor(vv?.width??window.innerWidth));
  const root=document.documentElement;
  root.style.setProperty("--viewport",h+"px");
  root.style.setProperty("--viewport-width",w+"px");
  root.style.setProperty("--viewport-top",Math.max(0,Math.round(vv?.offsetTop??0))+"px");
  root.style.setProperty("--viewport-left",Math.max(0,Math.round(vv?.offsetLeft??0))+"px");
  root.dataset.compact=h<360?"short":"normal";
  if(document.activeElement===joinField)tray.scrollTop=tray.scrollHeight;
  fitComposer();
}
function scheduleFit(){if(viewFrame)return;viewFrame=requestAnimationFrame(()=>{viewFrame=0;fit();});}
window.visualViewport?.addEventListener("resize",scheduleFit);
window.visualViewport?.addEventListener("scroll",scheduleFit);
window.addEventListener("resize",scheduleFit);
fit();
renderImageToggle();connection("OFFLINE");draw();
if("serviceWorker" in navigator)navigator.serviceWorker.register("/sw.js").catch(()=>{});
