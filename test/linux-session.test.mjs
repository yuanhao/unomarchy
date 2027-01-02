import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

// Substitute the browser-only kernel and Wayland imports in an isolated realm.
const source = readFileSync(new URL("../site/linux-session.mjs", import.meta.url), "utf8")
  .replace(/^import .*$/gm, "").replace(/^export /gm, "");

function fixture({ dispose = () => {}, failStart = false } = {}) {
  const guest = Promise.withResolvers(), errors = [];
  let stops = 0;
  const vm = {
    vsock: { listen() {} },
    exec() {
      if (failStart) throw Error("startup failed");
      return guest.promise;
    },
    async stop() { stops++; }
  };
  const open = runInNewContext(source + "\nopenLinuxSession", {
    performance, AbortSignal, setTimeout, clearTimeout,
    console: { error: (_, error) => errors.push(error.message) },
    createKernel: async () => vm, createStreamLink() {},
    createWland({ onWindowsChange }) {
      if (!failStart) setImmediate(onWindowsChange);
      return { windows: () => [{ title: "Ready", raise() {} }], dispose };
    }
  });
  return {
    open: opts => open({ container: {}, argv: ["bash"], ...opts }),
    quit: () => guest.resolve({ exitCode: 7 }), stops: () => stops, errors
  };
}

test("exit and disposal errors cannot prevent VM shutdown", async () => {
  for (const fail of [() => { throw Error("failed"); }, async () => { throw Error("failed"); }]) {
    const host = fixture({ dispose: fail });
    const session = await host.open({ onExit: fail });
    host.quit();
    assert.equal(await session.ended, 7);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(host.stops(), 1);
    assert.deepEqual(host.errors, ["failed", "failed"]);
  }
});

test("failed startup releases even a held VM and preserves the original error", async () => {
  const host = fixture({ failStart: true, dispose() { throw Error("dispose failed"); } });
  await assert.rejects(host.open({ hold: true }), /startup failed/);
  assert.equal(host.stops(), 1);
  assert.deepEqual(host.errors, ["dispose failed"]);
});

test("a rejected opening status callback releases the new VM", async () => {
  const host = fixture();
  let calls = 0;
  await assert.rejects(host.open({ async onStatus() {
    if (++calls === 2) throw Error("status failed");
  } }), /status failed/);
  assert.equal(host.stops(), 1);
});

test("hold retains the guest after disposal for explicit inspection", async () => {
  const events = [];
  const host = fixture({ dispose: () => events.push("disposed") });
  const session = await host.open({ hold: true, onExit: async code => events.push(code) });
  host.quit();
  assert.equal(await session.ended, 7);
  assert.deepEqual(events, ["disposed", 7]);
  assert.equal(host.stops(), 0);
  await session.vm.stop();
  assert.equal(host.stops(), 1);
});
