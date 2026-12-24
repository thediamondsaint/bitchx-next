import { DurableObject } from "cloudflare:workers";
import { gate } from "./gate.mjs";

const KEEPALIVE_MS = 5 * 60 * 1000;
const IDLE_MS = 20 * 60 * 1000;
const INTERNAL = "http://127.0.0.1:8765";
export default {
  fetch(request, env, ctx) {
    return gate(request, env, ctx, incoming => env.BX_CONTAINER.getByName("owner").fetch(incoming));
  },
};

export class BitchxContainer extends DurableObject {
  async boot() {
    const c = this.ctx.container;
    const key = this.env.BX_CONTAINER_KEY;
    if (!/^[a-f0-9]{64}$/i.test(key ?? "")) throw new Error("Missing private gateway secret");
    if (!c.running) {
      c.start({
        env: {
          BX_CONTAINER_KEY: key,
          BX_LIVE: this.env.BX_LIVE ?? "false",
          BX_IRC_NICK: this.env.BX_IRC_NICK ?? "",
        },
        enableInternet: this.env.BX_LIVE === "true",
      });
      await c.setInactivityTimeout(IDLE_MS);
    }
    return c.getTcpPort(8765);
  }
  async fetch(request) {
    try {
      const port = await this.boot();
      const path = new URL(request.url).pathname;
      const headers = new Headers({"X-BX-Container-Key":this.env.BX_CONTAINER_KEY});
      if (request.method === "POST") {
        headers.set("Origin", INTERNAL);
        headers.set("Content-Type","application/json");
      }
      const target = INTERNAL + path;
      const response = await port.fetch(target, {method:request.method,headers,body:request.body,redirect:"manual"});
      if (response.ok && this.env.BX_LIVE === "true" && this.env.BX_KEEPALIVE === "true" &&
          (await this.ctx.storage.getAlarm()) === null) {
        await this.ctx.storage.setAlarm(Date.now() + KEEPALIVE_MS);
      }
      const out = new Headers(response.headers);
      out.set("Cache-Control", "private, no-store");
      return new Response(response.body, {status:response.status,headers:out});
    } catch {
      return new Response("The private service is starting or unavailable. Try again shortly.", {status:503, headers:{"Cache-Control":"no-store"}});
    }
  }
  async alarm() {
    if (this.env.BX_LIVE !== "true" || this.env.BX_KEEPALIVE !== "true") return;
    try {
      const port = await this.boot();
      const response = await port.fetch(INTERNAL + "/", {headers:{"X-BX-Container-Key":this.env.BX_CONTAINER_KEY}});
      if (response.body) await response.body.cancel();
    } finally {
      await this.ctx.storage.setAlarm(Date.now() + KEEPALIVE_MS);
    }
  }
}
