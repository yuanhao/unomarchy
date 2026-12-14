// Run against a dedicated AGENT_LAB development server.
import { chromium } from "playwright";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import { agents } from "./agent-files.mjs";

const dir = process.argv[2];
assert(dir, "Supply the directory prepared by prepare-agents.sh");
const browser = await chromium.launch({ channel: "chrome", args: ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
try {
  const page = await browser.newPage();
  page.on("pageerror", e => console.error(e.message.slice(0, 200)));
  const base = "http://127.0.0.1:" + Number(process.env.PORT || 19170);
  await page.goto(base + "/agent-lab?keep=1&relay=1");
  assert.equal(page.url(), base + "/agent-lab?keep=0&net=0");
  const button = page.getByRole("button", { name: "Choose executables" });
  await page.waitForFunction(() => window.bootErr || window.readyMs, null, { timeout: 180000 });
  assert.equal(await page.evaluate(() => window.bootErr || ""), "");
  const input = page.locator("aside input[type=file]");
  await input.setInputFiles({ name: "codex", mimeType: "application/octet-stream", buffer: Buffer.from("wrong") });
  await page.getByText("Unexpected size for codex").waitFor();
  assert(await button.isEnabled());
  await input.setInputFiles(Object.keys(agents).map(name => resolve(dir, name)));
  await page.getByText(/In a terminal try|Unexpected build|Unexpected size/).waitFor({ timeout: 90000 });
  console.log(await input.locator("..").innerText());
  await page.getByRole("button", { name: "Dismiss", exact: true }).click();
  for (const [name, [, , version]] of Object.entries(agents)) {
    const result = await page.evaluate(n => window.sh("/mnt/agents/" + n + " --version", 120000), name);
    console.log(name, result.slice(0, 100));
    assert(result.includes(version));
  }
} finally {
  await browser.close();
}
