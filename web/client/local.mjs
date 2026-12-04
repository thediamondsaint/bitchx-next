import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import server from "./api/ws.js";
const types={".html":"text/html",".js":"text/javascript",".mjs":"text/javascript",".css":"text/css",".webmanifest":"application/manifest+json",".svg":"image/svg+xml",".png":"image/png",".txt":"text/plain"};
const fallback=server.listeners("request")[0];
server.removeListener("request",fallback);
server.on("request",async (req,res)=>{
  const p=req.url?.split("?")[0];
  if(p==="/api/ws")return fallback(req,res);
  if(!/^\/(?:[a-z0-9.-]+)?$/.test(p||"") || p.includes(".."))return res.writeHead(404).end();
  const f=p==="/"?"index.html":p.slice(1);
  const content=types[f.slice(f.lastIndexOf("."))];
  if(!content)return res.writeHead(404).end();
  try {const data=await readFile(fileURLToPath(new URL("public/"+f,import.meta.url)));res.writeHead(200,{"Content-Type":content}).end(data);}
  catch {res.writeHead(404).end();}
});
server.listen(Number(process.env.PORT)||4177,"127.0.0.1");
