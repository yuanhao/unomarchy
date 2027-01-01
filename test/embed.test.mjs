import test from "node:test";
import assert from "node:assert/strict";
import worker from "../deploy/worker.mjs";
import { lessons } from "../site/lessons.mjs";
import { apps, pageFor } from "../site/routes.mjs";
import { embedCode } from "../site/embed-code.mjs";

const origin = "https://unomarchy.com";
const env = { ASSETS: { fetch(r) {
  const page = new URL(r.url).pathname;
  return new Response(page, { status: page.endsWith(".html") ? 200 : 404 });
} } };
const visit = path => worker.fetch(new Request(origin + path), env, {});

test("copied HTML preserves any opt-out on both links, without other query data", t => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "location");
  Object.defineProperty(globalThis, "location", { configurable: true,
    value: new URL(origin + "/learn/omarchy?track=1&private=secret&track=0#notes") });
  t.after(() => previous ? Object.defineProperty(globalThis, "location", previous) : delete globalThis.location);
  const snippet = embedCode("/learn/omarchy");
  assert.deepEqual([...snippet.matchAll(/(?:src|href)="([^"]+)"/g)].map(m => m[1]), [
    origin + "/embed/learn/omarchy?track=0", origin + "/learn/omarchy?track=0"
  ]);
  assert.doesNotMatch(snippet, /track=1|secret|notes/);
});

test("only catalog entries get an embed with a standalone fallback", async () => {
  for (const path of [...lessons.map(l => "/learn/" + l.slug), ...apps.map(a => "/app/" + a)]) {
    const snippet = embedCode(path, origin);
    assert.ok(snippet.includes('src="' + origin + '/embed' + path + '"'));
    assert.ok(snippet.includes('href="' + origin + path + '"'));
    assert.ok(snippet.includes('rel="noopener noreferrer"'));
    assert.ok(snippet.includes('loading="lazy"'));
    assert.ok(snippet.includes('allow="cross-origin-isolated"'));
    assert.ok(snippet.includes('referrerpolicy="no-referrer"'));
    const res = await visit("/embed" + path + "?keep=1&relay=1&image=fake&wipe=1");
    assert.equal(res.status, 200);
    assert.equal(await res.text(), "/embed.html");
    assert.equal(res.headers.get("cross-origin-resource-policy"), "cross-origin");
    assert.equal(res.headers.get("cross-origin-embedder-policy"), "require-corp");
    assert.equal(res.headers.get("x-robots-tag"), "noindex");
  }
  for (const path of ["/desktop", "/play/vim", "/app/bash", "/learn/constructor", "/app/vim/other",
    "/learn/omarchy?track=1", "/learn/themes#id", "/app/vim\" hidden", "//another.site"]) {
    assert.equal(pageFor("/embed" + path), null);
    assert.throws(() => embedCode(path, origin));
  }
  for (const base of ["https://unomarchy.com.attacker.invalid", "javascript:void", "https://example.org",
    'http://127.0.0.1:8000" hidden', "https://me:password@unomarchy.com"]) {
    assert.throws(() => embedCode("/learn/omarchy", base));
  }
  assert.equal((await visit("/learn/omarchy")).headers.get("cross-origin-resource-policy"), "same-origin");
  assert.equal((await visit("/embed/learn/_unknown")).status, 404);
});
