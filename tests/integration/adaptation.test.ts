import { it, expect } from "vitest";
import { reconstruct, progressive, scheduler, recoveryLog } from "../../src/core/reconstruction";
import { buildConversation } from "../../src/core/conversation";
const text = "A\tB\nC\tD\nE\tF";
it("cancels cooperatively, respects a wall budget and isolates a failing candidate", () => {
  const control = new AbortController();
  const stopped = reconstruct(text, { signal: control.signal, onStep: () => control.abort() });
  expect(stopped.trace).toContain("cancelled");
  expect(stopped.selected).toBeUndefined();
  expect(reconstruct(text, { timeoutMs: 0 }).trace).toContain("timeout");
  expect(reconstruct(text, { limit: 0 }).trace).toContain("budget");
  expect(reconstruct(text, { threshold: 1 }).selected).toBeUndefined();
  const failed = reconstruct(text, {
    onStep: (e) => {
      if (e.algorithm === "aligned") throw Error();
    },
  });
  expect(failed.selected).toBeUndefined();
  expect(failed.trace).toContain("aligned:failed");
  expect(failed.trace).toContain("rows:valid");
});
it("can cancel between progressive stages", async () => {
  const c = new AbortController();
  const it = progressive(text, { signal: c.signal });
  expect((await it.next()).value?.selected?.algorithm).toBe("aligned");
  c.abort();
  expect((await it.next()).value?.trace).toContain("cancelled");
});
it("keeps bounded per-request caches separate from caller mutation", () => {
  const local = scheduler();
  const a = local.process(text, 0, 0)!;
  a.selected!.block.source = "changed";
  const b = local.process(text, 0, 1)!;
  expect(b.trace).toContain("cache");
  expect(b.selected!.block.source).toBe(text);
  const d = buildConversation({ text, html: "" }).conversation;
  expect(recoveryLog(d)[0].truth).toMatchObject({ content: "EXACT", behavior: "STATIC" });
  expect(JSON.stringify(recoveryLog(d))).not.toContain("A\\tB");
  expect(recoveryLog(buildConversation({ text: "normal", html: "" }).conversation)).toEqual([]);
});
it("keeps untrusted text inert and bounds adversarial combinations", () => {
  const keys = [
    "<script>alert(1)</script>",
    "__proto__",
    "constructor",
    "👩🏽‍🔧",
    "\u202e",
    "onerror=x",
    "\\sqrt{",
    "\0",
    "↕",
    "a".repeat(8193),
  ];
  let seed = 927;
  for (let n = 0; n < 400; n++) {
    const key = () => {
      seed = (seed * 16807) % 2147483647;
      return keys[seed % keys.length];
    };
    const raw = [key(), key(), key(), key()].join(n % 2 ? "\n" : "\t");
    const r = reconstruct(raw);
    expect(r.original).toBe(raw);
    expect(r.candidates.length).toBeLessThanOrEqual(6);
    if (r.selected) expect(r.selected.metrics.retention).toBe(1);
  }
  expect(Object.getPrototypeOf({})).toBe(Object.prototype);
});
