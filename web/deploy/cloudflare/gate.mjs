const READ = new Set(["/", "/api/history", "/app.js", "/style.css",
  "/manifest.webmanifest", "/icon.svg", "/sw.js", "/legacy-art-license.txt"]);
function reply(error, status) {
  return new Response(error, {status, headers:{"Cache-Control":"no-store"}});
}
export async function gate(request, env, ctx, forward) {
  if (!env.BX_OWNER_EMAIL || !env.BX_PUBLIC_ORIGIN) return reply("Private preview is not configured.", 503);
  if (!ctx.access) return reply("Sign in to access this private preview.", 403);
  let identity;
  try { identity = await ctx.access.getIdentity(); } catch { return reply("Sign in required.", 403); }
  if (typeof identity?.email !== "string" || identity.email.toLowerCase() !== env.BX_OWNER_EMAIL.toLowerCase()) {
    return reply("This account is not authorized.", 403);
  }
  const url = new URL(request.url);
  if (url.origin !== env.BX_PUBLIC_ORIGIN) return reply("Unexpected host.", 403);
  if (request.method === "GET" || request.method === "HEAD") {
    if (!READ.has(url.pathname)) return reply("Not found.", 404);
  } else if (request.method === "POST" && url.pathname === "/api/history") {
    if (request.headers.get("Origin") !== url.origin) return reply("Unexpected request origin.", 403);
    if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("Content-Type") ?? "")) {
      return reply("Expected JSON.", 415);
    }
  } else return reply("Not found.", 404);
  return forward(request);
}
