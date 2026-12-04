import {test} from "node:test";
import assert from "node:assert/strict";
import {saslAgent,plainFrames} from "./public/sasl.mjs";
import {parse,outbound} from "./public/irc.mjs";
test("IRCv3 SASL negotiates PLAIN and does not register until accepted",()=>{
 const sent=[],failures=[];
 const a=saslAgent("example","fake-pass",s=>{sent.push(s);return outbound(s);},r=>failures.push(r));
 a.start();
 assert.equal(a.acceptsWelcome(),false);
 for(const l of [":irc CAP * LS * :server-time",":irc CAP * LS :sasl=PLAIN",":irc CAP * ACK :sasl","AUTHENTICATE +",":irc 903 example :Success"])assert.equal(a.on(parse(l)),true);
 assert.equal(a.acceptsWelcome(),true);
 assert.deepEqual(sent,["CAP LS 302","CAP REQ :sasl","AUTHENTICATE PLAIN","AUTHENTICATE AGV4YW1wbGUAZmFrZS1wYXNz","CAP END"]);
 assert.deepEqual(failures,[]);
});
test("SASL fails closed, validates input and marks exact 400-byte frames",()=>{
 const events=[];const a=saslAgent("example","bad-pass",s=>{events.push(s);return true;},r=>events.push(r));
 a.start();a.on(parse(":irc CAP * LS :sasl=EXTERNAL"));
 assert.equal(a.acceptsWelcome(),false);assert.match(events[1],/did not offer/);
 assert.equal(plainFrames("bad\0account","test"),null);
 const f=plainFrames("a","a".repeat(297));assert.equal(f.length,2);assert.equal(f[0].slice(13).length,400);assert.equal(f[1],"AUTHENTICATE +");
 assert.equal(outbound("AUTHENTICATE a\r\nQUIT"),false);
 assert.equal(outbound("CAP REQ :unsupported"),false);
});
