import test from "node:test";
import assert from "node:assert/strict";
import { ResponseCache } from "../src/cache.js";
import { ClaudeFastClient } from "../src/client.js";

test("ResponseCache evicts expired entries", () => {
  const cache = new ResponseCache({ ttlMs: 1 });
  cache.set("key", "value");
  const expires = Date.now();
  while (Date.now() === expires) {}
  assert.equal(cache.get("key"), undefined);
});

test("complete caches identical requests", async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls++;
    return new Response(JSON.stringify({
      id: "msg_test",
      content: [{ type: "text", text: "fast answer" }],
    }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  const client = new ClaudeFastClient({ apiKey: "test", fetchImpl });
  const payload = { messages: [{ role: "user", content: "hello" }] };
  const first = await client.complete(payload);
  const second = await client.complete(payload);

  assert.equal(first.text, "fast answer");
  assert.equal(second.text, "fast answer");
  assert.equal(calls, 1);
});

test("complete coalesces concurrent identical requests", async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls++;
    await new Promise((resolve) => setTimeout(resolve, 10));
    return new Response(JSON.stringify({
      content: [{ type: "text", text: "shared answer" }],
    }), { status: 200 });
  };

  const client = new ClaudeFastClient({ apiKey: "test", fetchImpl });
  const payload = { messages: [{ role: "user", content: "same" }] };
  const [first, second] = await Promise.all([
    client.complete(payload),
    client.complete(payload),
  ]);

  assert.equal(first.text, "shared answer");
  assert.equal(second.text, "shared answer");
  assert.equal(calls, 1);
});

test("complete rejects API errors", async () => {
  const client = new ClaudeFastClient({
    apiKey: "test",
    fetchImpl: async () => new Response("bad request", { status: 400 }),
  });

  await assert.rejects(
    client.complete({ messages: [{ role: "user", content: "hello" }] }),
    /Claude API 400/,
  );
});
