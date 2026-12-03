// SPDX-License-Identifier: AGPL-3.0-only
// Batvia AI: authenticated, single-tenant OpenAI-compatible translation gateway.
// Node.js 22+. Bind to loopback by default; expose only through an HTTPS reverse proxy.
import http from "node:http";
import { timingSafeEqual } from "node:crypto";
const access = process.env.BATVIA_ACCESS_TOKEN || "";
const upstream = new URL(process.env.BATVIA_UPSTREAM_URL || "http://127.0.0.1:11434/v1/chat/completions");
const model = process.env.BATVIA_MODEL || "qwen2.5:7b";
const upstreamKey = process.env.BATVIA_UPSTREAM_KEY || "";
if (access.length < 32 || !["http:", "https:"].includes(upstream.protocol)) throw new Error("Configure a random BATVIA_ACCESS_TOKEN (32+ chars) and a valid upstream URL.");
const maxBody = 64 * 1024;
const limit = 120;
let times = [];
let inFlight = 0;
function authorized(req) {
  const a = Buffer.from(req.headers.authorization || "");
  const b = Buffer.from("Bearer " + access);
  return a.length === b.length && timingSafeEqual(a, b);
}
function send(res, status, obj) {
  res.writeHead(status, {"Content-Type": "application/json", "Cache-Control": "no-store"});
  res.end(JSON.stringify(obj));
}
function failure(res, status, message) { send(res, status, {error: {message}}); }
async function read(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBody) throw new Error("size");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
const server = http.createServer(async (req,res) => {
  if (req.method === "GET" && req.url === "/health") return send(res, 200, {status:"ok"});
  if (req.method !== "POST" || req.url !== "/v1/chat/completions") return failure(res,404,"Not found");
  if (!authorized(req)) return failure(res,401,"Invalid Batvia access token");
  const now = Date.now();
  times = times.filter(t => now-t < 60000);
  if (times.length >= limit || inFlight >= 4) {
    res.setHeader("Retry-After","2");
    return failure(res,429,"Translation service busy");
  }
  times.push(now); inFlight++;
  try {
    let body;
    try { body = await read(req); } catch { if (!res.destroyed) failure(res,400,"Invalid or oversized request"); return; }
    if (!Array.isArray(body?.messages) || body.messages.length < 1 || body.messages.length > 32 ||
        body.messages.some(m => !["system","user","assistant"].includes(m?.role) || typeof m.content !== "string" || m.content.length > 24000))
      return failure(res,400,"Invalid translation messages");
    const headers = {"Content-Type":"application/json"};
    if (upstreamKey) headers.Authorization = "Bearer "+upstreamKey;
    const out = await fetch(upstream, {method:"POST",headers,redirect:"error",signal:AbortSignal.timeout(15000),
      body:JSON.stringify({model,messages:body.messages.map(({role,content})=>({role,content})),temperature:0.2,
        max_tokens:Math.max(32,Math.min(2048,Number(body.max_tokens)||1024)),stream:false})});
    if (!out.ok) return failure(res,out.status===429?429:502,"Translation model unavailable");
    const data = await out.json();
    const translated = data?.choices?.[0]?.message?.content;
    if (typeof translated !== "string" || !translated.trim()) return failure(res,502,"Empty translation");
    return send(res,200,{id:"batvia",object:"chat.completion",model,choices:[{index:0,message:{role:"assistant",content:translated},finish_reason:"stop"}]});
  } catch { if (!res.headersSent) failure(res,502,"Translation model unavailable"); }
  finally { inFlight--; }
});
server.requestTimeout=20000;
server.headersTimeout=10000;
server.listen(Number(process.env.PORT || 8788),process.env.HOST || "127.0.0.1");
