// node test-local.mjs   Checks the "local or own server" path end to end, headless, with no real model:
// a stub OpenAI-compatible server that wants a key stands in for a machine on your network.
import { createServer } from "node:http";
import { chromium } from "./node_modules/playwright/index.mjs";
const KEY = "stub-key", seen = [];
createServer((req, res) => {
  let body = ""; req.on("data", (c) => (body += c)); req.on("end", () => {
    if (req.headers.authorization !== `Bearer ${KEY}`) { res.writeHead(401, { "content-type": "application/json" }); return res.end('{"error":{"message":"missing or wrong API key"}}'); }
    if (req.url === "/v1/models") { res.writeHead(200, { "content-type": "application/json" }); return res.end('{"data":[{"id":"stub-model"}]}'); }
    const j = JSON.parse(body || "{}"); seen.push({ url: req.url, model: j.model, max_tokens: j.max_tokens ?? j.max_completion_tokens, stream: j.stream, tools: (j.tools || []).map((t) => t.function?.name) });
    const chunk = (delta, finish = null) => `data: ${JSON.stringify({ id: "x", object: "chat.completion.chunk", model: "stub-model", choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`;
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.write(chunk({ role: "assistant", content: "hello from " })); setTimeout(() => { res.write(chunk({ content: "the stub model" })); res.write(chunk({}, "stop")); res.end("data: [DONE]\n\n"); }, 300);
  });
}).listen(8099, "127.0.0.1");
const b = await chromium.launch({ args: ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] }), p = await b.newPage({ viewport: { width: 1300, height: 950 } });
p.on("pageerror", (e) => console.log("PAGEERR", e.message.slice(0, 300)));
await p.goto("http://localhost:8790/"); await p.waitForFunction(() => !document.getElementById("go").disabled, null, { timeout: 180000 });
await p.selectOption("#prov", "local"); await p.fill("#base", "http://127.0.0.1:8099/v1");
await p.click("#check"); await p.waitForFunction(() => /did not answer|reached/.test(document.getElementById("st").textContent)); console.log("no key   :", await p.textContent("#st"));
await p.fill("#key", KEY); await p.fill("#ctx", process.env.CTX || "");
await p.click("#check"); await p.waitForFunction(() => /reached/.test(document.getElementById("st").textContent)); console.log("with key :", await p.textContent("#st"), "| model field:", await p.inputValue("#model"));
if (process.env.LITE === "0") await p.uncheck("#lite");
await p.click("#go"); await p.waitForFunction(() => /desktop started|did not answer/.test(document.getElementById("st").textContent), null, { timeout: 240000 });
console.log("status   :", await p.textContent("#st")); console.log("run      :", JSON.stringify(await p.evaluate(() => window.yoyoRun)));
const sh = (c) => p.evaluate(async (c) => { const r = await window.sh(c, 60000), d = new TextDecoder(), s = (x) => (typeof x === "string" ? x : d.decode(x)); return s(r.stdout) + s(r.stderr); }, c);
console.log("yoyo cmd :", (await sh("pgrep -af 'yoyo --yes' | grep -v foot | head -1 | cut -c1-260")).trim());
console.log("relay    :", (await sh("curl -s -m 20 http://127.0.0.1:11400/v1/models")).trim());
await p.waitForTimeout(8000); await p.click("#c"); await p.waitForTimeout(500); await p.keyboard.type("say hi", { delay: 60 }); await p.keyboard.press("Enter");
for (let i = 0; i < 90 && !seen.length; i++) await p.waitForTimeout(1000);
await p.waitForTimeout(6000); console.log("stub saw :", JSON.stringify(seen[0] || "NOTHING")); await p.screenshot({ path: "shot-local.png" });
await b.close(); process.exit(seen.length ? 0 : 1);
