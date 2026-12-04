import {test} from "node:test";
import assert from "node:assert/strict";
import {EventEmitter, once} from "node:events";
import {WebSocket,WebSocketServer} from "ws";
import {parse,outbound,validNick,fold,clean} from "./public/irc.mjs";
import server,{bridge,lineBuffer} from "./api/ws.js";
test("IRC parsing and validated commands",()=>{
  assert.deepEqual(parse("@id=x :N!u@host PRIVMSG #twisted :hello world"),{nick:"N",command:"PRIVMSG",params:["#twisted","hello world"]});
  assert.deepEqual(parse("PING :server"),{nick:"",command:"PING",params:["server"]});
  assert.equal(parse("foo\nQUIT"),null);
  assert.equal(validNick("Saint[dot]"),true);
  assert.equal(fold("N[dot]"),"n{dot}");
  assert.equal(clean("\x0304hi\u202e"),"hi");
  for(const command of ["NICK Saint[dot]","USER bitchx 0 * :BitchX Next","PRIVMSG #twisted :hello there","JOIN #dev","PART #dev","PONG :server","NAMES #dev","JOIN #x key","LIST","WHOIS Alice","AWAY","AWAY :out now","NOTICE Alice :hello","TOPIC #dev :new topic","MODE #dev +m","INVITE Alice #dev","KICK #dev Alice :reason","QUIT :BitchX Next closed"]) assert.equal(outbound(command),true,command);
  for(const command of ["PRIVMSG #dev :x\r\nQUIT","PRIVMSG #dev :"+"🧪".repeat(128),"OPER root password","CONNECT 127.0.0.1","JOIN #a,#b","JOIN #x :two words","INVITE Alice #x #y","WHEREIS root","MODE #x +m extra extra extra extra extra extra extra",":Spoof PRIVMSG #dev :x","@tag=x PRIVMSG #dev :x","PRIVMSG #dev :x\0"])assert.equal(outbound(command),false,command);
});
test("bridge separates IRC lines, forwards commands and drops on close",async ()=>{
 const wss=new WebSocketServer({host:"127.0.0.1",port:0});
 await once(wss,"listening");
 class Upstream extends EventEmitter{
  setEncoding(){} write(v){this.emit("written",v);} destroy(){this.dead=true;}
 }
 const irc=new Upstream();
 wss.once("connection",peer=>{bridge(peer,()=>irc);irc.emit("secureConnect");});
 const c=new WebSocket("ws://127.0.0.1:"+wss.address().port);
 const got=[];
 c.on("message",b=>{got.push(JSON.parse(b));});
 await once(c,"open");
 const sent=once(irc,"written");c.send("NICK test");
 assert.deepEqual(await sent,["NICK test\r\n"]);
 const data=once(c,"message");irc.emit("data",":serv 001 te");irc.emit("data","st :hello\r\n");
 await data; assert.deepEqual(got,[{ready:true},{line:":serv 001 test :hello"}]);
 const closed=once(c,"close");c.send("OPER root password");assert.equal((await closed)[0],1008);
 assert.equal(irc.dead,true);await new Promise(resolve=>wss.close(resolve));
});
test("HTTP upgrade rejects cross-origin handshakes before dialing",async()=>{
 server.listen(0,"127.0.0.1");await once(server,"listening");
 try{
  const peer = new WebSocket("ws://127.0.0.1:"+server.address().port+"/api/ws",{origin:"https://example.com"});
  assert.match((await once(peer,"error"))[0].message,/403/);
 }finally{await new Promise(resolve=>server.close(resolve));}
});

test("IRC receive caps raw bytes and preserves Unicode across chunks",()=>{
 const seen=[];
 const receive=lineBuffer(line=>{seen.push(line);},12);
 const bytes=Buffer.from("x🙂 y\r\n");
 assert.equal(receive(bytes.subarray(0,3)),true);
 assert.equal(receive(bytes.subarray(3,7)),true);
 assert.equal(receive(bytes.subarray(7)),true);
 assert.equal(receive(Buffer.from("123456789012\r")),true);
 assert.equal(receive(Buffer.from("\nOK\n")),true);
 assert.deepEqual(seen,["x🙂 y","123456789012","OK"]);
 assert.equal(receive(Buffer.from("🙂🙂🙂🙂")),false);
});
test("IRC send limit counts UTF-8 and includes the channel prefix",()=>{
 const prefix="PRIVMSG #twisted :";
 const exact=prefix+"😀".repeat(123);
 assert.equal(Buffer.byteLength(exact),510);
 assert.equal(outbound(exact),true);
 assert.equal(outbound(exact+"é"),false);
});
