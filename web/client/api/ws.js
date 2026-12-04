import http from "node:http";
import tls from "node:tls";
import { WebSocketServer } from "ws";
import { outbound, IRC_RECEIVE_BYTES } from "../public/irc.mjs";

const server = http.createServer((req,res) => res.writeHead(426, {"Content-Type":"text/plain"}).end("BitchX Next requires a WebSocket connection."));
const wss = new WebSocketServer({ noServer: true, maxPayload: 512, perMessageDeflate:false });
const host = "irc.twistednet.org";
server.on("upgrade", (req,socket,head) => {
  let origin;
  try { origin = new URL(req.headers.origin); } catch {}
  if (req.url !== "/api/ws" || origin?.host !== req.headers.host ||
      (origin?.protocol !== "https:" && !(process.env.NODE_ENV==="test" && origin?.protocol==="http:")) ||
      wss.clients.size >= 12) {
    socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n"); return;
  }
  wss.handleUpgrade(req,socket,head, ws => wss.emit("connection",ws));
});
// Bound bytes before decoding. One fixed buffer prevents unbounded partial lines.
export function lineBuffer(onLine, max=IRC_RECEIVE_BYTES) {
  const buffer=Buffer.alloc(max+1);
  let used=0;
  return function receive(raw) {
    const chunk=Buffer.isBuffer(raw)?raw:Buffer.from(raw);
    for(let offset=0;offset<chunk.length;){
      const at=chunk.indexOf(10,offset), end=at<0?chunk.length:at;
      const count=end-offset;
      if(used+count>buffer.length)return false;
      chunk.copy(buffer,used,offset,end);
      used+=count;
      if(at<0) {
        if(used===buffer.length && buffer[used-1]!==13)return false;
        break;
      }
      const length=used && buffer[used-1]===13 ? used-1 : used;
      if(length>max)return false;
      if(length && onLine(buffer.toString("utf8",0,length))===false)return false;
      used=0;offset=end+1;
    }
    return true;
  };
}
export function bridge(ws, dial = () => tls.connect({ host, port:6697, servername:host, minVersion:"TLSv1.2", rejectUnauthorized:true })) {
  const irc = dial();
  let closing = false, connected = false, bucket = 12, last = Date.now(), pong = true;
  const start = setTimeout(() => stop(1013,"TwistedNET timed out"), 12000);
  const heartbeat = setInterval(() => {
    if (!pong) return stop(1001,"Browser disconnected");
    pong = false; ws.ping();
  },20000);
  function stop(code, reason) {
    if (closing) return;
    closing = true; clearTimeout(start); clearInterval(heartbeat); irc.destroy();
    if(ws.readyState===1) ws.close(code,reason);
  }
  ws.on("pong",()=>{pong=true;});
  ws.on("close",()=>stop(1000,"Closed"));
  ws.on("error",()=>stop(1011,"Browser socket failed"));
  irc.on("secureConnect",()=>{
    if (closing) return;
    clearTimeout(start); connected=true;
    ws.send(JSON.stringify({ready:true}));
  });
  const receive=lineBuffer(line=>{
    if(ws.readyState!==1||ws.bufferedAmount>131072)return false;
    if(/[\r\n\0]/.test(line))return true;
    ws.send(JSON.stringify({line}));
    return true;
  });
  irc.on("data",chunk=>{
    if(!closing && connected && !receive(chunk))stop(1009,"IRC input exceeded limit");
  });
  irc.on("end",()=>stop(1012,"TwistedNET ended the session"));
  irc.on("close",()=>stop(1012,"TwistedNET disconnected"));
  irc.on("error",()=>stop(1011,"Could not reach TwistedNET securely"));
  ws.on("message",(data,isBinary) => {
    if (closing || !connected || isBinary) return stop(1008,"Unexpected input");
    const line=data.toString("utf8");
    if (!outbound(line)) return stop(1008,"Invalid IRC command");
    const now=Date.now(); bucket=Math.min(12,bucket+(now-last)/850); last=now;
    if (bucket<1 || irc.writableLength>16384) return stop(1008,"Slow down");
    bucket--; irc.write(line+"\r\n");
  });
}
wss.on("connection", ws=>bridge(ws));
export default server;
