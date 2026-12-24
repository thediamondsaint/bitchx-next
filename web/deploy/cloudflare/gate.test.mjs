import { strict as assert } from "node:assert";
import { test } from "node:test";
import { gate } from "./gate.mjs";

const origin = "https://preview.invalid";
const env = {BX_PUBLIC_ORIGIN:origin, BX_OWNER_EMAIL:"owner@example.invalid"};
const access = { getIdentity:async () => ({email:"Owner@example.invalid"}) };
const req = (path, opts) => new Request(origin+path,opts);

test("missing access, wrong owner, and other hosts cannot reach the runtime", async () => {
  const blocked = () => assert.fail("forwarded blocked request");
  assert.equal((await gate(req("/"),env,{},blocked)).status,403);
  assert.equal((await gate(req("/"),env,{access:{getIdentity:async()=>({email:"other@example.invalid"})}},blocked)).status,403);
  assert.equal((await gate(new Request("https://wrong.invalid/"),env,{access},blocked)).status,403);
  assert.equal((await gate(req("/admin"),env,{access},blocked)).status,404);
  assert.equal((await gate(req("/api/history",{method:"POST",headers:{Origin:"https://wrong.invalid","Content-Type":"application/json"}}),env,{access},blocked)).status,403);
});
test("only the signed-in owner gets the known UI and same-origin JSON route",async () => {
  const send = request => new Response(request.method);
  assert.equal(await (await gate(req("/"),env,{access},send)).text(),"GET");
  assert.equal(await (await gate(req("/api/history",{method:"POST",headers:{Origin:origin,"Content-Type":"application/json"}}),env,{access},send)).text(),"POST");
});
